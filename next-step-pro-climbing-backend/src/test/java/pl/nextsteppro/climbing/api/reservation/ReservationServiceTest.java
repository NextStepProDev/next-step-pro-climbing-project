package pl.nextsteppro.climbing.api.reservation;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import pl.nextsteppro.climbing.api.activitylog.ActivityLogService;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.event.EventType;
import pl.nextsteppro.climbing.domain.reservation.GuestReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.reservation.SlotParticipantCount;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.MailService;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Comprehensive tests for ReservationService - handles slot and event reservations with validation.
 *
 * Test coverage:
 * - Slot reservation with capacity validation
 * - Booking window checks
 * - Multi-user conflict prevention (overbooking)
 * - Cancellation flow with time window validation
 * - Event reservations with multi-slot handling
 * - Reactivation of cancelled reservations
 * - Edge cases: full slots, past slots, blocked slots, duplicate bookings
 *
 */
@ExtendWith(MockitoExtension.class)
class ReservationServiceTest {

    @Mock
    private ReservationRepository reservationRepository;
    @Mock
    private GuestReservationRepository guestReservationRepository;
    @Mock
    private TimeSlotRepository timeSlotRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private EventRepository eventRepository;
    @Mock
    private MailService mailService;
    @Mock
    private ActivityLogService activityLogService;
    @Mock
    private MessageService msg;
    @Mock
    private WaitlistService waitlistService;
    @Mock
    private EventWaitlistService eventWaitlistService;
    @Mock
    private pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository reservedSeatRepository;

    @Mock
    private pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestRepository trainingRequestRepository;

    @Mock
    private pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository waitlistRepository;

    @Mock
    private pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository eventWaitlistRepository;

    private ReservationService reservationService;
    private User testUser;
    private TimeSlot testSlot;
    private Event testEvent;
    private UUID userId;
    private UUID slotId;
    private UUID eventId;

    @BeforeEach
    void setUp() {
        reservationService = new ReservationService(
            reservationRepository,
            guestReservationRepository,
            timeSlotRepository,
            userRepository,
            eventRepository,
            mailService,
            activityLogService,
            msg,
            waitlistService,
            eventWaitlistService,
            reservedSeatRepository,
            trainingRequestRepository,
            waitlistRepository,
            eventWaitlistRepository,
            mock(pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestRepository.class)
        );

        userId = UUID.randomUUID();
        slotId = UUID.randomUUID();
        eventId = UUID.randomUUID();

        testUser = new User("test@example.com", "John", "Doe", "+48123456789", "johndoe");
        setEntityIdViaReflection(testUser, userId);

        // Create a slot 48 hours in the future (within booking window)
        LocalDate futureDate = LocalDate.now().plusDays(2);
        testSlot = new TimeSlot(futureDate, LocalTime.of(10, 0), LocalTime.of(11, 0), 10);
        setEntityIdViaReflection(testSlot, slotId);

        testEvent = new Event("Test Course", EventType.COURSE,
                              LocalDate.now().plusDays(5), LocalDate.now().plusDays(7), 20);
        testEvent.setDescription("Description");
        setEntityIdViaReflection(testEvent, eventId);
    }

    // ========== SLOT RESERVATION CREATION TESTS ==========

    @Test
    void shouldCreateReservationSuccessfully() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(5);
        when(reservationRepository.findByUserIdAndTimeSlotId(userId, slotId)).thenReturn(null);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.confirmed")).thenReturn("Reservation confirmed");

        // When
        ReservationResultDto result = reservationService.createReservation(slotId, userId, "Test comment", 2);

        // Then
        assertNotNull(result);
        assertTrue(result.success());
        assertEquals("Reservation confirmed", result.message());

