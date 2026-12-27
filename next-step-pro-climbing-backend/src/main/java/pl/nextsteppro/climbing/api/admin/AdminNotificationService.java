package pl.nextsteppro.climbing.api.admin;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.trainingcalendar.TrainingCalendarService;
import pl.nextsteppro.climbing.domain.contact.ContactConversationRepository;
import pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestRepository;
import pl.nextsteppro.climbing.domain.reschedule.RescheduleRequestStatus;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.teamseen.TeamSeenMarkerRepository;
import pl.nextsteppro.climbing.domain.teamseen.TeamSeenTopic;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestRepository;
import pl.nextsteppro.climbing.domain.trainingrequest.TrainingRequestStatus;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.waitlist.EventWaitlistRepository;
import pl.nextsteppro.climbing.domain.waitlist.WaitlistRepository;

import java.time.Instant;
import java.time.LocalDate;

import static pl.nextsteppro.climbing.domain.AppTime.WARSAW;

/**
 * The admin panel's badge counters and the markers that clear them. Split out of
 * {@link AdminService}: it only counts, it changes nothing but the "seen" markers.
 *
 * <p>⚠️ The markers belong to the TEAM, not to an admin: whatever one admin has read is read for all
 * of them, exactly like messages in the contact chat. Nothing here takes an admin id, so a counter
 * cannot quietly go back to being personal.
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
    private final TeamSeenMarkerRepository teamSeenMarkers;

    public AdminNotificationService(UserRepository userRepository,
                                    ReservationRepository reservationRepository,
                                    WaitlistRepository waitlistRepository,
                                    EventWaitlistRepository eventWaitlistRepository,
                                    TrainingRequestRepository trainingRequestRepository,
                                    TrainingCalendarService trainingCalendarService,
                                    UnassignedSessionCounter unassignedSessionCounter,
                                    RescheduleRequestRepository rescheduleRequestRepository,
                                    ContactConversationRepository contactConversationRepository,
                                    TeamSeenMarkerRepository teamSeenMarkers) {
        this.userRepository = userRepository;
        this.reservationRepository = reservationRepository;
        this.waitlistRepository = waitlistRepository;
        this.eventWaitlistRepository = eventWaitlistRepository;
        this.trainingRequestRepository = trainingRequestRepository;
        this.trainingCalendarService = trainingCalendarService;
        this.unassignedSessionCounter = unassignedSessionCounter;
        this.rescheduleRequestRepository = rescheduleRequestRepository;
        this.contactConversationRepository = contactConversationRepository;
        this.teamSeenMarkers = teamSeenMarkers;
    }

    /**
     * Badge counters: pending training requests (inherent state — PENDING) plus new
     * reservations and waitlist joins since last "read" (reset by
     * entering the Reservations tab via {@link #markReservationsSeen}), plus newly confirmed
     * accounts since their own, separate marker ({@link #markUsersSeen}).
     */
    @Transactional(readOnly = true)
    public AdminNotificationsDto getNotifications() {
        Instant reservationsSeen = teamSeenMarkers.seenAt(TeamSeenTopic.RESERVATIONS);
        int pendingRequests = trainingRequestRepository.countByStatus(TrainingRequestStatus.PENDING);
        int newReservations = reservationRepository.countConfirmedCreatedAfter(reservationsSeen);
        int newWaitlistEntries = waitlistRepository.countActiveCreatedAfter(reservationsSeen)
            + eventWaitlistRepository.countActiveCreatedAfter(reservationsSeen);
        long athleteActivity = trainingCalendarService.getTotalAthleteActivity();
        // Deliberately unfiltered by role: an admin auto-promoted at registration is still a new
        // confirmed account, and the badge clears on the first visit to the Users list anyway.
        int newUsers = userRepository.countByEmailVerifiedAtAfter(teamSeenMarkers.seenAt(TeamSeenTopic.USERS));
        int unassignedSessions = unassignedSessionCounter.countUnassigned(LocalDate.now(WARSAW));
        int pendingReschedules = rescheduleRequestRepository.countByStatus(RescheduleRequestStatus.PENDING);
        int unreadMessages = contactConversationRepository.countUnreadForStaff();
        return new AdminNotificationsDto(pendingRequests, newReservations, newWaitlistEntries,
            athleteActivity, newUsers, unassignedSessions, pendingReschedules, unreadMessages);
    }

    public void markReservationsSeen() {
        teamSeenMarkers.markSeen(TeamSeenTopic.RESERVATIONS, Instant.now());
    }

    public void markUsersSeen() {
        teamSeenMarkers.markSeen(TeamSeenTopic.USERS, Instant.now());
    }
}
