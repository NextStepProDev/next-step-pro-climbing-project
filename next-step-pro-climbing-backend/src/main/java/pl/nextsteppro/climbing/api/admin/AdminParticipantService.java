package pl.nextsteppro.climbing.api.admin;

import org.jspecify.annotations.Nullable;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.config.EvictCalendarCaches;
import pl.nextsteppro.climbing.domain.BookingTimeValidator;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestRepository;
import pl.nextsteppro.climbing.domain.reservation.GuestReservation;
import pl.nextsteppro.climbing.domain.reservation.GuestReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeat;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.MailService;
import pl.nextsteppro.climbing.api.activitylog.ActivityLogService;
import pl.nextsteppro.climbing.api.reservation.Occupancy;
import pl.nextsteppro.climbing.api.reservation.SeatBooking;
import pl.nextsteppro.climbing.api.reservation.EventWaitlistService;
import pl.nextsteppro.climbing.api.reservation.WaitlistService;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Who is on a slot or an event, as the admin manages it: the participant lists, signing someone
 * up by hand (a registered user or a guest note), resizing a booking, and cancelling or removing
 * one. Split out of {@link AdminService}, which kept creating, editing and deleting the slots and
 * events themselves; nothing there calls into this. Every path that spends seats locks the slot
 * or event row first, and subtracts seats held under somebody else's invitation.
 */
@Service
@Transactional
public class AdminParticipantService {

    private final TimeSlotRepository timeSlotRepository;
    private final EventRepository eventRepository;
    private final ReservationRepository reservationRepository;
    private final GuestReservationRepository guestReservationRepository;
    private final ReservedSeatRepository reservedSeatRepository;
    private final RescheduleRequestRepository rescheduleRequestRepository;
    private final UserRepository userRepository;
    private final Occupancy occupancy;
    private final SeatBooking seatBooking;
    private final WaitlistService waitlistService;
    private final EventWaitlistService eventWaitlistService;
    private final MailService mailService;
    private final ActivityLogService activityLogService;
    private final MessageService msg;

    public AdminParticipantService(TimeSlotRepository timeSlotRepository,
                                   EventRepository eventRepository,
                                   ReservationRepository reservationRepository,
                                   GuestReservationRepository guestReservationRepository,
                                   ReservedSeatRepository reservedSeatRepository,
                                   RescheduleRequestRepository rescheduleRequestRepository,
                                   UserRepository userRepository,
                                   WaitlistService waitlistService,
                                   EventWaitlistService eventWaitlistService,
                                   MailService mailService,
                                   ActivityLogService activityLogService,
                                   MessageService msg) {
        this.timeSlotRepository = timeSlotRepository;
        this.eventRepository = eventRepository;
        this.reservationRepository = reservationRepository;
        this.guestReservationRepository = guestReservationRepository;
        this.reservedSeatRepository = reservedSeatRepository;
        this.rescheduleRequestRepository = rescheduleRequestRepository;
        this.userRepository = userRepository;
        this.occupancy = new Occupancy(reservationRepository, guestReservationRepository);
        this.seatBooking = new SeatBooking(reservationRepository);
        this.waitlistService = waitlistService;
        this.eventWaitlistService = eventWaitlistService;
        this.mailService = mailService;
        this.activityLogService = activityLogService;
        this.msg = msg;
    }

    @Transactional(readOnly = true)
    public SlotParticipantsDto getSlotParticipants(UUID slotId) {
        TimeSlot slot = requireSlot(slotId);

        List<Reservation> reservations = reservationRepository.findConfirmedByTimeSlotId(slotId);

        List<ParticipantDto> participants = reservations.stream()
            .map(r -> new ParticipantDto(
                r.getId(),
                r.getUser().getId(),
                r.getUser().getFullName(),
                r.getUser().getEmail(),
                r.getUser().getPhone(),
                r.getComment(),
                r.getParticipants(),
                r.getCreatedAt()
            ))
            .toList();

        List<GuestParticipantDto> guestParticipants = guestReservationRepository.findByTimeSlotId(slotId).stream()
            .map(g -> new GuestParticipantDto(g.getId(), g.getNote(), g.getParticipants(), g.getCreatedAt()))
            .toList();

        return new SlotParticipantsDto(
            slotId,
            slot.getDate(),
            slot.getStartTime(),
            slot.getEndTime(),
            slot.getMaxParticipants(),
            participants,
            guestParticipants
        );
    }

