package pl.nextsteppro.climbing.api.admin;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.reservation.EventWaitlistService;
import pl.nextsteppro.climbing.api.reservation.Occupancy;
import pl.nextsteppro.climbing.api.reservation.WaitlistService;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.reservation.GuestReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeat;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.ProposedTerm;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequest;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.InvitationMailService;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Invitations — seats held by name for registered users (see "Miejsca na zaproszenie" in
 * CLAUDE.md): the list the edit forms show, the manual invitation mail, and keeping the held
 * seats in step with what a slot or event form submits. Split out of {@link AdminService}, which
 * calls {@link #syncSlotInvites}, {@link #syncEventInvites} and {@link #clearInviteNotifications}
 * from its create and edit paths, inside its own transaction. Those three are public because
 * they are called across beans: a non-public method reached through the transactional proxy can
 * run on the proxy itself, whose fields are empty.
 */
@Service
@Transactional
public class AdminInviteService {

    private final TimeSlotRepository timeSlotRepository;
    private final EventRepository eventRepository;
    private final ReservationRepository reservationRepository;
    private final ReservedSeatRepository reservedSeatRepository;
    private final TrainingRequestRepository trainingRequestRepository;
    private final UserRepository userRepository;
    private final Occupancy occupancy;
    private final InvitationMailService invitationMailService;
    private final WaitlistService waitlistService;
    private final EventWaitlistService eventWaitlistService;
    private final MessageService msg;

    public AdminInviteService(TimeSlotRepository timeSlotRepository,
                              EventRepository eventRepository,
                              ReservationRepository reservationRepository,
                              GuestReservationRepository guestReservationRepository,
                              ReservedSeatRepository reservedSeatRepository,
                              TrainingRequestRepository trainingRequestRepository,
                              UserRepository userRepository,
                              InvitationMailService invitationMailService,
                              WaitlistService waitlistService,
                              EventWaitlistService eventWaitlistService,
                              MessageService msg) {
        this.timeSlotRepository = timeSlotRepository;
        this.eventRepository = eventRepository;
        this.reservationRepository = reservationRepository;
        this.reservedSeatRepository = reservedSeatRepository;
        this.trainingRequestRepository = trainingRequestRepository;
        this.userRepository = userRepository;
        this.occupancy = new Occupancy(reservationRepository, guestReservationRepository);
        this.invitationMailService = invitationMailService;
        this.waitlistService = waitlistService;
        this.eventWaitlistService = eventWaitlistService;
        this.msg = msg;
    }

    @Transactional(readOnly = true)
    public List<InvitedUserDto> getSlotInvites(UUID slotId) {
        // One query for the whole list, not one per invitee: the notify loop needs exactly the
        // same answer, and the read serving the edit form must agree with it or the button
        // promises mail to people the send skips.
        Set<UUID> booked = new HashSet<>(reservationRepository.findConfirmedUserIdsByTimeSlotId(slotId));
        return reservedSeatRepository.findBySlotIdWithUser(slotId).stream()
            .map(rs -> toInvitedUserDto(rs, booked))
            .toList();
    }

    @Transactional(readOnly = true)
    public List<InvitedUserDto> getEventInvites(UUID eventId) {
        Set<UUID> booked = new HashSet<>(reservationRepository.findConfirmedUserIdsByEventId(eventId));
        return reservedSeatRepository.findByEventIdWithUser(eventId).stream()
            .map(rs -> toInvitedUserDto(rs, booked))
            .toList();
    }

    private InvitedUserDto toInvitedUserDto(ReservedSeat rs, Set<UUID> bookedUserIds) {
        User user = rs.getUser();
        return new InvitedUserDto(
            user.getId(),
            user.getFullName(),
            user.getEmail(),
            rs.getNotifiedAt(),
            user.isEmailNotificationsEnabled(),
            bookedUserIds.contains(user.getId()));
    }

    /**
     * Manual sending of invitation emails to people with a held seat in the slot.
     * Sends only to "pending" invitations (recipient has no confirmed reservation yet) —
     * whoever already booked got a regular confirmation. {@code onlyUnnotified} skips people
     * already invited (re-send after adding new invitees without spamming the rest).
     *
     * <p>Somebody who switched emails off is skipped and counted separately rather than silently
     * dropped. The preference is checked here, before the {@code @Async} call, for the same reason
     * the slot-edit mail counts that way: a number reported to the admin has to be the number of
     * mails that left. Their seat is still held and their in-app invitation still stands — this
     * decides only whether we write to them.
     */
    public NotifyInvitesResult notifySlotInvites(UUID slotId, boolean onlyUnnotified) {
        TimeSlot slot = requireSlot(slotId);
        String displayTitle = slot.getDisplayTitle();
        // Hoisted out of the loop, as the event twin already was: this ran one existence query per
        // invitee on a single button press.
        Set<UUID> confirmedUserIds = new HashSet<>(reservationRepository.findConfirmedUserIdsByTimeSlotId(slotId));
        Map<UUID, ProposedTerm> movedProposals = movedProposalsByUser(trainingRequestRepository.findAcceptedBySlotId(slotId));
        int sent = 0;
        int skipped = 0;
        for (ReservedSeat rs : reservedSeatRepository.findBySlotIdWithUser(slotId)) {
            if (onlyUnnotified && rs.getNotifiedAt() != null) continue;
            if (confirmedUserIds.contains(rs.getUser().getId())) continue;
            if (!rs.getUser().isEmailNotificationsEnabled()) {
                skipped++;
                continue;
            }
            invitationMailService.sendSlotInvitationNotification(rs.getUser(), slot, displayTitle, movedProposals.get(rs.getUser().getId()));
            rs.markNotified();
            sent++;
        }
        return new NotifyInvitesResult(sent, skipped);
    }

    /** Like {@link #notifySlotInvites}, but for event invitations. */
    public NotifyInvitesResult notifyEventInvites(UUID eventId, boolean onlyUnnotified) {
        Event event = requireEvent(eventId);
        // Hoisted out of the loop: this used to run a full JOIN FETCH over every confirmed
        // reservation of the event once per invitee — 20 invitees meant 20 identical queries on
        // one button press. Same projection syncEventInvites already uses.
        Set<UUID> confirmedUserIds = new HashSet<>(reservationRepository.findConfirmedUserIdsByEventId(eventId));
        Map<UUID, ProposedTerm> movedProposals = movedProposalsByUser(trainingRequestRepository.findAcceptedByEventId(eventId));
        int sent = 0;
        int skipped = 0;
        for (ReservedSeat rs : reservedSeatRepository.findByEventIdWithUser(eventId)) {
            if (onlyUnnotified && rs.getNotifiedAt() != null) continue;
            if (confirmedUserIds.contains(rs.getUser().getId())) continue;
            if (!rs.getUser().isEmailNotificationsEnabled()) {
                skipped++;
                continue;
            }
            invitationMailService.sendEventInvitationNotification(rs.getUser(), event, movedProposals.get(rs.getUser().getId()));
            rs.markNotified();
            sent++;
        }
        return new NotifyInvitesResult(sent, skipped);
    }

    /**
     * Whose invitation answers their own proposal at other hours than they asked for — the mail
     * then says so ({@link TrainingRequest#agreedTermDiffers}). Resolved to plain values here,
     * before the {@code @Async} hand-off, where the request's persistence context is still open.
     */
    private static Map<UUID, ProposedTerm> movedProposalsByUser(List<TrainingRequest> accepted) {
        Map<UUID, ProposedTerm> moved = new HashMap<>();
        for (TrainingRequest tr : accepted) {
            if (tr.agreedTermDiffers()) {
                moved.putIfAbsent(tr.getUser().getId(), tr.proposedTerm());
            }
        }
        return moved;
    }

    /**
     * Forgets that invitations were mailed, because the term they describe has moved. Called from
     * both edit paths when the date or the time changed — and only then: a new title or seat count
     * does not invalidate the message sitting in the recipient's mailbox, nor the calendar entry
     * its ICS attachment created.
     *
     * <p>No mail goes out here. The recipient already sees the current term in their in-app
     * "Invitations" section; it is the mailbox that has gone stale, and re-sending is one click
     * away once the list says "not sent" again.
     */
    public void clearInviteNotifications(List<ReservedSeat> seats) {
        for (ReservedSeat rs : seats) {
            if (rs.getNotifiedAt() != null) rs.clearNotified();
        }
    }

    /** Sets exactly the given set of invitees for the slot (diff: adds/removes). */
    public void syncSlotInvites(TimeSlot slot, List<UUID> desiredUserIds) {
        Set<UUID> desired = new LinkedHashSet<>(desiredUserIds);
        int confirmed = occupancy.ofSlot(slot.getId());
        // An invitee who already booked is counted in `confirmed` — only pending
        // invitations count towards the limit, otherwise a full slot with a used
        // invitation would reject every edit (double-counting the same person).
        Set<UUID> confirmedUserIds = new HashSet<>(reservationRepository.findConfirmedUserIdsByTimeSlotId(slot.getId()));
        long pendingDesired = desired.stream().filter(id -> !confirmedUserIds.contains(id)).count();
        if (pendingDesired + confirmed > slot.getMaxParticipants()) {
            throw new IllegalStateException(msg.get("admin.invites.too.many", String.valueOf(slot.getMaxParticipants())));
        }

        Set<UUID> existingUserIds = new HashSet<>();
        boolean removedAny = false;
        for (ReservedSeat rs : reservedSeatRepository.findBySlotIdWithUser(slot.getId())) {
            UUID uid = rs.getUser().getId();
            existingUserIds.add(uid);
            if (!desired.contains(uid)) {
                reservedSeatRepository.delete(rs);
                removedAny = true;
            }
        }
        for (UUID uid : desired) {
            if (!existingUserIds.contains(uid)) {
                User user = userRepository.findById(uid)
                    .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
                // Only the newly added are checked. The front always submits the full invitee list,
                // so validating all of them would turn a slot carrying an invitation issued before
                // this guard existed into a slot nobody can edit — the same trap the invitation
                // limit hit when it counted invitees who had already booked.
                VerifiedAccounts.require(user, msg);
                reservedSeatRepository.save(new ReservedSeat(slot, user));
            }
        }
        // Removing an invitation frees the seat for everyone — notify the waitlist.
        if (removedAny) {
            waitlistService.notifyAll(slot.getId());
            if (slot.belongsToEvent()) {
                eventWaitlistService.notifyAll(slot.getEvent().getId());
            }
        }
    }

    /** Sets exactly the given set of invitees for the event (diff: adds/removes). */
    public void syncEventInvites(Event event, List<UUID> desiredUserIds) {
        Set<UUID> desired = new LinkedHashSet<>(desiredUserIds);
        int maxConfirmed = occupancy.ofEvent(event.getId(), timeSlotRepository.findByEventId(event.getId()));
        // As in syncSlotInvites: an invitee with a confirmed event reservation is already
        // counted in maxConfirmed — only pending invitations count towards the limit.
        Set<UUID> confirmedUserIds = new HashSet<>(reservationRepository.findConfirmedUserIdsByEventId(event.getId()));
        long pendingDesired = desired.stream().filter(id -> !confirmedUserIds.contains(id)).count();
        if (pendingDesired + maxConfirmed > event.getMaxParticipants()) {
            throw new IllegalStateException(msg.get("admin.invites.too.many", String.valueOf(event.getMaxParticipants())));
        }

        Set<UUID> existingUserIds = new HashSet<>();
        boolean removedAny = false;
        for (ReservedSeat rs : reservedSeatRepository.findByEventIdWithUser(event.getId())) {
            UUID uid = rs.getUser().getId();
            existingUserIds.add(uid);
            if (!desired.contains(uid)) {
                reservedSeatRepository.delete(rs);
                removedAny = true;
            }
        }
        for (UUID uid : desired) {
            if (!existingUserIds.contains(uid)) {
                User user = userRepository.findById(uid)
                    .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
                // Newly added only — see the note in syncSlotInvites.
                VerifiedAccounts.require(user, msg);
                reservedSeatRepository.save(new ReservedSeat(event, user));
            }
        }
        if (removedAny) {
            eventWaitlistService.notifyAll(event.getId());
            // A released seat frees every day of the event, and people can queue on a day-slot too —
            // the slot twin and every other seat-freeing path here wake both queues.
            for (TimeSlot eventSlot : timeSlotRepository.findByEventId(event.getId())) {
                waitlistService.notifyAll(eventSlot.getId());
            }
        }
    }

    private TimeSlot requireSlot(UUID slotId) {
        return timeSlotRepository.findById(slotId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.slot")));
    }

    private Event requireEvent(UUID eventId) {
        return eventRepository.findById(eventId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.event")));
    }
}
