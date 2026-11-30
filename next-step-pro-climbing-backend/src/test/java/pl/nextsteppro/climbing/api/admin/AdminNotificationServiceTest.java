package pl.nextsteppro.climbing.api.admin;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestStatus;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for AdminNotificationService.getNotifications — badge counters (pending training requests,
 * new reservations and new waitlist signups since the per-admin "seen" marker).
 */
@ExtendWith(MockitoExtension.class)
class AdminNotificationServiceTest {

    @Mock private ReservationRepository reservationRepository;
    @Mock private UserRepository userRepository;
    @Mock private WaitlistRepository waitlistRepository;
    @Mock private EventWaitlistRepository eventWaitlistRepository;
    @Mock private TrainingRequestRepository trainingRequestRepository;
    @Mock private pl.nextsteppro.climbing.api.trainingcalendar.TrainingCalendarService trainingCalendarService;
    @Mock private UnassignedSessionCounter unassignedSessionCounter;
    @Mock private pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestRepository rescheduleRequestRepository;
    @Mock private pl.nextsteppro.climbing.domain.contact.ContactConversationRepository contactConversationRepository;

    private AdminNotificationService adminNotificationService;

    @BeforeEach
    void setUp() {
        adminNotificationService = new AdminNotificationService(
            userRepository, reservationRepository, waitlistRepository, eventWaitlistRepository,
            trainingRequestRepository, trainingCalendarService, unassignedSessionCounter,
            rescheduleRequestRepository, contactConversationRepository,
            null); // messages: only a missing admin reaches them, not exercised here
    }

    /**
     * The dot exists so a forgotten contractor cannot go unnoticed, so it is a STATE count: it
     * ignores both "seen" markers and asks about today in Warsaw, the same window the settlements
     * list applies — the container's own clock is UTC and is two hours off in summer.
     */
    @Test
    void shouldReportSessionsWithNoPayerRegardlessOfAnySeenMarker() {
        // Given
        UUID adminId = UUID.randomUUID();
        User admin = mock(User.class);
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));
        LocalDate todayInWarsaw = LocalDate.now(ZoneId.of("Europe/Warsaw"));
        when(unassignedSessionCounter.countUnassigned(any())).thenReturn(2);

        // When
        AdminNotificationsDto notifications = adminNotificationService.getNotifications(adminId);

        // Then
        assertEquals(2, notifications.unassignedSessions());
        verify(unassignedSessionCounter).countUnassigned(argThat(day ->
            // Tolerates the run straddling midnight in Warsaw, nothing wider
            !day.isBefore(todayInWarsaw) && !day.isAfter(todayInWarsaw.plusDays(1))));
    }

    @Test
    void shouldSumWaitlistCountsFromBothWaitlistsWhenBuildingNotifications() {
        // Given
        UUID adminId = UUID.randomUUID();
        Instant seenAt = Instant.parse("2026-07-01T10:00:00Z");
        User admin = mock(User.class);
        when(admin.getAdminReservationsSeenAt()).thenReturn(seenAt);
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(trainingRequestRepository.countByStatus(TrainingRequestStatus.PENDING)).thenReturn(2);
        when(reservationRepository.countConfirmedCreatedAfter(seenAt)).thenReturn(3);
        when(waitlistRepository.countActiveCreatedAfter(seenAt)).thenReturn(1);
        when(eventWaitlistRepository.countActiveCreatedAfter(seenAt)).thenReturn(4);

        // When
        AdminNotificationsDto notifications = adminNotificationService.getNotifications(adminId);

        // Then
        assertEquals(2, notifications.pendingRequests());
        assertEquals(3, notifications.newReservations());
        assertEquals(5, notifications.newWaitlistEntries());
    }

    @Test
    void shouldReturnZeroWaitlistEntriesWhenNothingNewSinceSeenMarker() {
        // Given
        UUID adminId = UUID.randomUUID();
        Instant seenAt = Instant.parse("2026-07-01T10:00:00Z");
        User admin = mock(User.class);
        when(admin.getAdminReservationsSeenAt()).thenReturn(seenAt);
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));
        when(trainingRequestRepository.countByStatus(TrainingRequestStatus.PENDING)).thenReturn(0);
        when(reservationRepository.countConfirmedCreatedAfter(seenAt)).thenReturn(0);
        when(waitlistRepository.countActiveCreatedAfter(seenAt)).thenReturn(0);
        when(eventWaitlistRepository.countActiveCreatedAfter(seenAt)).thenReturn(0);

        // When
        AdminNotificationsDto notifications = adminNotificationService.getNotifications(adminId);

        // Then
        assertEquals(0, notifications.newWaitlistEntries());
    }
}