    /**
     * Seats already promised to somebody else and not yet taken.
     *
     * <p>⚠️ Adding a participant has to subtract these, and used not to. The inverse guard has
     * always existed — {@code AdminInviteService.syncSlotInvites} refuses to issue more
     * invitations than there are seats — so the two directions disagreed: you could not
     * over-invite, but you could hand an invitee's seat to somebody else. What that produced,
     * reproduced on a two-seat slot: the
     * invitee's own screen said FULL and "held for you" at the same time, booking answered "no
     * seats free", their only remaining route was the waitlist for a seat they had been promised,
     * and the panel still offered to mail them "a seat is being held for you". The application
     * cannot send a promise it has already broken.
     *
     * <p>Two exclusions, both necessary. The person being added never blocks themselves: a seat
     * held FOR them is exactly what they are taking, so an admin signing up the guest they invited
     * must go through. And a holder who has already booked is counted in the confirmed figure —
     * counting their invitation too would subtract one person twice, which is the double-count
     * {@code AdminInviteService.syncSlotInvites} spells out on its own limit.
     */
    private int pendingSeatsHeldForOthers(List<ReservedSeat> heldSeats,
                                          List<UUID> confirmedUserIds,
                                          @Nullable UUID addedUserId) {
        Set<UUID> confirmed = new HashSet<>(confirmedUserIds);
        return (int) heldSeats.stream()
            .map(seat -> seat.getUser().getId())
            .filter(id -> !id.equals(addedUserId))
            .filter(id -> !confirmed.contains(id))
            .count();
    }

    /**
     * Says WHY there is no room, because the two reasons need different actions from the admin: a
     * genuinely full session is somebody else's booking, while a seat under an invitation is the
     * admin's own decision and can be released by removing the invitation in the same modal.
     */
    private String seatsUnavailableMessage(int heldForOthers, int available, int requested) {
        return heldForOthers > 0
            ? msg.get("admin.participant.seats.held", String.valueOf(heldForOthers))
            : msg.get("reservation.spots.available", available, requested);
    }

    @Transactional(readOnly = true)
    public EventParticipantsDto getEventParticipants(UUID eventId) {
        Event event = requireEvent(eventId);

        List<TimeSlot> slots = timeSlotRepository.findByEventId(eventId);

        List<ParticipantDto> participants;
        if (slots.isEmpty()) {
            participants = List.of();
        } else {
            List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();
            List<Reservation> allReservations = reservationRepository.findConfirmedByTimeSlotIds(slotIds);

            // Deduplicate by user - keep the earliest reservation per user
            Map<UUID, Reservation> uniqueByUser = new LinkedHashMap<>();
            for (Reservation r : allReservations) {
                uniqueByUser.putIfAbsent(r.getUser().getId(), r);
            }

            participants = uniqueByUser.values().stream()
                .map(r -> new ParticipantDto(
                    r.getId(),
                    r.getUser().getId(),
                    r.getUser().getFullName(),
                    r.getUser().getEmail(),
                    r.getUser().getPhone(),
                    r.getComment(),
                    r.getParticipants(),
                    r.getCreatedAt()
                ))
                .toList();
        }

        List<GuestParticipantDto> guestParticipants = guestReservationRepository.findByEventId(eventId).stream()
            .map(g -> new GuestParticipantDto(g.getId(), g.getNote(), g.getParticipants(), g.getCreatedAt()))
            .toList();

        return new EventParticipantsDto(eventId, event.getMaxParticipants(), participants, guestParticipants);
    }

    @EvictCalendarCaches
    public void cancelReservationByAdmin(UUID reservationId) {
        Reservation reservation = requireReservationWithTermLocked(reservationId);
        if (!reservation.isConfirmed()) {
            throw new IllegalStateException(msg.get("error.reservation.not.confirmed"));
        }
        User user = reservation.getUser();
        TimeSlot slot = reservation.getTimeSlot();
        int participants = reservation.getParticipants();
        reservation.cancelByAdmin();
        reservationRepository.save(reservation);
        // Only a standalone slot: one day of an event going leaves the person booked on the others,
        // and their request about the whole event still stands (accept re-checks the booking anyway).
        if (!slot.belongsToEvent()) {
            rescheduleRequestRepository.withdrawPendingForSlot(user.getId(), slot.getId());
        }
        // Over = the slot has ENDED. Keyed off the start time, a cancellation sent while the
        // session was still running went silent — to someone who may well be on their way to it.
        if (!BookingTimeValidator.isPast(slot.getDate(), slot.getEndTime())) {
            // The mail thread reads getUser() on a lazy proxy. It worked here only because that
            // thread kept beating this transaction to the close; see Reservation.touchForAsyncMail.
            reservation.touchForAsyncMail();
            mailService.sendAdminCancellationNotification(reservation);
        }
        activityLogService.logCancelledByAdmin(user, slot, participants);
        waitlistService.notifyAll(slot.getId());
        if (slot.belongsToEvent()) {
            eventWaitlistService.notifyAll(slot.getEvent().getId());
        }
    }

