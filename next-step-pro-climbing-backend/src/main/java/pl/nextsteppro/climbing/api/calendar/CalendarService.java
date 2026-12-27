package pl.nextsteppro.climbing.api.calendar;

import org.jspecify.annotations.Nullable;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.reservation.Occupancy;
import pl.nextsteppro.climbing.api.reservation.WaitlistHold;
import pl.nextsteppro.climbing.domain.BookingTimeValidator;
import pl.nextsteppro.climbing.domain.course.Course;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.reservation.GuestReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatCount;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlist;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.Waitlist;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistStatus;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.*;
import java.util.stream.Collectors;

import static pl.nextsteppro.climbing.domain.AppTime.WARSAW;

@Service
@Transactional(readOnly = true)
public class CalendarService {

    private final TimeSlotRepository timeSlotRepository;
    private final ReservationRepository reservationRepository;
    private final GuestReservationRepository guestReservationRepository;
    private final Occupancy occupancy;
    private final EventRepository eventRepository;
    private final WaitlistRepository waitlistRepository;
    private final EventWaitlistRepository eventWaitlistRepository;
    private final ReservedSeatRepository reservedSeatRepository;
    private final UserRepository userRepository;
    private final WaitlistHold waitlistHold;

    public CalendarService(TimeSlotRepository timeSlotRepository,
                          ReservationRepository reservationRepository,
                          GuestReservationRepository guestReservationRepository,
                          EventRepository eventRepository,
                          WaitlistRepository waitlistRepository,
                          EventWaitlistRepository eventWaitlistRepository,
                          ReservedSeatRepository reservedSeatRepository,
                          UserRepository userRepository) {
        this.timeSlotRepository = timeSlotRepository;
        this.reservationRepository = reservationRepository;
        this.guestReservationRepository = guestReservationRepository;
        this.occupancy = new Occupancy(reservationRepository, guestReservationRepository);
        this.eventRepository = eventRepository;
        this.waitlistRepository = waitlistRepository;
        this.eventWaitlistRepository = eventWaitlistRepository;
        this.reservedSeatRepository = reservedSeatRepository;
        this.userRepository = userRepository;
        this.waitlistHold = new WaitlistHold(waitlistRepository, eventWaitlistRepository);
    }

    /** Open waitlist offers on a batch of slots or events, and which of them are the viewer's own. */
    private record OpenOffers(Map<UUID, Integer> counts, Set<UUID> viewersOwn) {
        static final OpenOffers NONE = new OpenOffers(Map.of(), Set.of());

        /** Offers on this target that are not the viewer's — the only ones that can hold a seat from them. */
        int othersOn(UUID targetId) {
            return counts.getOrDefault(targetId, 0) - (viewersOwn.contains(targetId) ? 1 : 0);
        }
    }

    private OpenOffers openSlotOffers(List<UUID> slotIds, @Nullable UUID userId) {
        if (slotIds.isEmpty()) return OpenOffers.NONE;
        return new OpenOffers(waitlistHold.openOffersOnSlots(slotIds), waitlistHold.slotsWithOwnOffer(userId, slotIds));
    }

