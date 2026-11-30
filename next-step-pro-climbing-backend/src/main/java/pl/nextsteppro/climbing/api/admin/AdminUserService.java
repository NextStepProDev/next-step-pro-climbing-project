package pl.nextsteppro.climbing.api.admin;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.activitylog.ActivityLogService;
import pl.nextsteppro.climbing.api.contact.ContactConversationErasure;
import pl.nextsteppro.climbing.api.reservation.UserSeatReleaseService;
import pl.nextsteppro.climbing.api.trainingcalendar.AttachmentSupport;
import pl.nextsteppro.climbing.api.trainingcalendar.CommentFileSupport;
import pl.nextsteppro.climbing.config.EvictCalendarCaches;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.AuthMailService;
import pl.nextsteppro.climbing.infrastructure.mail.MailService;
import pl.nextsteppro.climbing.infrastructure.security.JwtAuthenticationFilter;

import java.util.List;
import java.util.UUID;

/**
 * The admin's hand on user accounts: the list, roles, the athlete flag, mail to users, forced
 * logout and deletion. Split out of {@link AdminService}, which kept the calendar side (slots,
 * events, invitations, participants); nothing there calls into this.
 */
@Service
@Transactional
public class AdminUserService {

    private final UserRepository userRepository;
    private final AuthTokenRepository authTokenRepository;
    private final MailService mailService;
    private final AuthMailService authMailService;
    private final ActivityLogService activityLogService;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final MessageService msg;
    private final UserSeatReleaseService userSeatReleaseService;
    private final CommentFileSupport commentFileSupport;
    private final AttachmentSupport attachmentSupport;
    private final ContactConversationErasure contactConversationErasure;

    public AdminUserService(UserRepository userRepository,
                            AuthTokenRepository authTokenRepository,
                            MailService mailService,
                            AuthMailService authMailService,
                            ActivityLogService activityLogService,
                            JwtAuthenticationFilter jwtAuthenticationFilter,
                            MessageService msg,
                            UserSeatReleaseService userSeatReleaseService,
                            CommentFileSupport commentFileSupport,
                            AttachmentSupport attachmentSupport,
                            ContactConversationErasure contactConversationErasure) {
        this.userRepository = userRepository;
        this.authTokenRepository = authTokenRepository;
        this.mailService = mailService;
        this.authMailService = authMailService;
        this.activityLogService = activityLogService;
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.msg = msg;
        this.userSeatReleaseService = userSeatReleaseService;
        this.commentFileSupport = commentFileSupport;
        this.attachmentSupport = attachmentSupport;
        this.contactConversationErasure = contactConversationErasure;
    }

    @Transactional(readOnly = true)
    public List<UserAdminDto> getAllUsers() {
        return userRepository.findAll().stream()
            .map(u -> new UserAdminDto(
                u.getId(),
                u.getFirstName(),
                u.getLastName(),
                u.getEmail(),
                u.getPhone(),
                u.getRole().name(),
                u.getCreatedAt(),
                u.isNewsletterSubscribed(),
                u.isAthlete(),
                u.isEmailVerified()
            ))
            .toList();
    }

    public void makeAdmin(UUID adminId, UUID userId) {
        User user = requireUser(userId);
        VerifiedAccounts.require(user, msg);

        user.setRole(UserRole.ADMIN);
        userRepository.save(user);
        jwtAuthenticationFilter.evictUser(userId);

        User admin = requireUser(adminId);
        activityLogService.logAdminUserMakeAdmin(admin, user);
    }

    public void removeAdmin(UUID adminId, UUID userId) {
        User user = requireUser(userId);

        if (!user.isAdmin()) {
            throw new IllegalStateException(msg.get("admin.user.not.admin"));
        }
        // The panel offers this button on every admin row, the caller's own included. Demoting the
        // only admin leaves nobody who can promote anyone back — ADMIN_EMAIL only works at
        // registration — so the way out would be SQL on the production database.
        if (userRepository.countByRole(UserRole.ADMIN) <= 1) {
            throw new IllegalStateException(msg.get("admin.user.last.admin"));
        }

        user.setRole(UserRole.USER);
        userRepository.save(user);
        jwtAuthenticationFilter.evictUser(userId);

        User admin = requireUser(adminId);
        activityLogService.logAdminUserAdminRemoved(admin, user);
    }

