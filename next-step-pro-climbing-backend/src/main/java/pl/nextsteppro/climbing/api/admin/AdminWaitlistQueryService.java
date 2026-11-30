package pl.nextsteppro.climbing.api.admin;

import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlist;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.Waitlist;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistStatus;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static pl.nextsteppro.climbing.domain.AppTime.WARSAW;

/**
 * What the admin panel reads of the waitlists: one slot's queue, one event's queue, and every
 * upcoming queue at once. Read-only — joining, offering and confirming stay in the waitlist
 * services. Split out of {@link AdminService}.
 */
@Service
@Transactional(readOnly = true)
public class AdminWaitlistQueryService {

    private final TimeSlotRepository timeSlotRepository;
    private final EventRepository eventRepository;
    private final UserRepository userRepository;
    private final WaitlistRepository waitlistRepository;
    private final EventWaitlistRepository eventWaitlistRepository;
    private final MessageService msg;

    public AdminWaitlistQueryService(TimeSlotRepository timeSlotRepository,
                                     EventRepository eventRepository,
                                     UserRepository userRepository,
                                     WaitlistRepository waitlistRepository,
                                     EventWaitlistRepository eventWaitlistRepository,
                                     MessageService msg) {
        this.timeSlotRepository = timeSlotRepository;
        this.eventRepository = eventRepository;
        this.userRepository = userRepository;
        this.waitlistRepository = waitlistRepository;
        this.eventWaitlistRepository = eventWaitlistRepository;
        this.msg = msg;
    }

    @Transactional(readOnly = true)
    public SlotWaitlistDto getSlotWaitlist(UUID slotId) {
        TimeSlot slot = requireSlot(slotId);

        List<Waitlist> entries = waitlistRepository.findBySlotIdAndStatusWithUser(slotId, WaitlistStatus.WAITING);
        List<Waitlist> pending = waitlistRepository.findBySlotIdAndStatusWithUser(slotId, WaitlistStatus.PENDING_CONFIRMATION);

        List<WaitlistAdminEntryDto> all = new ArrayList<>();
        for (Waitlist w : pending) {
            all.add(toWaitlistAdminEntryDto(w, null));
        }
        for (Waitlist w : entries) {
            all.add(toWaitlistAdminEntryDto(w, null));
        }

        return new SlotWaitlistDto(slotId, slot.getDate(), slot.getStartTime(), slot.getEndTime(), all);
    }

    private WaitlistAdminEntryDto toWaitlistAdminEntryDto(Waitlist w, @Nullable Instant newSince) {
        return new WaitlistAdminEntryDto(
            w.getId(),
            w.getUser().getId(),
            w.getUser().getFullName(),
            w.getUser().getEmail(),
            w.getUser().getPhone(),
            w.getPosition(),
            w.getStatus().name(),
            w.getConfirmationDeadline(),
            w.getCreatedAt(),
            newSince != null && w.getCreatedAt() != null && w.getCreatedAt().isAfter(newSince)
        );
    }

    /** Mirror of {@link #getSlotWaitlist} for events — people with an active offer (PENDING) first. */
    @Transactional(readOnly = true)
    public EventWaitlistAdminDto getEventWaitlist(UUID eventId) {
        Event event = requireEvent(eventId);

        List<EventWaitlist> pending = eventWaitlistRepository.findByEventIdAndStatusWithUser(eventId, WaitlistStatus.PENDING_CONFIRMATION);
        List<EventWaitlist> waiting = eventWaitlistRepository.findByEventIdAndStatusWithUser(eventId, WaitlistStatus.WAITING);

        List<WaitlistAdminEntryDto> all = new ArrayList<>();
        for (EventWaitlist w : pending) {
            all.add(toEventWaitlistAdminEntryDto(w, null));
        }
        for (EventWaitlist w : waiting) {
            all.add(toEventWaitlistAdminEntryDto(w, null));
        }

        return new EventWaitlistAdminDto(eventId, event.getTitle(), event.getStartDate(), event.getEndDate(), all);
    }

    private WaitlistAdminEntryDto toEventWaitlistAdminEntryDto(EventWaitlist w, @Nullable Instant newSince) {
        return new WaitlistAdminEntryDto(
            w.getId(),
            w.getUser().getId(),
            w.getUser().getFullName(),
            w.getUser().getEmail(),
            w.getUser().getPhone(),
            w.getPosition(),
            w.getStatus().name(),
            w.getConfirmationDeadline(),
            w.getCreatedAt(),
            newSince != null && w.getCreatedAt() != null && w.getCreatedAt().isAfter(newSince)
        );
    }

    /**
     * Global "Waitlists" view (Reservations tab): all upcoming slots/events someone is
     * currently waiting for. Entries for past dates are skipped (there is nothing left to
     * backfill, and WAITING entries on past slots can linger in the database).
     */
    @Transactional(readOnly = true)
    public AdminWaitlistsDto getAdminWaitlists(UUID adminId) {
        LocalDate today = LocalDate.now(WARSAW);
        Instant newSince = requireUser(adminId).getAdminReservationsSeenAt();

        Map<UUID, SlotWaitlistGroupDto> slotGroups = new LinkedHashMap<>();
        for (Waitlist w : waitlistRepository.findActiveForUpcomingSlots(today)) {
            TimeSlot slot = w.getTimeSlot();
            slotGroups.computeIfAbsent(slot.getId(), id -> new SlotWaitlistGroupDto(
                id, slot.getDate(), slot.getStartTime(), slot.getEndTime(), slot.getDisplayTitle(), new ArrayList<>()
            )).entries().add(toWaitlistAdminEntryDto(w, newSince));
        }

        Map<UUID, EventWaitlistAdminDto> eventGroups = new LinkedHashMap<>();
        for (EventWaitlist w : eventWaitlistRepository.findActiveForUpcomingEvents(today)) {
            Event event = w.getEvent();
            eventGroups.computeIfAbsent(event.getId(), id -> new EventWaitlistAdminDto(
                id, event.getTitle(), event.getStartDate(), event.getEndDate(), new ArrayList<>()
            )).entries().add(toEventWaitlistAdminEntryDto(w, newSince));
        }

        return new AdminWaitlistsDto(List.copyOf(slotGroups.values()), List.copyOf(eventGroups.values()));
    }

    private TimeSlot requireSlot(UUID slotId) {
        return timeSlotRepository.findById(slotId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.slot")));
    }

    private Event requireEvent(UUID eventId) {
        return eventRepository.findById(eventId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.event")));
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }
}
