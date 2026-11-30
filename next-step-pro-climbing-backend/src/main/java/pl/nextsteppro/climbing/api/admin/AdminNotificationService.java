package pl.nextsteppro.climbing.api.admin;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.trainingcalendar.TrainingCalendarService;
import pl.nextsteppro.climbing.domain.contact.ContactConversationRepository;
import pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestRepository;
import pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestStatus;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestStatus;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.time.LocalDate;
import java.util.UUID;

import static pl.nextsteppro.climbing.domain.AppTime.WARSAW;

/**
 * The admin panel's badge counters and the markers that clear them. Split out of
 * {@link AdminService}: it only counts, it changes nothing but the admin's own "seen" markers.
 */
@Service
@Transactional
public class AdminNotificationService {

    private final UserRepository userRepository;
    private final ReservationRepository reservationRepository;
    private final WaitlistRepository waitlistRepository;
    private final EventWaitlistRepository eventWaitlistRepository;
    private final TrainingRequestRepository trainingRequestRepository;
    private final TrainingCalendarService trainingCalendarService;
    private final UnassignedSessionCounter unassignedSessionCounter;
    private final RescheduleRequestRepository rescheduleRequestRepository;
    private final ContactConversationRepository contactConversationRepository;
    private final MessageService msg;

    public AdminNotificationService(UserRepository userRepository,
                                    ReservationRepository reservationRepository,
                                    WaitlistRepository waitlistRepository,
                                    EventWaitlistRepository eventWaitlistRepository,
                                    TrainingRequestRepository trainingRequestRepository,
                                    TrainingCalendarService trainingCalendarService,
                                    UnassignedSessionCounter unassignedSessionCounter,
                                    RescheduleRequestRepository rescheduleRequestRepository,
                                    ContactConversationRepository contactConversationRepository,
                                    MessageService msg) {
        this.userRepository = userRepository;
        this.reservationRepository = reservationRepository;
        this.waitlistRepository = waitlistRepository;
        this.eventWaitlistRepository = eventWaitlistRepository;
        this.trainingRequestRepository = trainingRequestRepository;
        this.trainingCalendarService = trainingCalendarService;
        this.unassignedSessionCounter = unassignedSessionCounter;
        this.rescheduleRequestRepository = rescheduleRequestRepository;
        this.contactConversationRepository = contactConversationRepository;
        this.msg = msg;
    }

    /**
     * Badge counters: pending training requests (inherent state — PENDING) plus new
     * reservations and waitlist joins since last "read" (per-admin marker
     * {@code adminReservationsSeenAt}, reset by entering the Reservations tab via
     * {@link #markReservationsSeen}), plus newly confirmed accounts since this admin's separate
     * {@code adminUsersSeenAt} marker ({@link #markUsersSeen}).
     */
    @Transactional(readOnly = true)
    public AdminNotificationsDto getNotifications(UUID adminId) {
        User admin = requireUser(adminId);
        int pendingRequests = trainingRequestRepository.countByStatus(TrainingRequestStatus.PENDING);
        int newReservations = reservationRepository.countConfirmedCreatedAfter(admin.getAdminReservationsSeenAt());
        int newWaitlistEntries = waitlistRepository.countActiveCreatedAfter(admin.getAdminReservationsSeenAt())
            + eventWaitlistRepository.countActiveCreatedAfter(admin.getAdminReservationsSeenAt());
        long athleteActivity = trainingCalendarService.getTotalAthleteActivity(adminId);
        // Deliberately unfiltered by role: an admin auto-promoted at registration is still a new
        // confirmed account, and the badge clears on the first visit to the Users list anyway.
        int newUsers = userRepository.countByEmailVerifiedAtAfter(admin.getAdminUsersSeenAt());
        int unassignedSessions = unassignedSessionCounter.countUnassigned(LocalDate.now(WARSAW));
        int pendingReschedules = rescheduleRequestRepository.countByStatus(RescheduleRequestStatus.PENDING);
        int unreadMessages = contactConversationRepository.countUnreadForStaff();
        return new AdminNotificationsDto(pendingRequests, newReservations, newWaitlistEntries,
            athleteActivity, newUsers, unassignedSessions, pendingReschedules, unreadMessages);
    }

    public void markReservationsSeen(UUID adminId) {
        User admin = requireUser(adminId);
        admin.markAdminReservationsSeen();
    }

    public void markUsersSeen(UUID adminId) {
        User admin = requireUser(adminId);
        admin.markAdminUsersSeen();
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }
}