    /** Toggles the coach-designated athlete flag (personal training calendar access). Data is kept on un-flag. */
    public void setAthlete(UUID adminId, UUID userId, boolean isAthlete) {
        User user = requireUser(userId);
        // Only when granting: taking the flag away from an account that turned out to be
        // unverified has to stay possible, or the guard would trap the very state it forbids.
        if (isAthlete) {
            VerifiedAccounts.require(user, msg);
        }

        user.setAthlete(isAthlete);
        userRepository.save(user);

        User admin = requireUser(adminId);
        activityLogService.logAdminUserAthleteToggled(admin, user, isAthlete);
    }

    public int sendMailToUsers(SendMailRequest request) {
        List<User> users;
        if (request.recipientType() == RecipientType.ALL) {
            users = userRepository.findAll();
        } else if (request.recipientType() == RecipientType.NEWSLETTER) {
            users = userRepository.findAllByNewsletterSubscribedTrue();
        } else {
            if (request.userIds() == null || request.userIds().isEmpty()) {
                throw new IllegalArgumentException(msg.get("error.mail.recipients.required"));
            }
            users = userRepository.findAllById(request.userIds());
        }

        List<User> recipients = users.stream()
            .filter(User::isEmailVerified)
            .toList();

        boolean isNewsletter = request.recipientType() == RecipientType.NEWSLETTER;
        // One background campaign task (sequential, isolated executor) instead of fanning out
        // N async tasks onto the transactional mail queue — see MailService#sendBulk.
        mailService.sendBulk(recipients, request.subject(), request.body(), isNewsletter);

        return recipients.size();
    }

    /**
     * Forces the user to be logged out of all devices (e.g. compromised account).
     * Deletes all refresh tokens — access tokens (15 min) expire on their own.
     */
    public void forceLogout(UUID adminId, UUID userId) {
        User user = requireUser(userId);

        authTokenRepository.deleteByUserIdAndTokenType(userId, TokenType.REFRESH_TOKEN);
        jwtAuthenticationFilter.evictUser(userId);

        User admin = requireUser(adminId);
        activityLogService.logAdminUserForceLogout(admin, user);
    }

    @EvictCalendarCaches
    // Their ascents cascade away with the row; the cached public feed would keep showing them
    // for the rest of the TTL. Mirrors UserService.deleteAccount — the two deletion paths have
    // drifted apart before (see UserSeatReleaseService).
    @CacheEvict(value = "publicAscents", allEntries = true)
    public void deleteUser(UUID adminId, UUID userId) {
        User user = requireUser(userId);

        if (user.isAdmin()) {
            throw new IllegalStateException(msg.get("admin.user.cannot.delete.admin"));
        }

        authMailService.sendAccountDeletedByAdminNotification(user);
        // Shared with UserService.deleteAccount: cancelling the reservations is only half the job —
        // the freed seats have to be offered to whoever is queued for them, and the user has to come
        // off the queues they were waiting on. This path used to do neither.
        userSeatReleaseService.releaseSeatsAndNotifyWaitlists(userId);
        // Same reason, same method as the self-deletion path: the comment attachment rows go with
        // the cascade, the files on disk need unlinking by hand.
        commentFileSupport.purgeForUser(userId);
        // Same again for the materials on their plan — reference-counted, because one file can also
        // belong to a template or to a copy on somebody else's calendar. Mirrors the self-deletion
        // path; these used to be left to the six-hourly orphan sweep.
        attachmentSupport.purgeForUser(userId);
        // And what they wrote from the contact form while signed out — shared with self-deletion.
        contactConversationErasure.eraseChatOf(user);
        authTokenRepository.deleteAllByUserId(userId);
        userRepository.delete(user);
        jwtAuthenticationFilter.evictUser(userId);

        User admin = requireUser(adminId);
        // Who it was is deliberately not recorded — see ActivityLogService.logAdminUserDeleted.
        activityLogService.logAdminUserDeleted(admin);
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }
}