    @Cacheable(value = "calendarMonth", key = "#yearMonth", condition = "#userId == null")
    public MonthViewDto getMonthView(YearMonth yearMonth, @Nullable UUID userId) {
        LocalDate startDate = yearMonth.atDay(1);
        LocalDate endDate = yearMonth.atEndOfMonth();

        List<TimeSlot> slots = timeSlotRepository.findByDateRangeOrdered(startDate, endDate);
        List<Event> events = eventRepository.findActiveEventsBetween(startDate, endDate);

        // Batch: load all confirmed counts at once
        List<UUID> allSlotIds = slots.stream().map(TimeSlot::getId).toList();
        Map<UUID, Integer> countMap = occupancy.perSlot(allSlotIds);
        Map<UUID, Integer> inviteMap = buildSlotInviteMap(allSlotIds);
        OpenOffers offers = openSlotOffers(allSlotIds, userId);

        // Batch: load user's confirmed slot IDs at once
        Set<UUID> userConfirmedSlotIds = userId != null && !allSlotIds.isEmpty()
            ? new HashSet<>(reservationRepository.findUserConfirmedSlotIds(userId, allSlotIds))
            : Set.of();
        Set<UUID> userInvitedSlotIds = userId != null && !allSlotIds.isEmpty()
            ? new HashSet<>(reservedSeatRepository.findUserPendingSlotInviteIds(userId, allSlotIds))
            : Set.of();

        Map<LocalDate, List<TimeSlot>> slotsByDate = slots.stream()
            .collect(Collectors.groupingBy(TimeSlot::getDate));

        List<DaySummaryDto> days = new ArrayList<>();
        for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
            List<TimeSlot> daySlots = slotsByDate.getOrDefault(date, List.of());
            days.add(createDaySummary(date, daySlots, countMap, userConfirmedSlotIds, inviteMap, userInvitedSlotIds, offers));
        }

        EventData eventData = computeEventData(events, userId);

        List<EventSummaryDto> eventSummaries = events.stream()
            .map(event -> toEventSummary(event, eventData.participantsMap().getOrDefault(event.getId(), 0),
                                         eventData.userRegisteredEventIds().contains(event.getId()),
                                         eventData.inviteMap().getOrDefault(event.getId(), 0),
                                         eventData.userInvitedEventIds().contains(event.getId()),
                                         eventData.heldForWaitlist(event)))
            .toList();

