package pl.nextsteppro.climbing.api.reservation;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.admin.AdminParticipantService;
import pl.nextsteppro.climbing.api.admin.AdminService;
import pl.nextsteppro.climbing.domain.AppTime;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventType;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeat;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlist;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.Waitlist;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistStatus;
import pl.nextsteppro.climbing.infrastructure.mail.MailService;
import pl.nextsteppro.climbing.infrastructure.mail.WaitlistMailService;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * Two requests about one term at the same moment: a double click, two tabs, a client and an admin.
 * Each reads its rows only after taking the lock on the term, so the second one sees what the first
 * did. Commits for real (a row lock means nothing inside one rolled-back test transaction) and
 * removes its rows by id. A mocked mail sleeps while the first transaction is open, so the second
 * request is certain to arrive inside it.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class BookingRaceIntegrationTest extends BaseIntegrationTest {

    private static final long HOLD_MS = 900;
    private static final long HEAD_START_MS = 300;

    @MockitoBean private MailService mailService;
    @MockitoBean private WaitlistMailService waitlistMailService;

    @Autowired private ReservationService reservationService;
    @Autowired private WaitlistService waitlistService;
    @Autowired private EventWaitlistService eventWaitlistService;
    @Autowired private AdminService adminService;
    @Autowired private AdminParticipantService adminParticipantService;
    @Autowired private UserSeatReleaseService userSeatReleaseService;
    @Autowired private WaitlistRepository waitlistRepository;
    @Autowired private EventWaitlistRepository eventWaitlistRepository;
    @Autowired private ReservedSeatRepository reservedSeatRepository;

    private final LocalDate day = LocalDate.now(AppTime.WARSAW).plusDays(21);
    private final List<UUID> users = new ArrayList<>();
    private final List<UUID> slots = new ArrayList<>();
    private final List<UUID> events = new ArrayList<>();
    private User anna;
    private User admin;

    @BeforeEach
    void people() {
        anna = user("anna");
        admin = user("admin");
        admin.setRole(UserRole.ADMIN);
        admin = userRepository.save(admin);
    }

    @AfterEach
    void cleanUp() {
        slots.stream().filter(timeSlotRepository::existsById).forEach(timeSlotRepository::deleteById);
        for (UUID id : events) {
            timeSlotRepository.deleteAll(timeSlotRepository.findByEventId(id));
            if (eventRepository.existsById(id)) eventRepository.deleteById(id);
        }
        users.forEach(userRepository::deleteById);
    }

    @Test
    void shouldCancelAndMailOnceWhenTheClientClicksTwice() throws Exception {
        UUID booking = book(anna, slot(2)).getId();
        doAnswer(inv -> hold()).when(mailService).sendCancellationConfirmation(any());

        assertEquals(1, race(() -> reservationService.cancelReservation(booking, anna.getId()),
            () -> reservationService.cancelReservation(booking, anna.getId())));

        verify(mailService, times(1)).sendCancellationConfirmation(any());
    }

    @Test
    void shouldNotBringACancelledBookingBackWhenTheGroupSizeIsSavedAtTheSameMoment() throws Exception {
        UUID booking = book(anna, slot(4)).getId();
        doAnswer(inv -> hold()).when(mailService).sendCancellationConfirmation(any());

        assertEquals(1, race(() -> reservationService.cancelReservation(booking, anna.getId()),
            () -> reservationService.updateSlotParticipants(booking, anna.getId(), 3)));

        assertEquals(ReservationStatus.CANCELLED, reservationRepository.findById(booking).orElseThrow().getStatus());
    }

    @Test
    void shouldLeaveAnEventAndMailOnceWhenTheClientClicksTwice() throws Exception {
        Event event = event(5);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        doAnswer(inv -> hold()).when(mailService).sendEventCancellationConfirmation(any(), any());

        assertEquals(1, race(() -> reservationService.cancelEventReservation(event.getId(), anna.getId()),
            () -> reservationService.cancelEventReservation(event.getId(), anna.getId())));

        verify(mailService, times(1)).sendEventCancellationConfirmation(any(), any());
    }

    @Test
    void shouldCancelAndMailOnceWhenTheAdminClicksTwice() throws Exception {
        UUID booking = book(anna, slot(2)).getId();
        doAnswer(inv -> hold()).when(mailService).sendAdminCancellationNotification(any());

        assertEquals(1, race(() -> adminParticipantService.cancelReservationByAdmin(booking),
            () -> adminParticipantService.cancelReservationByAdmin(booking)));

        verify(mailService, times(1)).sendAdminCancellationNotification(any());
    }

    @Test
    void shouldRemoveAnEventParticipantAndMailOnceWhenTheAdminClicksTwice() throws Exception {
        Event event = event(5);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        doAnswer(inv -> hold()).when(mailService).sendAdminEventParticipantRemovedNotification(any(), any());

        race(() -> adminParticipantService.cancelEventParticipantByAdmin(event.getId(), anna.getId()),
            () -> adminParticipantService.cancelEventParticipantByAdmin(event.getId(), anna.getId()));

        verify(mailService, times(1)).sendAdminEventParticipantRemovedNotification(any(), any());
    }

    @Test
    void shouldNotBringACancelledBookingBackWhenTheAdminSavesTheGroupSize() throws Exception {
        UUID booking = book(anna, slot(4)).getId();
        doAnswer(inv -> hold()).when(mailService).sendCancellationConfirmation(any());

        assertEquals(1, race(() -> reservationService.cancelReservation(booking, anna.getId()),
            () -> adminParticipantService.updateReservationParticipants(booking, 3)));

        assertEquals(ReservationStatus.CANCELLED, reservationRepository.findById(booking).orElseThrow().getStatus());
    }

    @Test
    void shouldMailOnceWhenTheAdminBlocksTheSlotTwice() throws Exception {
        TimeSlot slot = slot(2);
        book(anna, slot);
        doAnswer(inv -> hold()).when(mailService).sendAdminCancellationNotification(any());

        race(() -> adminService.blockTimeSlot(admin.getId(), slot.getId(), null),
            () -> adminService.blockTimeSlot(admin.getId(), slot.getId(), null));

        verify(mailService, times(1)).sendAdminCancellationNotification(any());
    }

    @Test
    void shouldMailOnceWhenTheAdminDeletesTheSlotTwice() throws Exception {
        TimeSlot slot = slot(2);
        book(anna, slot);
        doAnswer(inv -> hold()).when(mailService).sendAdminCancellationNotification(any());

        assertEquals(1, race(() -> adminService.deleteTimeSlot(admin.getId(), slot.getId()),
            () -> adminService.deleteTimeSlot(admin.getId(), slot.getId())));

        verify(mailService, times(1)).sendAdminCancellationNotification(any());
    }

    @Test
    void shouldMailOnceWhenTheAdminDeletesTheEventTwice() throws Exception {
        Event event = event(5);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        doAnswer(inv -> hold()).when(mailService).sendAdminEventCancellationNotification(any(), any());

        assertEquals(1, race(() -> adminService.deleteEvent(admin.getId(), event.getId()),
            () -> adminService.deleteEvent(admin.getId(), event.getId())));

        verify(mailService, times(1)).sendAdminEventCancellationNotification(any(), any());
    }

    @Test
    void shouldQueueTwoPeopleOnDifferentPlacesWhenTheyJoinAtOnce() throws Exception {
        TimeSlot slot = slot(1);
        book(anna, slot);
        User ben = user("ben");
        User cleo = user("cleo");
        doAnswer(inv -> hold()).when(waitlistMailService).sendWaitlistJoinedConfirmation(any(), any());

        assertEquals(2, race(() -> waitlistService.joinWaitlist(slot.getId(), ben.getId()),
            () -> waitlistService.joinWaitlist(slot.getId(), cleo.getId())));

        assertEquals(2, waitlistRepository.findMaxPositionForSlot(slot.getId()));
    }

    @Test
    void shouldQueueTwoPeopleOnDifferentPlacesWhenTheyJoinAnEventAtOnce() throws Exception {
        Event event = event(1);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        User ben = user("ben");
        User cleo = user("cleo");
        doAnswer(inv -> hold()).when(waitlistMailService).sendEventWaitlistJoinedConfirmation(any(), any());

        assertEquals(2, race(() -> eventWaitlistService.joinEventWaitlist(event.getId(), ben.getId()),
            () -> eventWaitlistService.joinEventWaitlist(event.getId(), cleo.getId())));

        assertEquals(2, eventWaitlistRepository.findMaxPositionForEvent(event.getId()));
    }

    @Test
    void shouldPutTheLoserOfASlotOfferBackInTheQueue() {
        TimeSlot slot = slot(1);
        book(anna, slot);
        User ben = user("ben");
        Waitlist entry = new Waitlist(ben, slot, 1);
        entry.offerSpot(Instant.now().plus(5, ChronoUnit.HOURS));
        UUID id = waitlistRepository.save(entry).getId();

        assertThrows(IllegalStateException.class, () -> waitlistService.confirmOffer(id, ben.getId()));

        assertEquals(WaitlistStatus.WAITING, waitlistRepository.findById(id).orElseThrow().getStatus());
    }

    @Test
    void shouldPutTheLoserOfAnEventOfferBackInTheQueue() {
        Event event = event(1);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        User ben = user("ben");
        EventWaitlist entry = new EventWaitlist(ben, event, 1);
        entry.offerSpot(Instant.now().plus(5, ChronoUnit.HOURS));
        UUID id = eventWaitlistRepository.save(entry).getId();

        assertThrows(IllegalStateException.class, () -> eventWaitlistService.confirmEventOffer(id, ben.getId()));

        assertEquals(WaitlistStatus.WAITING, eventWaitlistRepository.findById(id).orElseThrow().getStatus());
    }

    /** The invitation outlives the booking, so cancelling gives the seat back to the invitee, not to the queue. */
    @Test
    void shouldNotOfferTheQueueASeatThatIsStillHeldForItsInvitee() {
        TimeSlot slot = slot(1);
        reservedSeatRepository.save(new ReservedSeat(slot, anna));
        UUID booking = book(anna, slot).getId();
        User ben = user("ben");
        waitlistRepository.save(new Waitlist(ben, slot, 1));

        reservationService.cancelReservation(booking, anna.getId());

        verify(waitlistMailService, never()).sendWaitlistOfferNotification(any(), any(), any());
        assertEquals(WaitlistStatus.WAITING,
            waitlistRepository.findByUserIdAndSlotId(ben.getId(), slot.getId()).orElseThrow().getStatus());
    }

    @Test
    void shouldNotOfferTheQueueAnEventSeatThatIsStillHeldForItsInvitee() {
        Event event = event(1);
        reservationService.createEventReservation(event.getId(), anna.getId(), null, 1);
        reservedSeatRepository.save(new ReservedSeat(event, anna));
        User ben = user("ben");
        eventWaitlistRepository.save(new EventWaitlist(ben, event, 1));

        reservationService.cancelEventReservation(event.getId(), anna.getId());

        verify(waitlistMailService, never()).sendEventWaitlistOfferNotification(any(), any(), any());
        assertEquals(WaitlistStatus.WAITING,
            eventWaitlistRepository.findByUserIdAndEventId(ben.getId(), event.getId()).orElseThrow().getStatus());
    }

    /** An account on its way out holds nothing: its invitation must not keep the freed seat from the queue. */
    @Test
    void shouldOfferTheQueueTheSeatOfAnInviteeWhoseAccountIsBeingDeleted() {
        TimeSlot slot = slot(1);
        reservedSeatRepository.save(new ReservedSeat(slot, anna));
        book(anna, slot);
        User ben = user("ben");
        waitlistRepository.save(new Waitlist(ben, slot, 1));

        userSeatReleaseService.releaseSeatsAndNotifyWaitlists(anna.getId());

        verify(waitlistMailService, times(1)).sendWaitlistOfferNotification(any(), any(), any());
    }

    /** Runs both at once, the second a moment later. Returns how many went through; a refusal is an answer, any other failure is not. */
    private int race(Runnable first, Runnable second) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> a = pool.submit(() -> accepted(first));
            Thread.sleep(HEAD_START_MS);
            Future<Boolean> b = pool.submit(() -> accepted(second));
            return (a.get() ? 1 : 0) + (b.get() ? 1 : 0);
        } finally {
            pool.shutdown();
        }
    }

    private static boolean accepted(Runnable call) {
        try {
            call.run();
            return true;
        } catch (IllegalStateException | IllegalArgumentException refused) {
            return false;
        }
    }

    private static Object hold() throws InterruptedException {
        Thread.sleep(HOLD_MS);
        return null;
    }

    private Reservation book(User user, TimeSlot slot) {
        return reservationRepository.save(new Reservation(user, slot));
    }

    private TimeSlot slot(int seats) {
        TimeSlot slot = timeSlotRepository.save(new TimeSlot(day, LocalTime.of(18, 0), LocalTime.of(20, 0), seats));
        slots.add(slot.getId());
        return slot;
    }

    private Event event(int seats) {
        Event event = eventRepository.save(new Event("Race", EventType.COURSE, day, day.plusDays(1), seats));
        events.add(event.getId());
        return event;
    }

    private User user(String name) {
        User user = new User("booking-race-" + name + "@test.local", "Ra", "Ce", "+48123123123", "booking-race-" + name);
        user.setEmailVerified(true);
        user = userRepository.save(user);
        users.add(user.getId());
        return user;
    }
}
