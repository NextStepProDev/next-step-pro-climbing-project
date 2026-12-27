package pl.nextsteppro.climbing.api.user;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import pl.nextsteppro.climbing.api.auth.AuthDtos.AuthTokensResponse;
import pl.nextsteppro.climbing.api.auth.PasswordAttempts;
import pl.nextsteppro.climbing.api.auth.SessionTokens;
import pl.nextsteppro.climbing.config.EvictCalendarCaches;
import pl.nextsteppro.climbing.domain.newsletter.NewsletterConsentLog;
import pl.nextsteppro.climbing.domain.newsletter.NewsletterConsentLogRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.AuthMailService;
import pl.nextsteppro.climbing.infrastructure.security.PasswordPolicyValidator;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;
import pl.nextsteppro.climbing.infrastructure.storage.StoredFiles;

import org.jspecify.annotations.Nullable;

import java.io.IOException;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Service
@Transactional
public class UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthMailService authMailService;
    private final MessageService msg;
    private final NewsletterConsentLogRepository consentLogRepository;
    private final FileStorageService fileStorageService;
    private final PasswordPolicyValidator passwordPolicy;
    private final SessionTokens sessionTokens;
    private final PasswordAttempts passwordAttempts;
    private final TransactionTemplate transactions;
    private final AccountErasure accountErasure;

    public UserService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       AuthMailService authMailService,
                       MessageService msg,
                       NewsletterConsentLogRepository consentLogRepository,
                       FileStorageService fileStorageService,
                       PasswordPolicyValidator passwordPolicy,
                       SessionTokens sessionTokens,
                       PasswordAttempts passwordAttempts,
                       TransactionTemplate transactions,
                       AccountErasure accountErasure) {
        this.accountErasure = accountErasure;
        this.sessionTokens = sessionTokens;
        this.passwordAttempts = passwordAttempts;
        this.transactions = transactions;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authMailService = authMailService;
        this.msg = msg;
        this.consentLogRepository = consentLogRepository;
        this.fileStorageService = fileStorageService;
        this.passwordPolicy = passwordPolicy;
    }

    @Transactional
    public User uploadAvatar(UUID userId, MultipartFile file) throws IOException {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
        String oldFilename = user.getAvatarFilename();
        String filename = fileStorageService.store(file, AccountErasure.AVATAR_FOLDER);
        user.setAvatarFilename(filename);
        userRepository.save(user);
        if (oldFilename != null) {
            StoredFiles.deleteQuietly(fileStorageService, oldFilename, AccountErasure.AVATAR_FOLDER, "avatar");
        }
        return user;
    }

    @Transactional
    public User deleteAvatar(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
        String oldFilename = user.getAvatarFilename();
        if (oldFilename != null) {
            user.setAvatarFilename(null);
            userRepository.save(user);
            StoredFiles.deleteQuietly(fileStorageService, oldFilename, AccountErasure.AVATAR_FOLDER, "avatar");
        }
        return user;
    }

    @Transactional(readOnly = true)
    public User getProfile(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }

    public User updateProfile(UUID userId, String firstName, String lastName, String phone, String nickname) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        if (firstName != null) user.setFirstName(firstName);
        if (lastName != null) user.setLastName(lastName);
        if (phone != null) user.setPhone(phone);
        if (nickname != null) user.setNickname(nickname);

        return userRepository.save(user);
    }

    /**
     * Changes the password and ends every OTHER session: all refresh tokens go, and the caller gets
     * a fresh pair back so this device stays signed in.
     *
     * <p>⚠️ Before this, a stolen session survived the password change — the one thing a person
     * does on suspecting theft — for the seven days its refresh token had left. Reset by e-mail
     * always revoked; the change from Settings did not.
     *
     * <p>A wrong current password counts against the same lockout as login (5 → 15 minutes).
     * Without it this endpoint was an unlimited password oracle for anyone holding a stolen access
     * token.
     *
     * <p>⚠️ {@code SUPPORTS} instead of the class's default, here and on {@link #deleteAccount}: the
     * password is compared with no transaction open (see {@link PasswordAttempts} for why), and only
     * the writes go in one.
     */
    @Transactional(propagation = Propagation.SUPPORTS)
    public AuthTokensResponse changePassword(UUID userId, String currentPassword, String newPassword) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        if (!user.hasPassword()) {
            throw new IllegalStateException(msg.get("user.no.password"));
        }
        String checkedHash = user.getPasswordHash();
        requireCurrentPassword(user, currentPassword, "user.wrong.current.password");

        passwordPolicy.validate(newPassword, user.getEmail(), user.getFirstName(), user.getLastName());
        String newHash = passwordEncoder.encode(newPassword);

        return transactions.execute(status -> storeNewPassword(userId, checkedHash, newHash));
    }

    private AuthTokensResponse storeNewPassword(UUID userId, @Nullable String checkedHash, String newHash) {
        User user = getProfile(userId);
        // Replaced by someone else while this request was being checked (a reset from the mailbox, say):
        // the password it was let in with is no longer the right one.
        if (!Objects.equals(checkedHash, user.getPasswordHash())) {
            throw new IllegalStateException(msg.get("user.wrong.current.password"));
        }
        user.setPasswordHash(newHash);
        userRepository.save(user);
        sessionTokens.revokeAllAfterNewPassword(userId);

        authMailService.sendPasswordChangedNotification(user);
        return sessionTokens.issue(user);
    }

    private void requireCurrentPassword(User user, @Nullable String password, String wrongKey) {
        passwordAttempts.require(user.getId(), password, () -> new IllegalStateException(msg.get(wrongKey)));
    }

    @EvictCalendarCaches
    // The ascents go with the account (ON DELETE CASCADE), but the public feed is cached for
    // five minutes — without this the name of somebody who just erased their account keeps
    // being served. Same reasoning as the opt-out switch: "you disappear within five minutes"
    // is not an answer to a request for removal.
    @CacheEvict(value = "publicAscents", allEntries = true)
    @Transactional(propagation = Propagation.SUPPORTS)
    public void deleteAccount(UUID userId, @Nullable String password) {
        User user = getProfile(userId);
        if (user.hasPassword()) {
            requireCurrentPassword(user, password, "user.wrong.password");
        }
        transactions.executeWithoutResult(status -> eraseAccount(userId));
    }

    private void eraseAccount(UUID userId) {
        User user = getProfile(userId);
        // Same lock-out as demoting the last admin (AdminService.removeAdmin): with the only admin
        // gone nobody can promote anyone, and ADMIN_EMAIL works only at registration.
        if (user.isAdmin() && userRepository.countByRole(UserRole.ADMIN) <= 1) {
            throw new IllegalStateException(msg.get("user.delete.last.admin"));
        }

        int cancelledReservations = accountErasure.erase(user);
        authMailService.sendAccountSelfDeletedAdminNotification(user, cancelledReservations);
    }

    /**
     * Logs the user out of all devices — deletes all their refresh tokens.
     * Access tokens (15 min) stay valid until expiry (stateless JWT), but afterwards
     * no device can refresh the session → real logout everywhere within ≤15 min.
     */
    public void logoutAllDevices(UUID userId) {
        sessionTokens.revokeAll(userId);
    }

    public void updateNotificationPreference(UUID userId, boolean enabled) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        user.setEmailNotificationsEnabled(enabled);
        userRepository.save(user);
    }

    public void updateChatReplyMail(UUID userId, boolean enabled) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        user.setChatReplyMail(enabled);
        userRepository.save(user);
    }

    /**
     * Adds or removes this climber from the public recent-ascents list.
     *
     * <p>Evicts that list's cache: somebody switching visibility off has asked to disappear, and
     * "in up to five minutes" is not an answer to that request.
     */
    @CacheEvict(value = "publicAscents", allEntries = true)
    public void updateAscentsVisibility(UUID userId, boolean publicVisible) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        user.setAscentsPublic(publicVisible);
        userRepository.save(user);
    }

    public void updateLanguagePreference(UUID userId, String language) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        user.setPreferredLanguage(language);
        userRepository.save(user);
    }

    public void updateNewsletterSubscription(UUID userId, boolean subscribed) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));

        user.setNewsletterSubscribed(subscribed);
        user.setNewsletterChoiceMade(true);
        if (subscribed) {
            user.setNewsletterSubscribedAt(Instant.now());
        }
        userRepository.save(user);
        consentLogRepository.save(new NewsletterConsentLog(user, subscribed ? "SUBSCRIBED" : "UNSUBSCRIBED", "SETTINGS"));
    }

    /**
     * Checks the unsubscribe link is real without acting on it and answers with the recipient's
     * language, so the confirmation page speaks the same one the email did. Read-only on purpose:
     * this page is fetched by mail scanners as often as by people.
     */
    @Transactional(readOnly = true)
    public String resolveUnsubscribeLanguage(String token) {
        return findUnsubscribeRecipient(token).getPreferredLanguage();
    }

    /** @return the recipient's language, for the confirmation page. */
    public String unsubscribeByToken(String token) {
        User user = findUnsubscribeRecipient(token);
        user.setNewsletterSubscribed(false);
        user.setNewsletterChoiceMade(true);
        userRepository.save(user);
        consentLogRepository.save(new NewsletterConsentLog(user, "UNSUBSCRIBED", "EMAIL_LINK"));
        return user.getPreferredLanguage();
    }

    private User findUnsubscribeRecipient(String token) {
        UUID parsed;
        try {
            parsed = UUID.fromString(token);
        } catch (IllegalArgumentException e) {
            // Anything that is not a UUID is a mangled link, not a lookup — same answer either way.
            throw new IllegalArgumentException(msg.get("error.unsubscribe.token.invalid"));
        }
        return userRepository.findByNewsletterUnsubscribeToken(parsed)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.unsubscribe.token.invalid")));
    }

    /**
     * The unsubscribe link that goes into every newsletter. It is the recipient's permanent token,
     * not a freshly minted one — see {@link User#getNewsletterUnsubscribeToken()} for why every
     * email carries the same value.
     */
    @Transactional(readOnly = true)
    public String newsletterUnsubscribeToken(User user) {
        return user.getNewsletterUnsubscribeToken().toString();
    }
}