        verify(reservationRepository).save(any(Reservation.class));
        verify(mailService).sendReservationConfirmation(any(Reservation.class), any());
        verify(mailService).sendAdminNotification(any(Reservation.class), any());
        verify(activityLogService).logReservationCreated(testUser, testSlot, 2);
    }

    @Test
    void shouldThrowExceptionWhenSlotNotFound() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.empty());

        // When & Then
        assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
    }

    @Test
    void shouldThrowExceptionWhenUserNotFound() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        // When & Then
        assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
    }

    @Test
    void shouldThrowExceptionWhenSlotIsPast() {
        // Given
        LocalDate pastDate = LocalDate.now().minusDays(1);
        TimeSlot pastSlot = new TimeSlot(pastDate, LocalTime.of(10, 0), LocalTime.of(11, 0), 10);
        setEntityIdViaReflection(pastSlot, slotId);

        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(pastSlot));
        when(msg.get("reservation.slot.past")).thenReturn("Cannot book past slot");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("Cannot book past slot", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenBookingWindowTooShort() {
        // Given
        LocalDateTime targetDateTime = LocalDateTime.now().plusHours(6); // Less than 12 hours
        LocalDate targetDate = targetDateTime.toLocalDate();
        LocalTime targetTime = targetDateTime.toLocalTime();
        TimeSlot soonSlot = new TimeSlot(targetDate, targetTime, targetTime.plusHours(1), 10);
        setEntityIdViaReflection(soonSlot, slotId);

        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(soonSlot));
        when(msg.get("reservation.booking.window")).thenReturn("Booking window too short");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("Booking window too short", exception.getMessage());
    }

    @Test
    void shouldAllowInvitedUserToBookInsideBookingWindow() {
        // Given — slot in 6 h (inside the 12 h window), but the user is invited → the window does not apply
        LocalDateTime targetDateTime = LocalDateTime.now().plusHours(6);
        TimeSlot soonSlot = new TimeSlot(targetDateTime.toLocalDate(), targetDateTime.toLocalTime(),
            targetDateTime.toLocalTime().plusHours(1), 10);
        setEntityIdViaReflection(soonSlot, slotId);

        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(soonSlot));
        when(reservedSeatRepository.existsPendingBySlotIdAndUserId(slotId, userId)).thenReturn(true);
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.findByUserIdAndTimeSlotId(userId, slotId)).thenReturn(null);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.confirmed")).thenReturn("Reservation confirmed");

        // When
        ReservationResultDto result = reservationService.createReservation(slotId, userId, null, 1);

        // Then
        assertTrue(result.success());
        verify(reservationRepository).save(any(Reservation.class));
    }

    @Test
    void shouldThrowExceptionWhenSlotIsBlocked() {
        // Given
        testSlot.block("Maintenance");

        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        verify(msg).get("admin.slot.blocked");
    }

    @Test
    void shouldThrowExceptionWhenUserAlreadyHasReservation() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(true);
        when(msg.get("reservation.already.exists")).thenReturn("Already reserved");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("Already reserved", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenSlotIsFull() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(10); // Slot max is 10
        when(msg.get("reservation.no.spots")).thenReturn("No spots available");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("No spots available", exception.getMessage());
    }

    @Test
    void shouldThrowReservedMessageWhenOnlyReservedSeatsRemainForSlot() {
        // Given — 2 physical seats free, but both held for OTHER invitees
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(8); // slot max = 10
        when(reservedSeatRepository.countPendingBySlotIdExcludingUser(slotId, userId)).thenReturn(2);
        when(msg.get("reservation.no.spots.reserved")).thenReturn("Reserved for invited");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("Reserved for invited", exception.getMessage());
    }

    @Test
    void shouldAllowInvitedUserToBookHeldSeat() {
        // Given — 2 physical seats free; 1 held for someone else, the other for OUR user
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(8); // slot max = 10
        when(reservedSeatRepository.countPendingBySlotIdExcludingUser(slotId, userId)).thenReturn(1);
        when(reservationRepository.findByUserIdAndTimeSlotId(userId, slotId)).thenReturn(null);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.confirmed")).thenReturn("Reservation confirmed");

        // When
        ReservationResultDto result = reservationService.createReservation(slotId, userId, null, 1);

        // Then
        assertTrue(result.success());
        verify(reservationRepository).save(any(Reservation.class));
    }

    @Test
    void shouldThrowExceptionWhenNotEnoughSpotsForParticipants() {
        // Given
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(8); // 2 spots left
        when(msg.get(eq("reservation.spots.available"), anyInt(), anyInt()))
            .thenReturn("Only 2 spots available, you requested 3");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 3)
        );
        assertEquals("Only 2 spots available, you requested 3", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenParticipantsLessThanOne() {
        // Given
        when(msg.get("reservation.min.participants")).thenReturn("Minimum 1 participant");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.createReservation(slotId, userId, null, 0)
        );
        assertEquals("Minimum 1 participant", exception.getMessage());
    }

    @Test
    void shouldReactivateCancelledReservation() {
        // Given
        Reservation existingCancelled = new Reservation(testUser, testSlot);
        existingCancelled.cancel();

        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(5);
        when(reservationRepository.findByUserIdAndTimeSlotId(userId, slotId)).thenReturn(existingCancelled);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(msg.get("reservation.confirmed")).thenReturn("Reservation confirmed");

        // When
        reservationService.createReservation(slotId, userId, "Reactivate", 2);

        // Then
        assertTrue(existingCancelled.isConfirmed());
        assertEquals(2, existingCancelled.getParticipants());
        assertEquals("Reactivate", existingCancelled.getComment());

        verify(reservationRepository).save(existingCancelled);
        verify(activityLogService).logReservationReactivated(testUser, testSlot, 2);
    }

    @Test
    void shouldSanitizeCommentWhenCreatingReservation() {
        // Given
        String longComment = "A".repeat(600); // Over 500 limit
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(userId, slotId, ReservationStatus.CONFIRMED))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotId(slotId)).thenReturn(5);
        when(reservationRepository.findByUserIdAndTimeSlotId(userId, slotId)).thenReturn(null);
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.confirmed")).thenReturn("Reservation confirmed");

        // When
        reservationService.createReservation(slotId, userId, longComment, 1);

        // Then
        ArgumentCaptor<Reservation> captor = ArgumentCaptor.forClass(Reservation.class);
        verify(reservationRepository).save(captor.capture());

        Reservation saved = captor.getValue();
        assertNotNull(saved.getComment());
        assertTrue(saved.getComment().length() <= 500);
    }

    @Test
    void shouldRejectReservationForAvailabilityWindow() {
        // Given — an availability window cannot be self-booked, even via the API
        testSlot.setAvailabilityWindow(true);
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(msg.get("reservation.slot.availability.window")).thenReturn("availability window");

        // When & Then
        IllegalStateException ex = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createReservation(slotId, userId, null, 1)
        );
        assertEquals("availability window", ex.getMessage());
        verify(reservationRepository, never()).save(any(Reservation.class));
        verify(mailService, never()).sendReservationConfirmation(any(), any());
    }

    // ========== UPDATE PARTICIPANTS — WAITLIST NOTIFICATION TESTS ==========

    @Test
    void shouldNotifyWaitlistWhenClientReducesSlotParticipants() {
        // Given — confirmed reservation for 4 people on a standalone slot (capacity 10)
        UUID reservationId = UUID.randomUUID();
        Reservation reservation = new Reservation(testUser, testSlot);
        reservation.setParticipants(4);
        setEntityIdViaReflection(reservation, reservationId);

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));
        when(reservationRepository.findSlotIdById(reservationId)).thenReturn(Optional.of(slotId));
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(reservationRepository.countConfirmedByTimeSlotIds(List.of(slotId))).thenReturn(List.of(new SlotParticipantCount(slotId, 4)));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));

        // When — client reduces 4 -> 2, freeing two spots
        reservationService.updateSlotParticipants(reservationId, userId, 2);

        // Then — freed spots must trigger a waitlist offer (standalone slot -> only slot waitlist)
        verify(waitlistService).notifyAll(slotId);
        verify(eventWaitlistService, never()).notifyAll(any());
    }

    @Test
    void shouldNotNotifyWaitlistWhenClientIncreasesSlotParticipants() {
        // Given — confirmed reservation for 2 people on a standalone slot (capacity 10)
        UUID reservationId = UUID.randomUUID();
        Reservation reservation = new Reservation(testUser, testSlot);
        reservation.setParticipants(2);
        setEntityIdViaReflection(reservation, reservationId);

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));
        when(reservationRepository.findSlotIdById(reservationId)).thenReturn(Optional.of(slotId));
        when(timeSlotRepository.findByIdForUpdate(slotId)).thenReturn(Optional.of(testSlot));
        when(reservationRepository.countConfirmedByTimeSlotIds(List.of(slotId))).thenReturn(List.of(new SlotParticipantCount(slotId, 2)));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));

        // When — client increases 2 -> 5 (no spot is freed)
        reservationService.updateSlotParticipants(reservationId, userId, 5);

        // Then — nothing freed, the waitlist must not be touched
        verify(waitlistService, never()).notifyAll(any());
        verify(eventWaitlistService, never()).notifyAll(any());
    }

    // ========== CANCELLATION TESTS ==========

    @Test
    void shouldCancelReservationSuccessfully() {
        // Given
        UUID reservationId = UUID.randomUUID();
        Reservation reservation = new Reservation(testUser, testSlot);
        setEntityIdViaReflection(reservation, reservationId);

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));

        // When
        reservationService.cancelReservation(reservationId, userId);

        // Then
        assertTrue(reservation.isCancelled());

        verify(reservationRepository).save(reservation);
        verify(mailService).sendCancellationConfirmation(reservation);
        verify(mailService).sendUserCancellationAdminNotification(reservation);
        verify(activityLogService).logReservationCancelled(testUser, testSlot, reservation.getParticipants());
    }

    @Test
    void shouldThrowExceptionWhenReservationNotFoundForCancellation() {
        // Given
        UUID reservationId = UUID.randomUUID();
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.empty());

        // When & Then
        assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.cancelReservation(reservationId, userId)
        );
    }

    @Test
    void shouldThrowExceptionWhenCancellingOtherUsersReservation() {
        // Given
        UUID reservationId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        Reservation reservation = new Reservation(testUser, testSlot);
        setEntityIdViaReflection(reservation, reservationId);

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.cancelReservation(reservationId, otherUserId)
        );
        verify(msg).get("error.reservation.not.yours");
    }

    @Test
    void shouldThrowExceptionWhenReservationAlreadyCancelled() {
        // Given
        UUID reservationId = UUID.randomUUID();
        Reservation reservation = new Reservation(testUser, testSlot);
        setEntityIdViaReflection(reservation, reservationId);
        reservation.cancel();

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.cancelReservation(reservationId, userId)
        );
        verify(msg).get("error.reservation.already.cancelled");
    }

    @Test
    void shouldThrowExceptionWhenCancellationWindowTooShort() {
        // Given
        UUID reservationId = UUID.randomUUID();
        LocalDateTime targetDateTime = LocalDateTime.now().plusHours(6); // Less than 12 hours
        LocalDate targetDate = targetDateTime.toLocalDate();
        LocalTime targetTime = targetDateTime.toLocalTime();
        TimeSlot soonSlot = new TimeSlot(targetDate, targetTime, targetTime.plusHours(1), 10);

        Reservation reservation = new Reservation(testUser, soonSlot);
        setEntityIdViaReflection(reservation, reservationId);

        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(reservation));
        when(msg.get("reservation.cancel.window")).thenReturn("Cancellation window too short");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.cancelReservation(reservationId, userId)
        );
        assertEquals("Cancellation window too short", exception.getMessage());
    }

    // ========== EVENT RESERVATION TESTS ==========

    @Test
    void shouldCreateEventReservationSuccessfully() {
        // Given
        List<TimeSlot> eventSlots = List.of(
            createEventSlot(eventId, LocalDate.now().plusDays(5)),
            createEventSlot(eventId, LocalDate.now().plusDays(6)),
            createEventSlot(eventId, LocalDate.now().plusDays(7))
        );

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(eventSlots);
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotIds(anyList()))
            .thenReturn(List.of());
        when(reservationRepository.findByUserIdAndTimeSlotIdIn(eq(userId), anyCollection())).thenReturn(List.of());
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.event.confirmed")).thenReturn("Event reservation confirmed");

        // When
        EventReservationResultDto result = reservationService.createEventReservation(eventId, userId, "Event comment", 2);

        // Then
        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(3, result.slotsReserved());

        verify(reservationRepository, times(3)).save(any(Reservation.class));
        verify(mailService).sendEventReservationConfirmation(testUser, testEvent, 2);
        verify(mailService).sendEventAdminNotification(testUser, testEvent, 2, "Event comment");
        verify(activityLogService).logEventReservationCreated(testUser, testEvent, 2);
    }

    @Test
    void shouldCountEventGuestsAgainstCapacityWhenCreatingEventReservation() {
        // Given — 6 registered + 4 admin-added guests exactly fills a 10-seat event. Guests are
        // booked against the EVENT, so the per-slot confirmed counts do not see them: this path
        // used to read 6/10, report 4 seats free and let four more people in.
        testEvent.setMaxParticipants(10);
        TimeSlot slot = createEventSlot(eventId, LocalDate.now().plusDays(5));

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of(slot));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotIds(anyList()))
            .thenReturn(List.of(new SlotParticipantCount(slot.getId(), 6L)));
        when(guestReservationRepository.sumParticipantsByEventId(eventId)).thenReturn(4);
        when(msg.get(anyString())).thenReturn("No spots");

        // When / Then — the event is full once guests are counted.
        assertThrows(IllegalStateException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1));
        verify(reservationRepository, never()).save(any(Reservation.class));
    }

    @Test
    void shouldLockEventBeforeReadingCapacityWhenCreatingEventReservation() {
        // Given — the lock is what stops two concurrent bookings on the last seat both passing the
        // capacity check. Asserting the locking finder is used keeps a future edit from quietly
        // dropping back to findById, which is how the slot twin's race was avoided all along.
        TimeSlot slot = createEventSlot(eventId, LocalDate.now().plusDays(5));

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of(slot));
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotIds(anyList())).thenReturn(List.of());
        when(reservationRepository.findByUserIdAndTimeSlotIdIn(eq(userId), anyCollection())).thenReturn(List.of());
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.event.confirmed")).thenReturn("Event reservation confirmed");

        // When
        reservationService.createEventReservation(eventId, userId, null, 1);

        // Then
        verify(eventRepository).findByIdForUpdate(eventId);
        verify(eventRepository, never()).findById(eventId);
    }

    @Test
    void shouldRejectBookingAnEventOwnedSlotDirectly() {
        // Given — a slot belonging to an event must be booked through the event, or the caller
        // skips isActive(), blocksEnrollment() and the event-level capacity. The UI hides these
        // slots, but the endpoint is reachable with a slot id read off an event tile.
        TimeSlot eventSlot = createEventSlot(eventId, LocalDate.now().plusDays(5));

        when(timeSlotRepository.findByIdForUpdate(eventSlot.getId())).thenReturn(Optional.of(eventSlot));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(msg.get(anyString())).thenReturn("Slot belongs to an event");

        // When / Then
        assertThrows(IllegalStateException.class,
            () -> reservationService.createReservation(eventSlot.getId(), userId, null, 1));
        verify(reservationRepository, never()).save(any(Reservation.class));
    }

    @Test
    void shouldThrowExceptionWhenEventNotFound() {
        // Given
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.empty());
        when(msg.get("reservation.event.not.found")).thenReturn("Event not found");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1)
        );
        assertEquals("Event not found", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenEventIsInactive() {
        // Given
        testEvent.setActive(false);

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(msg.get("reservation.event.inactive")).thenReturn("Event is inactive");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1)
        );
        assertEquals("Event is inactive", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenEventBookingWindowTooShort() {
        // Given
        LocalDateTime targetDateTime = LocalDateTime.now().plusHours(6); // Less than 12 hours
        Event soonEvent = new Event("Soon Event", EventType.TRAINING,
                                     targetDateTime.toLocalDate(), LocalDate.now().plusDays(2), 20);
        soonEvent.setDescription("Desc");
        soonEvent.setStartTime(targetDateTime.toLocalTime());

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(soonEvent));
        when(msg.get("reservation.event.booking.window")).thenReturn("Event booking window too short");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1)
        );
        assertEquals("Event booking window too short", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenUserAlreadyRegisteredForEvent() {
        // Given
        List<TimeSlot> eventSlots = List.of(createEventSlot(eventId, LocalDate.now().plusDays(5)));

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(eventSlots);
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(true);
        when(msg.get("reservation.event.already.registered")).thenReturn("Already registered for event");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1)
        );
        assertEquals("Already registered for event", exception.getMessage());
    }

    @Test
    void shouldCreateDefaultSlotsWhenEventHasNoSlots() {
        // Given - Event has no slots, so service will create default slots automatically
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of());
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(false);
        when(reservationRepository.countConfirmedByTimeSlotIds(anyList())).thenReturn(List.of());
        when(reservationRepository.findByUserIdAndTimeSlotIdIn(eq(userId), anyCollection())).thenReturn(List.of());
        when(timeSlotRepository.save(any(TimeSlot.class))).thenAnswer(inv -> {
            TimeSlot slot = inv.getArgument(0);
            setEntityIdViaReflection(slot, UUID.randomUUID());
            return slot;
        });
        when(reservationRepository.save(any(Reservation.class))).thenAnswer(inv -> {
            Reservation r = inv.getArgument(0);
            setEntityIdViaReflection(r, UUID.randomUUID());
            return r;
        });
        when(msg.get("reservation.event.confirmed")).thenReturn("Event reservation confirmed");

        // When
        EventReservationResultDto result = reservationService.createEventReservation(eventId, userId, null, 1);

        // Then
        assertNotNull(result);
        assertTrue(result.success());
    }

    @Test
    void shouldThrowExceptionWhenEventIsFull() {
        // Given
        List<TimeSlot> eventSlots = List.of(createEventSlot(eventId, LocalDate.now().plusDays(5)));

        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(eventSlots);
        when(reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(eq(userId), any(UUID.class), eq(ReservationStatus.CONFIRMED)))
            .thenReturn(false);

        // Create mock projection - only stub methods that are actually called
        SlotParticipantCount mockProjection = mock(SlotParticipantCount.class);
        when(mockProjection.countAsInt()).thenReturn(20); // Event max is 20

        when(reservationRepository.countConfirmedByTimeSlotIds(anyList()))
            .thenReturn(List.of(mockProjection));
        when(msg.get("reservation.event.no.spots")).thenReturn("Event is full");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.createEventReservation(eventId, userId, null, 1)
        );
        assertEquals("Event is full", exception.getMessage());
    }

    // ========== EVENT CANCELLATION TESTS ==========

    @Test
    void shouldCancelEventReservationSuccessfully() {
        // Given
        TimeSlot eventSlot = createEventSlot(eventId, LocalDate.now().plusDays(5));
        Reservation reservation = new Reservation(testUser, eventSlot);

        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of(eventSlot));
        when(reservationRepository.findByUserIdAndTimeSlotIdIn(userId, List.of(eventSlot.getId()))).thenReturn(List.of(reservation));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        // Cancelling frees a seat rather than taking one, so it does not need the write lock.
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));

        // When
        reservationService.cancelEventReservation(eventId, userId);

        // Then
        assertTrue(reservation.isCancelled());

        verify(reservationRepository).save(reservation);
        verify(mailService).sendEventCancellationConfirmation(testUser, testEvent);
        verify(mailService).sendUserEventCancellationAdminNotification(testUser, testEvent);
        verify(activityLogService).logEventReservationCancelled(testUser, testEvent);
    }

    @Test
    void shouldThrowExceptionWhenNoSlotsForEventCancellation() {
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        // Given
        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of());
        when(msg.get("reservation.event.no.slots")).thenReturn("No slots for event");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> reservationService.cancelEventReservation(eventId, userId)
        );
        assertEquals("No slots for event", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenEventCancellationWindowTooShort() {
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        // Given
        LocalDateTime targetDateTime = LocalDateTime.now().plusHours(6); // Less than 12 hours
        LocalDate targetDate = targetDateTime.toLocalDate();
        LocalTime targetTime = targetDateTime.toLocalTime();
        TimeSlot soonEventSlot = new TimeSlot(testEvent, targetDate, targetTime, targetTime.plusHours(1), 20);

        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of(soonEventSlot));
        when(msg.get("reservation.cancel.window")).thenReturn("Cancellation window too short");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.cancelEventReservation(eventId, userId)
        );
        assertEquals("Cancellation window too short", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenNoReservationsFoundForEventCancellation() {
        when(eventRepository.findByIdForUpdate(eventId)).thenReturn(Optional.of(testEvent));
        // Given
        TimeSlot eventSlot = createEventSlot(eventId, LocalDate.now().plusDays(5));

        when(timeSlotRepository.findByEventId(eventId)).thenReturn(List.of(eventSlot));
        when(reservationRepository.findByUserIdAndTimeSlotIdIn(userId, List.of(eventSlot.getId()))).thenReturn(List.of());
        when(msg.get("reservation.event.not.found.cancel")).thenReturn("No reservations to cancel");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> reservationService.cancelEventReservation(eventId, userId)
        );
        assertEquals("No reservations to cancel", exception.getMessage());
    }

    // ========== USER RESERVATIONS RETRIEVAL TESTS ==========

    @Test
    void shouldGetUpcomingReservationsSeparatedByStandaloneAndEvent() {
        // Given
        Reservation standaloneReservation = new Reservation(testUser, testSlot);
        setEntityIdViaReflection(standaloneReservation, UUID.randomUUID());

        TimeSlot eventSlot = createEventSlot(eventId, LocalDate.now().plusDays(5));
        Reservation eventReservation = new Reservation(testUser, eventSlot);
        setEntityIdViaReflection(eventReservation, UUID.randomUUID());

        when(reservationRepository.findUpcomingByUserIdIncludingAdminCancelled(eq(userId), any(LocalDate.class), any(LocalTime.class)))
            .thenReturn(List.of(standaloneReservation, eventReservation));

        // When
        MyReservationsDto result = reservationService.getUserUpcomingReservations(userId);

        // Then
        assertNotNull(result);
        assertEquals(1, result.slots().size());
        assertEquals(1, result.events().size());
    }

    @Test
    void shouldGetPastReservationsSeparatedByStandaloneAndEvent() {
        // Given
        LocalDate pastDate = LocalDate.now().minusDays(5);
        TimeSlot pastSlot = new TimeSlot(pastDate, LocalTime.of(10, 0), LocalTime.of(11, 0), 10);
        Reservation pastReservation = new Reservation(testUser, pastSlot);
        setEntityIdViaReflection(pastReservation, UUID.randomUUID());

        when(reservationRepository.findPastByUserId(eq(userId), any(LocalDate.class), any(LocalTime.class), any(Pageable.class)))
            .thenReturn(List.of(pastReservation));

        // When
        MyReservationsDto result = reservationService.getUserPastReservations(userId);

        // Then
        assertNotNull(result);
        assertEquals(1, result.slots().size());
    }

    // ========== MY INVITATIONS TESTS ==========

    @Test
    void shouldReturnEmptyInvitationsWhenUserHasNone() {
        // Given
        when(reservedSeatRepository.findUpcomingPendingSlotInvitesByUserId(eq(userId), any(), any()))
            .thenReturn(List.of());
        when(reservedSeatRepository.findUpcomingPendingEventInvitesByUserId(eq(userId), any()))
            .thenReturn(List.of());

        // When
        List<MyInvitationDto> result = reservationService.getMyInvitations(userId);

        // Then
        assertTrue(result.isEmpty());
    }

    @Test
    void shouldMapAndSortInvitationsByDateWhenUserHasSlotAndEventInvites() {
        // Given: slot invite +2 days, event invite starting +1 day → event should come first
        testEvent.setLocation("Kraków");
        var slotInvite = new pl.nextsteppro.climbing.domain.reservedseat.ReservedSeat(testSlot, testUser);
        var eventInvite = new pl.nextsteppro.climbing.domain.reservedseat.ReservedSeat(testEvent, testUser);
        try {
            var startField = Event.class.getDeclaredField("startDate");
            startField.setAccessible(true);
            startField.set(testEvent, LocalDate.now().plusDays(1));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }

        when(reservedSeatRepository.findUpcomingPendingSlotInvitesByUserId(eq(userId), any(), any()))
            .thenReturn(List.of(slotInvite));
        when(reservedSeatRepository.findUpcomingPendingEventInvitesByUserId(eq(userId), any()))
            .thenReturn(List.of(eventInvite));

        // When
        List<MyInvitationDto> result = reservationService.getMyInvitations(userId);

        // Then
        assertEquals(2, result.size());

        MyInvitationDto first = result.get(0);
        assertEquals("EVENT", first.type());
        assertEquals(eventId, first.eventId());
        assertNull(first.slotId());
        assertEquals("Test Course", first.title());
        assertEquals("COURSE", first.eventType());
        assertEquals("Kraków", first.location());

        MyInvitationDto second = result.get(1);
        assertEquals("SLOT", second.type());
        assertEquals(slotId, second.slotId());
        assertNull(second.eventId());
        assertEquals(testSlot.getDate(), second.date());
        assertEquals(testSlot.getStartTime(), second.startTime());
        assertEquals(testSlot.getEndTime(), second.endTime());
    }

    // ========== HELPER METHODS ==========

    private TimeSlot createEventSlot(UUID eventId, LocalDate date) {
        TimeSlot slot = new TimeSlot(testEvent, date, LocalTime.of(10, 0), LocalTime.of(12, 0), 20);
        setEntityIdViaReflection(slot, UUID.randomUUID());
        return slot;
    }

    private void setEntityIdViaReflection(Object entity, UUID id) {
        try {
            var idField = entity.getClass().getDeclaredField("id");
            idField.setAccessible(true);
            idField.set(entity, id);

            var createdAtField = entity.getClass().getDeclaredField("createdAt");
            createdAtField.setAccessible(true);
            createdAtField.set(entity, Instant.now());

            var updatedAtField = entity.getClass().getDeclaredField("updatedAt");
            updatedAtField.setAccessible(true);
            updatedAtField.set(entity, Instant.now());
        } catch (Exception e) {
            throw new RuntimeException("Failed to set entity ID", e);
        }
    }
}