    /**
     * Permanently (hard) deletes a single archived reservation — archive cleanup.
     * Unlike {@link #cancelReservationByAdmin} it does NOT notify the user or the waitlist
     * and does not log a cancellation — this is tidying up past entries, not cancelling.
     * Allowed only for past slots (the UI exposes the action only in the archive).
     */
    @EvictCalendarCaches
    public void deleteReservationPermanently(UUID reservationId) {
        Reservation reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("reservation.not.found")));
        TimeSlot slot = reservation.getTimeSlot();
        if (!BookingTimeValidator.isPast(slot.getDate(), slot.getEndTime())) {
            throw new IllegalStateException(msg.get("error.reservation.delete.not.past"));
        }
        reservationRepository.delete(reservation);
    }

    /**
     * Permanently deletes all reservations of an archived event (group archive cleanup).
     * The event itself remains — only registrations on its slots are deleted. Allowed only
     * once the event has finished.
     */
    @EvictCalendarCaches
    public void deletePastEventReservations(UUID eventId) {
        Event event = requireEvent(eventId);
        if (!BookingTimeValidator.dayHasPassed(event.getEndDate())) {
            throw new IllegalStateException(msg.get("error.event.reservations.delete.not.past"));
        }
        List<TimeSlot> slots = timeSlotRepository.findByEventId(eventId);
        if (slots.isEmpty()) return;
        List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();
        reservationRepository.deleteByTimeSlotIds(slotIds);
    }

    @EvictCalendarCaches
    public void cancelEventParticipantByAdmin(UUID eventId, UUID userId) {
        Event event = requireEventForUpdate(eventId);
        List<TimeSlot> slots = timeSlotRepository.findByEventId(eventId);
        if (slots.isEmpty()) return;
        List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();
        List<Reservation> userReservations = reservationRepository.findConfirmedByTimeSlotIds(slotIds)
            .stream().filter(r -> r.getUser().getId().equals(userId)).toList();
        if (userReservations.isEmpty()) return;
        User user = userReservations.getFirst().getUser();
        int participants = userReservations.getFirst().getParticipants();
        for (Reservation reservation : userReservations) {
            reservation.cancelByAdmin();
            reservationRepository.save(reservation);
        }
        rescheduleRequestRepository.withdrawPendingForEvent(userId, eventId);
        // Once, like deleteEvent — one decision about one booking, however many days it spans.
        activityLogService.logCancelledByAdmin(user, userReservations.getFirst().getTimeSlot(), participants);
        if (!BookingTimeValidator.dayHasPassed(event.getEndDate())) {
            mailService.sendAdminEventParticipantRemovedNotification(user, event);
        }
        eventWaitlistService.notifyAll(eventId);
        for (Reservation reservation : userReservations) {
            waitlistService.notifyAll(reservation.getTimeSlot().getId());
        }
    }

    @EvictCalendarCaches
    public void updateReservationParticipants(UUID reservationId, int newParticipants) {
        Reservation reservation = requireReservationWithTermLocked(reservationId);
        if (!reservation.isConfirmed()) {
            throw new IllegalStateException(msg.get("error.reservation.not.confirmed"));
        }
        TimeSlot slot = reservation.getTimeSlot();
        int oldParticipants = reservation.getParticipants();
        // Saving the form untouched used to mail "2 → 2" to the client.
        if (newParticipants == oldParticipants) return;
        int currentTotal = occupancy.ofSlot(slot.getId());
        // Growing a booking spends a seat exactly as adding a participant does, so it has to respect
        // the ones held under an invitation for the same reason — see pendingSeatsHeldForOthers.
        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findBySlotIdWithUser(slot.getId()),
            reservationRepository.findConfirmedUserIdsByTimeSlotId(slot.getId()),
            reservation.getUser().getId());
        int available = slot.getMaxParticipants() - currentTotal + oldParticipants - heldForOthers;
        if (newParticipants > available) {
            throw new IllegalStateException(heldForOthers > 0
                ? msg.get("admin.participant.seats.held", String.valueOf(heldForOthers))
                : msg.get("admin.slot.capacity.too.low", String.valueOf(available)));
        }
        reservation.setParticipants(newParticipants);
        reservationRepository.save(reservation);
        User user = requireUser(reservation.getUser().getId());
        if (!BookingTimeValidator.isPast(slot.getDate(), slot.getEndTime())) {
            mailService.sendAdminParticipantReductionNotification(user, slot, oldParticipants, newParticipants);
        }
        // The event twin logs this, and so does the client's own change — without it an admin's
        // edit was the one change to a booking missing from the user card's timeline.
        activityLogService.logReservationUpdated(user, slot, newParticipants);
        if (newParticipants < oldParticipants) {
            waitlistService.notifyAll(slot.getId());
            if (slot.belongsToEvent()) {
                eventWaitlistService.notifyAll(slot.getEvent().getId());
            }
        }
    }

    @EvictCalendarCaches
    public void updateEventReservationParticipants(UUID eventId, UUID userId, int newParticipants) {
        // Locked like the slot twin — a raise read against an unlocked capacity can overshoot.
        Event event = eventRepository.findByIdForUpdate(eventId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.event")));
        List<TimeSlot> slots = timeSlotRepository.findByEventId(eventId);
        if (slots.isEmpty()) throw new IllegalStateException(msg.get("error.event.no.slots"));

        List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();
        List<Reservation> userReservations = reservationRepository.findConfirmedByTimeSlotIds(slotIds)
            .stream().filter(r -> r.getUser().getId().equals(userId)).toList();
        if (userReservations.isEmpty()) throw new IllegalStateException(msg.get("error.reservation.none.for.user"));

        int oldParticipants = userReservations.getFirst().getParticipants();
        if (newParticipants == oldParticipants) return;
        int currentMaxTotal = occupancy.ofEvent(eventId, slots);
        // Same rule as the slot twin: a seat held under an invitation is not free to grow into.
        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findByEventIdWithUser(eventId),
            reservationRepository.findConfirmedUserIdsByEventId(eventId),
            userId);
        int available = event.getMaxParticipants() - currentMaxTotal + oldParticipants - heldForOthers;
        if (newParticipants > available) {
            throw new IllegalStateException(heldForOthers > 0
                ? msg.get("admin.participant.seats.held", String.valueOf(heldForOthers))
                : msg.get("admin.slot.capacity.too.low", String.valueOf(available)));
        }

        User user = requireUser(userReservations.getFirst().getUser().getId());
        for (Reservation reservation : userReservations) {
            reservation.setParticipants(newParticipants);
            reservationRepository.save(reservation);
        }
        if (!BookingTimeValidator.dayHasPassed(event.getEndDate())) {
            mailService.sendAdminEventParticipantReductionNotification(user, event, oldParticipants, newParticipants);
        }
        activityLogService.logEventReservationUpdated(user, event, newParticipants);
        if (newParticipants < oldParticipants) {
            eventWaitlistService.notifyAll(eventId);
            for (TimeSlot slot : slots) {
                waitlistService.notifyAll(slot.getId());
            }
        }
    }

    // ==================== Admin Add/Remove Participants ====================

    @EvictCalendarCaches
    public void addRegisteredParticipantToSlot(UUID slotId, AddRegisteredParticipantRequest request) {
        TimeSlot slot = requireSlotForUpdate(slotId);
        requireStandaloneSlot(slot);

        if (slot.isBlocked()) {
            throw new IllegalStateException(msg.get("admin.slot.blocked"));
        }

        User user = requireUser(request.userId());
        VerifiedAccounts.require(user, msg);

        if (reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(user.getId(), slotId, ReservationStatus.CONFIRMED)) {
            throw new IllegalStateException(msg.get("reservation.already.exists"));
        }

        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findBySlotIdWithUser(slotId),
            reservationRepository.findConfirmedUserIdsByTimeSlotId(slotId),
            user.getId());
        int available = slot.getMaxParticipants() - occupancy.ofSlot(slotId) - heldForOthers;
        if (request.participants() > available) {
            throw new IllegalStateException(
                seatsUnavailableMessage(heldForOthers, available, request.participants()));
        }

        String sanitizedComment = Reservation.sanitizeComment(request.comment());
        Reservation reservation = seatBooking.book(user, slot, request.participants(), sanitizedComment, true).reservation();
        // Booked now, so no longer waiting — see WaitlistService.forgetEntryOnceBooked.
        waitlistService.forgetEntryOnceBooked(user.getId(), slotId);

        String displayTitle = slot.getDisplayTitle();
        if (!BookingTimeValidator.isPast(slot.getDate(), slot.getEndTime())) {
            mailService.sendReservationConfirmation(reservation, displayTitle);
            mailService.sendAdminNotification(reservation, displayTitle);
        }
        activityLogService.logReservationCreated(user, slot, request.participants());
    }

    @EvictCalendarCaches
    public GuestParticipantDto addGuestParticipantToSlot(UUID slotId, AddGuestParticipantRequest request) {
        TimeSlot slot = requireSlotForUpdate(slotId);
        requireStandaloneSlot(slot);

        if (slot.isBlocked()) {
            throw new IllegalStateException(msg.get("admin.slot.blocked"));
        }

        // No user to exclude: a guest never holds an invitation, so every pending seat is somebody
        // else's promise.
        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findBySlotIdWithUser(slotId),
            reservationRepository.findConfirmedUserIdsByTimeSlotId(slotId),
            null);
        int available = slot.getMaxParticipants() - occupancy.ofSlot(slotId) - heldForOthers;
        if (request.participants() > available) {
            throw new IllegalStateException(
                seatsUnavailableMessage(heldForOthers, available, request.participants()));
        }

        GuestReservation guest = new GuestReservation(slot, request.note().strip(), request.participants());
        guest = guestReservationRepository.save(guest);
        return new GuestParticipantDto(guest.getId(), guest.getNote(), guest.getParticipants(), guest.getCreatedAt());
    }

    @EvictCalendarCaches
    public void deleteGuestParticipantFromSlot(UUID slotId, UUID guestId) {
        GuestReservation guest = guestReservationRepository.findById(guestId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.guest")));
        if (guest.getTimeSlot() == null || !guest.getTimeSlot().getId().equals(slotId)) {
            throw new IllegalArgumentException(msg.get("error.guest.not.on.target"));
        }
        guestReservationRepository.delete(guest);
        waitlistService.notifyAll(slotId);
        timeSlotRepository.findById(slotId).ifPresent(slot -> {
            if (slot.belongsToEvent()) {
                eventWaitlistService.notifyAll(slot.getEvent().getId());
            }
        });
    }

    @EvictCalendarCaches
    public void addRegisteredParticipantToEvent(UUID eventId, AddRegisteredParticipantRequest request) {
        Event event = requireEventForUpdate(eventId);

        User user = requireUser(request.userId());
        VerifiedAccounts.require(user, msg);

        List<TimeSlot> slots = timeSlotRepository.findByEventId(eventId);
        if (slots.isEmpty()) {
            slots = createDefaultSlotsForEvent(event);
        }

        List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();

        // Find existing confirmed reservations for this user on this event
        List<Reservation> existingUserReservations = reservationRepository.findConfirmedByTimeSlotIds(slotIds)
            .stream().filter(r -> r.getUser().getId().equals(user.getId())).toList();

        int occupied = occupancy.ofEvent(eventId, slots);
        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findByEventIdWithUser(eventId),
            reservationRepository.findConfirmedUserIdsByEventId(eventId),
            user.getId());
        int available = event.getMaxParticipants() - occupied - heldForOthers;
        if (request.participants() > available) {
            throw new IllegalStateException(
                seatsUnavailableMessage(heldForOthers, available, request.participants()));
        }
        eventWaitlistService.forgetEntryOnceBooked(user.getId(), eventId);

        if (!existingUserReservations.isEmpty()) {
            // User already has a reservation — add participants to the existing one
            int currentUserParticipants = existingUserReservations.getFirst().getParticipants();
            int newTotal = currentUserParticipants + request.participants();
            String sanitizedComment = request.comment() != null
                ? Reservation.sanitizeComment(request.comment())
                : existingUserReservations.getFirst().getComment();
            for (Reservation reservation : existingUserReservations) {
                reservation.setParticipants(newTotal);
                if (request.comment() != null) reservation.setComment(sanitizedComment);
                reservationRepository.save(reservation);
            }
            if (!BookingTimeValidator.dayHasPassed(event.getEndDate())) {
                mailService.sendEventReservationUpdateConfirmation(user, event, currentUserParticipants, newTotal);
                mailService.sendEventAdminNotification(user, event, newTotal, sanitizedComment);
            }
            activityLogService.logEventReservationUpdated(user, event, newTotal);
        } else {
            // No existing reservation — create new reservations on all slots
            String sanitizedComment = Reservation.sanitizeComment(request.comment());
            seatBooking.bookEveryDay(user, slots, request.participants(), sanitizedComment, true);
            if (!BookingTimeValidator.dayHasPassed(event.getEndDate())) {
                mailService.sendEventReservationConfirmation(user, event, request.participants());
                mailService.sendEventAdminNotification(user, event, request.participants(), sanitizedComment);
            }
            activityLogService.logEventReservationCreated(user, event, request.participants());
        }
    }

    /* No @CacheEvict here: this is private, so proxy-based AOP never sees the call.
     * Its only caller (addRegisteredParticipantToEvent) evicts for it. */
    private List<TimeSlot> createDefaultSlotsForEvent(Event event) {
        return TimeSlot.forEventDays(event).stream().map(timeSlotRepository::save).toList();
    }

    @EvictCalendarCaches
    public GuestParticipantDto addGuestParticipantToEvent(UUID eventId, AddGuestParticipantRequest request) {
        Event event = requireEventForUpdate(eventId);

        int occupied = occupancy.ofEvent(eventId, timeSlotRepository.findByEventId(eventId));
        int heldForOthers = pendingSeatsHeldForOthers(
            reservedSeatRepository.findByEventIdWithUser(eventId),
            reservationRepository.findConfirmedUserIdsByEventId(eventId),
            null);
        int available = event.getMaxParticipants() - occupied - heldForOthers;
        if (request.participants() > available) {
            throw new IllegalStateException(
                seatsUnavailableMessage(heldForOthers, available, request.participants()));
        }

        GuestReservation guest = new GuestReservation(event, request.note().strip(), request.participants());
        guest = guestReservationRepository.save(guest);
        return new GuestParticipantDto(guest.getId(), guest.getNote(), guest.getParticipants(), guest.getCreatedAt());
    }

    @EvictCalendarCaches
    public void deleteGuestParticipantFromEvent(UUID eventId, UUID guestId) {
        GuestReservation guest = guestReservationRepository.findById(guestId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.guest")));
        if (guest.getEvent() == null || !guest.getEvent().getId().equals(eventId)) {
            throw new IllegalArgumentException(msg.get("error.guest.not.on.target"));
        }
        guestReservationRepository.delete(guest);
        eventWaitlistService.notifyAll(eventId);
        timeSlotRepository.findByEventId(eventId).forEach(slot -> waitlistService.notifyAll(slot.getId()));
    }

    private Event requireEvent(UUID eventId) {
        return eventRepository.findById(eventId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.event")));
    }

    private TimeSlot requireSlot(UUID slotId) {
        return timeSlotRepository.findById(slotId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.slot")));
    }

    /**
     * The slot row, locked for the rest of the transaction — the same lock {@code ReservationService}
     * takes before it books. Every admin path that spends or resizes seats goes through here: read
     * unlocked, "is there still room" raced a client booking the last seat at the same moment, and
     * both writes went through.
     */
    private TimeSlot requireSlotForUpdate(UUID slotId) {
        return timeSlotRepository.findByIdForUpdate(slotId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.slot")));
    }

    /** Event twin of {@link #requireSlotForUpdate} — the lock event booking takes. */
    private Event requireEventForUpdate(UUID eventId) {
        return eventRepository.findByIdForUpdate(eventId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.event")));
    }

    /**
     * The booking, read only after its term is locked, see the twin in {@code ReservationService}.
     * A day of an event is guarded by the event's lock, the one event bookings take.
     */
    private Reservation requireReservationWithTermLocked(UUID reservationId) {
        reservationRepository.findEventIdById(reservationId).ifPresentOrElse(
            this::requireEventForUpdate,
            () -> reservationRepository.findSlotIdById(reservationId).ifPresent(this::requireSlotForUpdate));
        return reservationRepository.findById(reservationId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("reservation.not.found")));
    }

    /**
     * A day-slot of an event is booked through the event — ReservationService refuses it for
     * clients with the same message. Adding someone to one directly would book a single day of a
     * multi-day course, against the event's capacity check, on a slot no calendar view shows.
     */
    private void requireStandaloneSlot(TimeSlot slot) {
        if (slot.belongsToEvent()) {
            throw new IllegalStateException(msg.get("reservation.slot.belongs.to.event"));
        }
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }

}
