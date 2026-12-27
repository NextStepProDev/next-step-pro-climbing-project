package pl.nextsteppro.climbing.api.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import pl.nextsteppro.climbing.api.NotFound;
import pl.nextsteppro.climbing.api.auth.AuthDtos.*;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.domain.newsletter.NewsletterConsentLog;
import pl.nextsteppro.climbing.domain.newsletter.NewsletterConsentLogRepository;
import pl.nextsteppro.climbing.domain.user.Emails;
import pl.nextsteppro.climbing.domain.user.Nicknames;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.AuthMailService;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;
import pl.nextsteppro.climbing.infrastructure.security.PasswordPolicyValidator;

import org.springframework.context.i18n.LocaleContextHolder;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final Set<String> SUPPORTED_LANGUAGES = Set.of("pl", "en", "es");
    private static final Duration PASSWORD_RESET_EXPIRATION = Duration.ofHours(1);
    private static final Duration RESEND_COOLDOWN = Duration.ofMinutes(1);
    /**
     * Grace window after a refresh token is first used, during which concurrent refreshes are
     * still accepted. Without it, several open browser tabs whose access tokens expire at the same
     * time race to rotate the shared refresh token: the first wins and the rest get a "revoked"
     * error and are logged out. The window lets those concurrent refreshes all succeed.
     */
    private static final Duration REFRESH_ROTATION_GRACE = Duration.ofSeconds(30);

    private final UserRepository userRepository;
    private final AuthTokenRepository authTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthMailService authMailService;
    private final AdminEmailConfig adminEmailConfig;
    private final MessageService msg;
    private final NewsletterConsentLogRepository consentLogRepository;
    private final PasswordPolicyValidator passwordPolicy;
    private final VerificationLinkIssuer verificationLinkIssuer;
    private final AccountConfirmation accountConfirmation;

    /**
     * Pre-computed BCrypt hash used to equalize login response time when an account does not
     * exist (or is OAuth-only). Derived from the configured PasswordEncoder at construction, so it
     * always carries the same cost factor as real password hashes — never hardcode a literal, or a
     * cost-factor mismatch would re-open the timing side-channel it is meant to close.
     */
    private final String dummyHash;
    private final SessionTokens sessionTokens;
    private final PasswordAttempts passwordAttempts;
    private final TransactionTemplate transactions;
    private final AccountMailLimit mailLimit;

    public AuthService(
            UserRepository userRepository,
            AuthTokenRepository authTokenRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuthMailService authMailService,
            AdminEmailConfig adminEmailConfig,
            MessageService msg,
            NewsletterConsentLogRepository consentLogRepository,
            PasswordPolicyValidator passwordPolicy,
            VerificationLinkIssuer verificationLinkIssuer,
            AccountConfirmation accountConfirmation,
            SessionTokens sessionTokens,
            PasswordAttempts passwordAttempts,
            TransactionTemplate transactions,
            AccountMailLimit mailLimit) {
        this.mailLimit = mailLimit;
        this.sessionTokens = sessionTokens;
        this.passwordAttempts = passwordAttempts;
        this.transactions = transactions;
        this.userRepository = userRepository;
        this.authTokenRepository = authTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.authMailService = authMailService;
        this.adminEmailConfig = adminEmailConfig;
        this.msg = msg;
        this.consentLogRepository = consentLogRepository;
        this.passwordPolicy = passwordPolicy;
        this.verificationLinkIssuer = verificationLinkIssuer;
        this.accountConfirmation = accountConfirmation;
        this.dummyHash = passwordEncoder.encode("timing-attack-mitigation-dummy");
    }

    /**
     * ⚠️ Not {@code @Transactional}, and neither are {@link #login} and {@link #resetPassword}: hashing
     * is slow, may queue ({@code ThrottledPasswordEncoder}), and a transaction around it would keep one
     * of the eight database connections waiting with it. Only the writes go in one.
     */
    public MessageResponse register(RegisterRequest request) {
        mailLimit.requireRoom();
        if (userRepository.existsByEmail(Emails.normalize(request.email()))) {
            throw new IllegalArgumentException(msg.get("auth.email.exists"));
        }

        passwordPolicy.validate(request.password(), request.email(), request.firstName(), request.lastName());

        User user = new User(
            request.email(),
            request.firstName(),
            request.lastName(),
            request.phone(),
            Nicknames.generate(request.firstName(), request.lastName())
        );
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setPreferredLanguage(resolveLanguage(request.preferredLanguage()));
        user.setNewsletterSubscribed(Boolean.TRUE.equals(request.newsletterSubscribed()));
        user.setNewsletterChoiceMade(true);
        if (Boolean.TRUE.equals(request.newsletterSubscribed())) {
            user.setNewsletterSubscribedAt(Instant.now());
        }

        transactions.executeWithoutResult(status -> createAccount(user));

        return new MessageResponse(msg.get("auth.register.success"));
    }

    private void createAccount(User user) {
        if (adminEmailConfig.isAdminEmail(user.getEmail())) {
            user.setRole(UserRole.ADMIN);
            log.info("AUTO-ADMIN-PROMOTION: {} promoted to ADMIN during registration", user.getId());
        }

        userRepository.save(user);
        log.info("User registered: {}", user.getId());

        if (user.isNewsletterSubscribed()) {
            consentLogRepository.save(new NewsletterConsentLog(user, "SUBSCRIBED", "REGISTRATION"));
        }

        sendVerificationEmail(user);
    }

    public AuthTokensResponse login(LoginRequest request) {
        User user = userRepository.findByEmail(Emails.normalize(request.email())).orElse(null);

        // Timing-attack / user-enumeration mitigation: when the account does not exist (or is
        // OAuth-only and has no password), still run a full BCrypt comparison against a dummy hash
        // so the response latency matches a real password check. Without this, a missing email
        // returns in ~1ms while an existing one takes ~100ms+ (BCrypt cost 12), letting an attacker
        // enumerate registered emails purely from timing.
        if (user == null) {
            passwordEncoder.matches(request.password(), dummyHash);
            throw new IllegalArgumentException(msg.get("auth.login.invalid"));
        }

        String checkedHash = user.getPasswordHash();
        if (checkedHash == null) {
            passwordEncoder.matches(request.password(), dummyHash);
            throw new IllegalArgumentException(msg.get("auth.login.oauth"));
        }

        passwordAttempts.require(user.getId(), request.password(),
            () -> new IllegalArgumentException(msg.get("auth.login.invalid")));

        if (!user.isEmailVerified()) {
            throw new EmailNotVerifiedException(msg.get("auth.email.not.verified"));
        }

        return transactions.execute(status -> openSession(user.getId(), checkedHash));
    }

    private AuthTokensResponse openSession(UUID userId, String checkedHash) {
        User user = userRepository.findById(userId).orElseThrow(NotFound.user());
        // The check may have waited in a queue. A password replaced meanwhile ended every session, and
        // the old one must not open another after that.
        if (!checkedHash.equals(user.getPasswordHash())) {
            throw new IllegalArgumentException(msg.get("auth.login.invalid"));
        }

        if (!user.isAdmin() && adminEmailConfig.isAdminEmail(user.getEmail())) {
            user.setRole(UserRole.ADMIN);
            userRepository.save(user);
            log.info("AUTO-ADMIN-PROMOTION: {} promoted to ADMIN during login", user.getId());
        }

        log.info("User logged in: {}", user.getId());
        return generateTokens(user);
    }

    @Transactional
    public MessageResponse verifyEmail(String token) {
        String tokenHash = jwtService.hashToken(token);

        // Asked before the token's validity: once the account is confirmed, any of its links — spent,
        // expired or still live — gets the same success and changes nothing. Corporate mail gateways
        // (Defender Safe Links and the like) open every link in an incoming message, some in a real
        // browser that runs our confirmation page, so the scanner spent the token and the person
        // clicking a minute later was told "invalid link" about an active account. A second live link
        // (after a resend) confirmed all over again: another welcome mail, log entry and badge.
        if (authTokenRepository.isLinkOfConfirmedAccount(tokenHash)) {
            return new MessageResponse(msg.get("auth.verify.success"));
        }

        // Two requests with the same link can both get this far (a double click, or a mail scanner
        // running alongside the reader), and the slower one gets the same answer as any other late
        // click. It finds the link spent in one of two places: here, when the faster one committed
        // since the question above, or in spend() below, having waited there for it to commit.
        AuthToken authToken = authTokenRepository
            .findValidToken(tokenHash, TokenType.EMAIL_VERIFICATION, Instant.now()).orElse(null);
        if (authToken == null) {
            if (authTokenRepository.isLinkOfConfirmedAccount(tokenHash)) {
                return new MessageResponse(msg.get("auth.verify.success"));
            }
            throw new IllegalArgumentException(msg.get("auth.verify.invalid"));
        }
        if (authTokenRepository.spend(authToken.getId(), Instant.now()) == 0) {
            return new MessageResponse(msg.get("auth.verify.success"));
        }

        User user = authToken.getUser();
        accountConfirmation.confirm(user, AccountConfirmation.ConfirmationSource.EMAIL_LINK);
        userRepository.save(user);

        authMailService.sendWelcomeEmail(user);

        log.info("Email verified for: {}", user.getId());
        return new MessageResponse(msg.get("auth.verify.success"));
    }

    @Transactional
    public MessageResponse resendVerification(ResendVerificationRequest request) {
        mailLimit.requireRoom();
        User user = userRepository.findByEmail(Emails.normalize(request.email())).orElse(null);

        // One answer whatever the address turns out to be: unknown, or confirmed already. Saying
        // "already confirmed" told anyone who typed an address that it has an account here.
        if (user == null || user.isEmailVerified()) {
            return new MessageResponse(msg.get("auth.resend.success"));
        }

        // Cooldown: silently skip the resend and return the generic success message. Throwing a
        // distinct 409 here would leak account existence — two requests for a target email (first
        // 200, second 409) would reveal that the account exists, an enumeration oracle.
        if (authTokenRepository.hasRecentUnusedToken(user.getId(), TokenType.EMAIL_VERIFICATION, Instant.now().minus(RESEND_COOLDOWN))) {
            return new MessageResponse(msg.get("auth.resend.success"));
        }

        sendVerificationEmail(user);
        return new MessageResponse(msg.get("auth.resend.success"));
    }

    /**
     * Exchanges a dead confirmation link for a fresh one. This is the way out of the screen someone
     * lands on after clicking a link that has expired: the token is already in the URL, so nothing
     * has to be typed and nothing has to be guessed.
     *
     * <p>Unlike {@link #resendVerification(ResendVerificationRequest)} the answers here are
     * specific rather than hedged. That method has to say "if an account exists we sent a mail"
     * whatever happens, because an email address is something anyone can type and a distinct answer
     * would turn it into an oracle for which addresses are registered. A token is not: whoever
     * holds it was handed it by us, in a mail to that account. There is no one to hide the account
     * from, so it can be told plainly what happened — which is precisely what the address-based
     * variant is unable to do, and why someone whose account had already been deleted would sit
     * there waiting for a mail that a green success message had promised.
     */
    @Transactional
    public MessageResponse resendVerificationByToken(String token) {
        mailLimit.requireRoom();
        String tokenHash = jwtService.hashToken(token);

        // Deliberately not findValidToken: an expired — indeed an already used — row is exactly the
        // case this method exists for. The row is the only thing tying this click to a user, which
        // is why verification rows outlive their own expiry (UnverifiedAccountRetentionService).
        AuthToken authToken = authTokenRepository
            .findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc(tokenHash, TokenType.EMAIL_VERIFICATION)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("auth.resend.token.unknown")));

        User user = authToken.getUser();

        if (user.isEmailVerified()) {
            return new MessageResponse(msg.get("auth.resend.already.verified"));
        }

        // Cooldown against someone hammering the button; no enumeration concern here, so the reply
        // is the same one a real send gives rather than a deliberately vague one.
        if (authTokenRepository.hasRecentUnusedToken(user.getId(), TokenType.EMAIL_VERIFICATION, Instant.now().minus(RESEND_COOLDOWN))) {
            return new MessageResponse(msg.get("auth.resend.token.sent"));
        }

        sendVerificationEmail(user);
        log.info("Verification link renewed from an expired one for: {}", user.getId());
        return new MessageResponse(msg.get("auth.resend.token.sent"));
    }

    @Transactional
    public MessageResponse forgotPassword(ForgotPasswordRequest request) {
        mailLimit.requireRoom();
        User user = userRepository.findByEmail(Emails.normalize(request.email())).orElse(null);

        // Return success even if user doesn't exist (security)
        if (user == null) {
            return new MessageResponse(msg.get("auth.forgot.success"));
        }

        if (user.getPasswordHash() == null) {
            // User registered via OAuth, no password to reset
            return new MessageResponse(msg.get("auth.forgot.success"));
        }

        // Cooldown: silently skip the send and return the generic success message. Throwing a
        // distinct 409 here would leak account existence — two requests for a target email (first
        // 200, second 409) would reveal that the account exists, an enumeration oracle.
        if (authTokenRepository.hasRecentUnusedToken(user.getId(), TokenType.PASSWORD_RESET, Instant.now().minus(RESEND_COOLDOWN))) {
            return new MessageResponse(msg.get("auth.forgot.success"));
        }

        sendPasswordResetEmail(user);
        return new MessageResponse(msg.get("auth.forgot.success"));
    }

    public MessageResponse resetPassword(ResetPasswordRequest request) {
        String tokenHash = jwtService.hashToken(request.token());

        AuthToken authToken = authTokenRepository.findValidToken(tokenHash, TokenType.PASSWORD_RESET, Instant.now())
            .orElseThrow(() -> new IllegalArgumentException(msg.get("auth.reset.invalid")));

        User owner = authToken.getUser();
        passwordPolicy.validate(request.newPassword(), owner.getEmail(), owner.getFirstName(), owner.getLastName());
        String newHash = passwordEncoder.encode(request.newPassword());

        transactions.executeWithoutResult(status -> storeResetPassword(authToken.getId(), owner.getId(), newHash));
        return new MessageResponse(msg.get("auth.reset.success"));
    }

    private void storeResetPassword(UUID tokenId, UUID userId, String newHash) {
        // Spent only once the new password is acceptable, so a refused one does not cost the link.
        if (authTokenRepository.spend(tokenId, Instant.now()) == 0) {
            throw new IllegalArgumentException(msg.get("auth.reset.invalid"));
        }

        User user = userRepository.findById(userId).orElseThrow(NotFound.user());
        user.setPasswordHash(newHash);
        // Whoever opened the mailed link owns the mailbox. Leaving the lock on kept them out for the
        // rest of the 15 minutes with the right, brand new password in hand.
        user.resetFailedLoginAttempts();
        userRepository.save(user);
        sessionTokens.revokeAllAfterNewPassword(userId);

        authMailService.sendPasswordChangedNotification(user);
        log.info("Password reset for: {}", userId);
    }

    /**
     * ⚠️ {@code noRollbackFor}: the reuse branch below revokes every session and THEN throws — under
     * the default rollback rule the revocation would be undone by the very exception announcing it.
     */
    @Transactional(noRollbackFor = IllegalArgumentException.class)
    public AuthTokensResponse refreshTokens(RefreshTokenRequest request) {
        String refreshToken = request.refreshToken();

        if (!jwtService.validateToken(refreshToken)) {
            throw new IllegalArgumentException(msg.get("auth.refresh.invalid"));
        }

        if (!jwtService.isRefreshToken(refreshToken)) {
            throw new IllegalArgumentException(msg.get("auth.refresh.invalid.type"));
        }

        // Verify refresh token exists in database and is still refreshable. A short grace window
        // after first use (REFRESH_ROTATION_GRACE) lets concurrent refreshes — e.g. several open
        // tabs whose access tokens expired at once — all succeed, instead of the losers of the
        // rotation race getting "revoked" and being logged out.
        String tokenHash = jwtService.hashToken(refreshToken);
        Instant now = Instant.now();
        AuthToken storedToken = authTokenRepository
            .findRefreshableToken(tokenHash, TokenType.REFRESH_TOKEN, now, now.minus(REFRESH_ROTATION_GRACE))
            .orElseThrow(() -> {
                revokeOnReuse(tokenHash);
                return new IllegalArgumentException(msg.get("auth.refresh.revoked"));
            });

        User user = storedToken.getUser();

        // Rotate: mark used on first use only, so the grace window is measured from the first
        // refresh (the token stops being accepted REFRESH_ROTATION_GRACE after that first use).
        if (storedToken.getUsedAt() == null) {
            storedToken.markAsUsed();
            authTokenRepository.save(storedToken);
        }

        log.debug("Tokens refreshed for: {}", user.getId());
        return generateTokens(user);
    }

    /**
     * A refresh token that is not refreshable but DOES exist and was already used, past the grace
     * window, is a token replayed after rotation — either a thief using the copy, or the owner
     * using it after the thief rotated it. Neither can be told from the other, so every session of
     * that person ends: the owner logs in again, the thief does not get to. (An expired or unknown
     * token is not reuse and changes nothing.)
     */
    private void revokeOnReuse(String tokenHash) {
        authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc(tokenHash, TokenType.REFRESH_TOKEN)
            .filter(token -> token.getUsedAt() != null && token.getExpiresAt().isAfter(Instant.now()))
            .ifPresent(token -> {
                UUID userId = token.getUser().getId();
                log.warn("REFRESH-TOKEN-REUSE: rotated refresh token presented again, all sessions revoked for user {}", userId);
                sessionTokens.revokeAll(userId);
            });
    }

    /**
     * Ends THIS session on the server, not only in the browser. Before this, logging out only
     * dropped the tokens client-side, so a copied refresh token stayed good for seven days after the
     * owner pressed "log out". Idempotent and unauthenticated on purpose: the token is the
     * credential, and a dead one deletes nothing.
     */
    @Transactional
    public void logout(String refreshToken) {
        authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc(
                jwtService.hashToken(refreshToken), TokenType.REFRESH_TOKEN)
            .ifPresent(authTokenRepository::delete);
    }

    private AuthTokensResponse generateTokens(User user) {
        return sessionTokens.issue(user);
    }

    private void sendVerificationEmail(User user) {
        mailLimit.countOne();
        authMailService.sendVerificationEmail(user, verificationLinkIssuer.issue(user));
    }

    private void sendPasswordResetEmail(User user) {
        mailLimit.countOne();
        String token = jwtService.generateSecureToken();
        String tokenHash = jwtService.hashToken(token);
        Instant expiration = Instant.now().plus(PASSWORD_RESET_EXPIRATION);

        AuthToken authToken = new AuthToken(user, tokenHash, TokenType.PASSWORD_RESET, expiration);
        authTokenRepository.save(authToken);

        authMailService.sendPasswordResetEmail(user, token);
    }

    private String resolveLanguage(String requested) {
        if (requested != null && SUPPORTED_LANGUAGES.contains(requested)) {
            return requested;
        }
        String headerLang = LocaleContextHolder.getLocale().getLanguage();
        if (SUPPORTED_LANGUAGES.contains(headerLang)) {
            return headerLang;
        }
        return "en";
    }
}