        return new MonthViewDto(yearMonth.toString(), days, eventSummaries);
    }

    @Cacheable(value = "calendarWeek", key = "#weekStart", condition = "#userId == null")
    public WeekViewDto getWeekView(LocalDate weekStart, @Nullable UUID userId) {
        LocalDate startDate = weekStart;
        LocalDate endDate = weekStart.plusDays(6);

        List<TimeSlot> slots = timeSlotRepository.findByDateRangeOrdered(startDate, endDate);
        List<Event> events = eventRepository.findActiveEventsBetween(startDate, endDate);

        List<UUID> allSlotIds = slots.stream().map(TimeSlot::getId).toList();
        Map<UUID, Integer> countMap = occupancy.perSlot(allSlotIds);
        Map<UUID, Integer> inviteMap = buildSlotInviteMap(allSlotIds);
        OpenOffers offers = openSlotOffers(allSlotIds, userId);
        Set<UUID> userConfirmedSlotIds = userId != null && !allSlotIds.isEmpty()
            ? new HashSet<>(reservationRepository.findUserConfirmedSlotIds(userId, allSlotIds))
            : Set.of();
        Set<UUID> userInvitedSlotIds = userId != null && !allSlotIds.isEmpty()
            ? new HashSet<>(reservedSeatRepository.findUserPendingSlotInviteIds(userId, allSlotIds))
            : Set.of();

        Map<LocalDate, List<TimeSlot>> slotsByDate = slots.stream()
            .collect(Collectors.groupingBy(TimeSlot::getDate));

        List<WeekDayDto> days = new ArrayList<>();
        for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
            List<TimeSlot> daySlots = slotsByDate.getOrDefault(date, List.of());
            List<TimeSlotDto> slotDtos = daySlots.stream()
                .filter(slot -> !slot.belongsToEvent())
                .map(slot -> toTimeSlotDto(slot, countMap.getOrDefault(slot.getId(), 0),
                                           userConfirmedSlotIds.contains(slot.getId()),
                                           inviteMap.getOrDefault(slot.getId(), 0),
                                           userInvitedSlotIds.contains(slot.getId()),
                                           offers.othersOn(slot.getId())))
                .toList();
            days.add(new WeekDayDto(date, slotDtos));
        }

        EventData eventData = computeEventData(events, userId);
        List<EventSummaryDto> eventSummaries = events.stream()
            .map(event -> toEventSummary(event, eventData.participantsMap().getOrDefault(event.getId(), 0),
                                         eventData.userRegisteredEventIds().contains(event.getId()),
                                         eventData.inviteMap().getOrDefault(event.getId(), 0),
                                         eventData.userInvitedEventIds().contains(event.getId()),
                                         eventData.heldForWaitlist(event)))
            .toList();

        return new WeekViewDto(startDate, endDate, days, eventSummaries);
    }

    @Cacheable(value = "calendarDay", key = "#date", condition = "#userId == null")
    public DayViewDto getDayView(LocalDate date, @Nullable UUID userId) {
        List<TimeSlot> slots = timeSlotRepository.findByDateSorted(date);
        List<Event> events = eventRepository.findActiveEventsOnDate(date);

        List<UUID> slotIds = slots.stream().map(TimeSlot::getId).toList();
        Map<UUID, Integer> countMap = occupancy.perSlot(slotIds);
        Map<UUID, Integer> inviteMap = buildSlotInviteMap(slotIds);
        OpenOffers offers = openSlotOffers(slotIds, userId);
        Set<UUID> userConfirmedSlotIds = userId != null && !slotIds.isEmpty()
            ? new HashSet<>(reservationRepository.findUserConfirmedSlotIds(userId, slotIds))
            : Set.of();
        Set<UUID> userInvitedSlotIds = userId != null && !slotIds.isEmpty()
            ? new HashSet<>(reservedSeatRepository.findUserPendingSlotInviteIds(userId, slotIds))
            : Set.of();

        List<TimeSlotDto> slotDtos = slots.stream()
            .filter(slot -> !slot.belongsToEvent())
            .map(slot -> toTimeSlotDto(slot, countMap.getOrDefault(slot.getId(), 0),
                                       userConfirmedSlotIds.contains(slot.getId()),
                                       inviteMap.getOrDefault(slot.getId(), 0),
                                       userInvitedSlotIds.contains(slot.getId()),
                                       offers.othersOn(slot.getId())))
            .toList();

        EventData eventData = computeEventData(events, userId);

        List<EventSummaryDto> eventSummaries = events.stream()
            .map(event -> toEventSummary(event, eventData.participantsMap().getOrDefault(event.getId(), 0),
                                         eventData.userRegisteredEventIds().contains(event.getId()),
                                         eventData.inviteMap().getOrDefault(event.getId(), 0),
                                         eventData.userInvitedEventIds().contains(event.getId()),
                                         eventData.heldForWaitlist(event)))
            .toList();

        return new DayViewDto(date, slotDtos, eventSummaries);
    }

    public EventSummaryDto getEventSummary(UUID eventId, @Nullable UUID userId) {
        Event event = eventRepository.findById(eventId)
            .orElseThrow(() -> new LocalizedMessage.Rejected("error.not.found.event"));

        EventData eventData = computeEventData(List.of(event), userId);
        int currentParticipants = eventData.participantsMap().getOrDefault(event.getId(), 0);
        boolean isUserRegistered = eventData.userRegisteredEventIds().contains(event.getId());

        // Waitlist status for the logged-in user
        @Nullable WaitlistStatus userWaitlistStatus = null;
        @Nullable UUID waitlistEntryId = null;
        @Nullable Instant confirmationDeadline = null;
        int userWaitlistPosition = 0;

        if (userId != null) {
            EventWaitlist waitlistEntry = eventWaitlistRepository.findByUserIdAndEventId(userId, eventId).orElse(null);
            if (waitlistEntry != null && (waitlistEntry.isWaiting() || waitlistEntry.isPendingConfirmation())) {
                userWaitlistStatus = waitlistEntry.getStatus();
                waitlistEntryId = waitlistEntry.getId();
                confirmationDeadline = waitlistEntry.getConfirmationDeadline();
                userWaitlistPosition = eventWaitlistRepository.countWaitingAtOrBeforePosition(eventId, waitlistEntry.getPosition());
                userWaitlistPosition = Math.max(1, userWaitlistPosition);
            }
        }

        boolean isReservedForUser = eventData.userInvitedEventIds().contains(event.getId());

        if (isHiddenFrom(event, userId)) {
            throw new LocalizedMessage.Rejected("error.not.found.event");
        }

        LocalDateTime eventStart = LocalDateTime.of(
            event.getStartDate(),
            event.getStartTime() != null ? event.getStartTime() : LocalTime.of(0, 0)
        );
        // The 12 h window does NOT apply to invitees — they can confirm their seat until the last moment.
        boolean enrollmentOpen = !event.getEventType().blocksEnrollment()
            && (isReservedForUser || BookingTimeValidator.isWithinBookingWindow(eventStart, LocalDateTime.now(WARSAW)));

        Course course = event.getCourse();
        String title = course != null ? course.getTitle() : event.getTitle();
        UUID courseId = course != null ? course.getId() : null;
        boolean coursePublished = course != null && course.isPublished();

        int userParticipants = 0;
        if (userId != null && isUserRegistered) {
            List<Integer> participants = reservationRepository.findUserParticipantsForEvent(userId, eventId);
            if (!participants.isEmpty()) {
                userParticipants = participants.getFirst();
            }
        }

        int reservedSeats = eventData.inviteMap().getOrDefault(event.getId(), 0);

        return new EventSummaryDto(
            event.getId(), title, event.getDescription(), event.getLocation(),
            event.getEventType().name(), event.getStartDate(), event.getEndDate(),
            event.getStartTime(), event.getEndTime(), event.isMultiDay(),
            event.getMaxParticipants(), currentParticipants, isUserRegistered, enrollmentOpen,
            courseId, coursePublished,
            userWaitlistStatus, waitlistEntryId, confirmationDeadline, userWaitlistPosition,
            userParticipants,
            reservedSeats, isReservedForUser, eventData.heldForWaitlist(event)
        );
    }

    /**
     * {@code active} is the public-visibility switch. The listings honour it; the reads by id did not,
     * so a hidden event's title, description and location stayed one link away for anybody, and a link
     * shared before the event was hidden kept working. People it concerns still see it: whoever is
     * invited or holds ANY booking row on it (My Reservations opens cancelled bookings too, so
     * "confirmed" alone turned those cards into "not found"), and the admin.
     */
    private boolean isHiddenFrom(Event event, @Nullable UUID userId) {
        return !event.isActive() && !(userId != null
            && (reservedSeatRepository.existsPendingByEventIdAndUserId(event.getId(), userId)
                || reservationRepository.existsAnyByUserIdAndEventId(userId, event.getId())
                || isAdmin(userId)));
    }

    /** Lightweight projection for OG link previews (no auth/waitlist context). */
    public EventOgView getEventOgView(UUID eventId) {
        EventSummaryDto summary = getEventSummary(eventId, null);
        return new EventOgView(
            summary.title(), summary.location(), summary.startDate(), summary.endDate(),
            summary.courseId(), summary.coursePublished()
        );
    }

    public TimeSlotDetailDto getSlotDetails(UUID slotId, @Nullable UUID userId) {
        TimeSlot slot = timeSlotRepository.findById(slotId)
            .orElseThrow(() -> new LocalizedMessage.Rejected("error.not.found.slot"));
        if (slot.belongsToEvent() && isHiddenFrom(slot.getEvent(), userId)) {
            throw new LocalizedMessage.Rejected("error.not.found.slot");
        }

        int confirmedCount = occupancy.ofSlot(slotId);
        int reservedSeats = reservedSeatRepository.countPendingBySlotId(slotId);

        boolean isUserRegistered = false;
        boolean isReservedForUser = false;
        @Nullable UUID reservationId = null;
        @Nullable WaitlistStatus userWaitlistStatus = null;
        @Nullable UUID waitlistEntryId = null;
        @Nullable Instant confirmationDeadline = null;
        int userWaitlistPosition = 0;

        if (userId != null) {
            isReservedForUser = reservedSeatRepository.existsPendingBySlotIdAndUserId(slotId, userId);
            Reservation reservation = reservationRepository.findByUserIdAndTimeSlotId(userId, slotId);
            if (reservation != null && reservation.getStatus() == ReservationStatus.CONFIRMED) {
                isUserRegistered = true;
                reservationId = reservation.getId();
            }

            Waitlist waitlistEntry = waitlistRepository.findByUserIdAndSlotId(userId, slotId).orElse(null);
            if (waitlistEntry != null && (waitlistEntry.isWaiting() || waitlistEntry.isPendingConfirmation())) {
                userWaitlistStatus = waitlistEntry.getStatus();
                waitlistEntryId = waitlistEntry.getId();
                confirmationDeadline = waitlistEntry.getConfirmationDeadline();
                userWaitlistPosition = waitlistRepository.countWaitingAtOrBeforePosition(slotId, waitlistEntry.getPosition());
                userWaitlistPosition = Math.max(1, userWaitlistPosition);
            }
        }

        // An open offer holds its seat from everyone but the people it went to — the week view reads
        // the same rule, so the two cannot disagree about whether the seat is free.
        int held = heldForWaitlist(slot, confirmedCount, reservedSeats, isReservedForUser,
            waitlistHold.openOffersOnSlot(slotId, userId));
        SlotStatus status = determineSlotStatus(slot, confirmedCount + held, reservedSeats, isReservedForUser);

        return new TimeSlotDetailDto(
            slot.getId(),
            slot.getDate(),
            slot.getStartTime(),
            slot.getEndTime(),
            slot.getMaxParticipants(),
            confirmedCount,
            status,
            isUserRegistered,
            slot.belongsToEvent() ? slot.getEvent().getId() : null,
            slot.getDisplayTitle(),
            slot.belongsToEvent() ? slot.getEvent().getDescription() : null,
            reservationId,
            userWaitlistStatus,
            waitlistEntryId,
            confirmationDeadline,
            userWaitlistPosition,
            slot.isAvailabilityWindow(),
            slot.isUnavailable(),
            slot.getTitle(),
            reservedSeats,
            isReservedForUser,
            held
        );
    }

    public List<CourseEventDto> getCourseEventsByTranslationGroup(UUID translationGroupId) {
        List<Event> events = eventRepository.findUpcomingByTranslationGroupId(translationGroupId, LocalDate.now(WARSAW));
        if (events.isEmpty()) return List.of();

        EventData eventData = computeEventData(events, null);

        return events.stream()
            .map(event -> {
                // Held invitation seats are taken for an anonymous reader, exactly as the calendar
                // counts them — the course page used to announce "2 seats left" for seats the booking
                // form then refused as reserved.
                // So are seats on offer to the waitlist (WaitlistHold).
                int participants = eventData.participantsMap().getOrDefault(event.getId(), 0)
                    + eventData.inviteMap().getOrDefault(event.getId(), 0)
                    + eventData.heldForWaitlist(event);
                int availableSpots = Math.max(0, event.getMaxParticipants() - participants);

                LocalDateTime eventStart = LocalDateTime.of(
                    event.getStartDate(),
                    event.getStartTime() != null ? event.getStartTime() : LocalTime.of(0, 0)
                );
                LocalDateTime now = LocalDateTime.now(WARSAW);
                SlotStatus status;
                if (eventStart.isBefore(now)) {
                    status = SlotStatus.PAST;
                } else if (participants >= event.getMaxParticipants()) {
                    status = SlotStatus.FULL;
                } else if (!BookingTimeValidator.isWithinBookingWindow(eventStart, now)) {
                    status = SlotStatus.BOOKING_CLOSED;
                } else {
                    status = SlotStatus.AVAILABLE;
                }

                return new CourseEventDto(
                    event.getId(),
                    event.getStartDate(),
                    event.getEndDate(),
                    event.getStartTime(),
                    event.getEndTime(),
                    status,
                    availableSpots
                );
            })
            .toList();
    }

    private DaySummaryDto createDaySummary(LocalDate date, List<TimeSlot> slots,
                                          Map<UUID, Integer> countMap, Set<UUID> userConfirmedSlotIds,
                                          Map<UUID, Integer> inviteMap, Set<UUID> userInvitedSlotIds,
                                          OpenOffers offers) {
        List<TimeSlot> standaloneSlots = slots.stream()
            .filter(slot -> !slot.belongsToEvent())
            .toList();

        boolean hasAvailabilityWindow = standaloneSlots.stream()
            .anyMatch(TimeSlot::isAvailabilityWindow);

        List<UnavailableRangeDto> unavailableRanges = standaloneSlots.stream()
            .filter(TimeSlot::isUnavailable)
            .sorted(Comparator.comparing(TimeSlot::getStartTime))
            .map(slot -> new UnavailableRangeDto(slot.getStartTime(), slot.getEndTime()))
            .toList();

        // Hours held by a closed session (zero seats) — the same shape as an absence, announced by
        // its own list rather than by the counters.
        List<UnavailableRangeDto> closedRanges = standaloneSlots.stream()
            .filter(slot -> !slot.isAvailabilityWindow() && !slot.isUnavailable() && !slot.isBlocked())
            .filter(slot -> slot.getMaxParticipants() == 0)
            .sorted(Comparator.comparing(TimeSlot::getStartTime))
            .map(slot -> new UnavailableRangeDto(slot.getStartTime(), slot.getEndTime()))
            .toList();

        // Unavailable slots are not "0 of N free" — counting them would report a day off
        // as a day of full slots. They are announced by their own flag instead.
        //
        // ⚠️ A slot with ZERO SEATS is the same case and was missing from this rule: it can never be
        // available, so it only ever added to the denominator, and a day whose single entry was a
        // closed session advertised "no seats left" to the public. Bookable means seats exist.
        List<TimeSlot> bookableSlots = standaloneSlots.stream()
            .filter(slot -> !slot.isAvailabilityWindow())
            .filter(slot -> !slot.isUnavailable())
            .filter(slot -> slot.getMaxParticipants() > 0)
            .toList();

        int totalSlots = bookableSlots.size();
        int availableSlots = 0;
        boolean hasUserReservation = false;
        boolean hasReservedSeats = false;

        LocalDateTime now = LocalDateTime.now(WARSAW);
        for (TimeSlot slot : bookableSlots) {
            LocalDateTime slotDateTime = LocalDateTime.of(slot.getDate(), slot.getStartTime());
            if (!slot.isBlocked() && BookingTimeValidator.isWithinBookingWindow(slotDateTime, now)) {
                int confirmed = countMap.getOrDefault(slot.getId(), 0);
                // Seats held for invitees count as taken; the viewer's own invitation does not.
                int reservedForOthers = inviteMap.getOrDefault(slot.getId(), 0)
                    - (userInvitedSlotIds.contains(slot.getId()) ? 1 : 0);
                // A seat on offer to the waitlist is not free either — see WaitlistHold.
                int held = WaitlistHold.held(offers.othersOn(slot.getId()),
                    slot.getMaxParticipants() - confirmed - reservedForOthers);
                if (confirmed + held + reservedForOthers < slot.getMaxParticipants()) {
                    availableSlots++;
                } else if (reservedForOthers > 0) {
                    // Full for this viewer, but only due to invitation-held seats —
                    // a signal for the frontend to nudge invitees to log in instead of showing "no seats".
                    hasReservedSeats = true;
                }
            }
            if (userConfirmedSlotIds.contains(slot.getId())) {
                hasUserReservation = true;
            }
        }

        return new DaySummaryDto(date, totalSlots, availableSlots, hasUserReservation, hasAvailabilityWindow,
            hasReservedSeats, unavailableRanges, closedRanges);
    }

    private TimeSlotDto toTimeSlotDto(TimeSlot slot, int confirmedCount, boolean isUserRegistered,
                                      int reservedSeats, boolean isReservedForUser, int otherOffers) {
        int held = heldForWaitlist(slot, confirmedCount, reservedSeats, isReservedForUser, otherOffers);
        SlotStatus status = determineSlotStatus(slot, confirmedCount + held, reservedSeats, isReservedForUser);

        return new TimeSlotDto(
            slot.getId(),
            slot.getStartTime(),
            slot.getEndTime(),
            slot.getMaxParticipants(),
            confirmedCount,
            status,
            isUserRegistered,
            slot.getDisplayTitle(),
            slot.isAvailabilityWindow(),
            slot.isUnavailable(),
            reservedSeats,
            isReservedForUser,
            held
        );
    }

    /**
     * Seats out of this slot's free ones that an open waitlist offer holds from this viewer. Counted
     * as taken for the status, never added to {@code currentParticipants} — "3/6" stays the
     * headcount, which is what the admin reads off it.
     */
    private static int heldForWaitlist(TimeSlot slot, int confirmed, int reservedSeats, boolean isReservedForUser,
                                       int otherOffers) {
        int reservedForOthers = reservedSeats - (isReservedForUser ? 1 : 0);
        return WaitlistHold.held(otherOffers, slot.getMaxParticipants() - confirmed - reservedForOthers);
    }

    private SlotStatus determineSlotStatus(TimeSlot slot, int confirmedCount, int reservedSeats, boolean isReservedForUser) {
        LocalDateTime slotDateTime = LocalDateTime.of(slot.getDate(), slot.getStartTime());
        LocalDateTime now = LocalDateTime.now(WARSAW);
        if (slot.isAvailabilityWindow()) {
            // The window lives until its END time (not start): an ongoing 9-15 window at 10:00 still
            // accepts training requests for the remaining hours — a PAST status would hide the request button.
            LocalDateTime windowEnd = LocalDateTime.of(slot.getDate(), slot.getEndTime());
            return windowEnd.isBefore(now) ? SlotStatus.PAST : SlotStatus.AVAILABILITY_WINDOW;
        }
        if (slotDateTime.isBefore(now)) {
            return SlotStatus.PAST;
        }
        if (slot.isUnavailable()) {
            return SlotStatus.UNAVAILABLE;
        }
        if (slot.isBlocked()) {
            return SlotStatus.BLOCKED;
        }
        // ⚠️ Before the FULL test, which zero seats would otherwise always satisfy: "0 confirmed of
        // 0 seats" is arithmetically full and factually a lie — nothing was ever on offer here.
        if (slot.getMaxParticipants() == 0) {
            return SlotStatus.CLOSED;
        }
        // Seats held for other invitees are unavailable to this viewer (FULL with reservedSeats>0 →
        // the frontend shows "reserved for invitees"). The viewer's own invitation does not block.
        int reservedForOthers = reservedSeats - (isReservedForUser ? 1 : 0);
        if (confirmedCount + reservedForOthers >= slot.getMaxParticipants()) {
            return SlotStatus.FULL;
        }
        // The 12 h window does NOT apply to invitees — their held seat can be taken until the last moment.
        if (!isReservedForUser && !BookingTimeValidator.isWithinBookingWindow(slotDateTime, now)) {
            return SlotStatus.BOOKING_CLOSED;
        }
        return SlotStatus.AVAILABLE;
    }

    private EventSummaryDto toEventSummary(Event event, int currentParticipants, boolean isUserRegistered,
                                           int reservedSeats, boolean isReservedForUser, int heldForWaitlist) {
        LocalDateTime eventStart = LocalDateTime.of(
            event.getStartDate(),
            event.getStartTime() != null ? event.getStartTime() : LocalTime.of(0, 0)
        );
        // The 12 h window does NOT apply to invitees — they can confirm their seat until the last moment.
        boolean enrollmentOpen = !event.getEventType().blocksEnrollment()
            && (isReservedForUser || BookingTimeValidator.isWithinBookingWindow(eventStart, LocalDateTime.now(WARSAW)));
        Course course = event.getCourse();
        String title = course != null ? course.getTitle() : event.getTitle();
        UUID courseId = course != null ? course.getId() : null;
        boolean coursePublished = course != null && course.isPublished();
        return new EventSummaryDto(
            event.getId(), title, event.getDescription(), event.getLocation(),
            event.getEventType().name(), event.getStartDate(), event.getEndDate(),
            event.getStartTime(), event.getEndTime(), event.isMultiDay(),
            event.getMaxParticipants(), currentParticipants, isUserRegistered, enrollmentOpen,
            courseId, coursePublished,
            null, null, null, 0, 0,
            reservedSeats, isReservedForUser, heldForWaitlist
        );
    }

    private record EventData(Map<UUID, Integer> participantsMap, Set<UUID> userRegisteredEventIds,
                             Map<UUID, Integer> inviteMap, Set<UUID> userInvitedEventIds,
                             OpenOffers offers) {

        /** Event twin of {@link #heldForWaitlist(TimeSlot, int, int, boolean, int)}. */
        int heldForWaitlist(Event event) {
            UUID id = event.getId();
            int reservedForOthers = inviteMap.getOrDefault(id, 0) - (userInvitedEventIds.contains(id) ? 1 : 0);
            int free = event.getMaxParticipants() - participantsMap.getOrDefault(id, 0) - reservedForOthers;
            return WaitlistHold.held(offers.othersOn(id), free);
        }
    }

    private EventData computeEventData(List<Event> events, @Nullable UUID userId) {
        if (events.isEmpty()) {
            return new EventData(Map.of(), Set.of(), Map.of(), Set.of(), OpenOffers.NONE);
        }

        List<UUID> eventIds = events.stream().map(Event::getId).toList();
        List<TimeSlot> allEventSlots = timeSlotRepository.findByEventIdIn(eventIds);
        List<UUID> allEventSlotIds = allEventSlots.stream().map(TimeSlot::getId).toList();
        Map<UUID, Integer> countMap = occupancy.perSlot(allEventSlotIds);

        Map<UUID, Integer> participantsMap = new HashMap<>();
        for (TimeSlot slot : allEventSlots) {
            if (slot.belongsToEvent()) {
                UUID eventId = slot.getEvent().getId();
                int confirmed = countMap.getOrDefault(slot.getId(), 0);
                participantsMap.merge(eventId, confirmed, Math::max);
            }
        }
        // Add guests registered directly on the event (not on a slot)
        guestReservationRepository.sumParticipantsByEventIds(eventIds)
            .forEach(g -> participantsMap.merge(g.slotId(), g.countAsInt(), Integer::sum));

        Set<UUID> userRegisteredEventIds = new HashSet<>();
        if (userId != null && !allEventSlotIds.isEmpty()) {
            Set<UUID> userConfirmedSlotIds = new HashSet<>(
                reservationRepository.findUserConfirmedSlotIds(userId, allEventSlotIds));
            for (TimeSlot slot : allEventSlots) {
                if (slot.belongsToEvent() && userConfirmedSlotIds.contains(slot.getId())) {
                    userRegisteredEventIds.add(slot.getEvent().getId());
                }
            }
        }

        Map<UUID, Integer> inviteMap = reservedSeatRepository.countPendingByEventIds(eventIds).stream()
            .collect(Collectors.toMap(ReservedSeatCount::targetId, ReservedSeatCount::countAsInt));
        Set<UUID> userInvitedEventIds = userId != null
            ? new HashSet<>(reservedSeatRepository.findUserPendingEventInviteIds(userId, eventIds))
            : Set.of();

        OpenOffers offers = new OpenOffers(waitlistHold.openOffersOnEvents(eventIds),
            waitlistHold.eventsWithOwnOffer(userId, eventIds));
        return new EventData(participantsMap, userRegisteredEventIds, inviteMap, userInvitedEventIds, offers);
    }

    private boolean isAdmin(@Nullable UUID userId) {
        return userId != null && userRepository.findById(userId).map(User::isAdmin).orElse(false);
    }

    private Map<UUID, Integer> buildSlotInviteMap(List<UUID> slotIds) {
        if (slotIds.isEmpty()) return Map.of();
        return reservedSeatRepository.countPendingBySlotIds(slotIds).stream()
            .collect(Collectors.toMap(ReservedSeatCount::targetId, ReservedSeatCount::countAsInt));
    }
}
