package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pl.nextsteppro.climbing.api.auth.AuthDtos.*;
import pl.nextsteppro.climbing.api.contact.ContactConversationClaim;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.domain.newsletter.NewsletterConsentLogRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.AuthMailService;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;

import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Comprehensive tests for AuthService - handles registration, login, email verification, and password reset.
 *
 * Test coverage:
 * - Registration flow with email verification
 * - Login with password validation and failed attempt tracking
 * - Email verification with token validation
 * - Password reset flow
 * - Token refresh with rotation
 * - Admin email auto-promotion
 * - Edge cases: duplicate email, unverified login, expired tokens, account lockout
 */
@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private AuthTokenRepository authTokenRepository;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private JwtService jwtService;
    @Mock
    private AuthMailService authMailService;
    @Mock
    private AdminEmailConfig adminEmailConfig;
    @Mock
    private MessageService msg;
    @Mock
    private NewsletterConsentLogRepository consentLogRepository;
    @Mock
    private pl.nextsteppro.climbing.infrastructure.security.PasswordPolicyValidator passwordPolicy;
    @Mock
    private VerificationLinkIssuer verificationLinkIssuer;
    @Mock
    private pl.nextsteppro.climbing.api.activitylog.ActivityLogService activityLogService;

    // Real, not a mock: confirming is two writes that must happen together (the flag and the
    // activity entry), and a stubbed-out AccountConfirmation would let this test keep passing
    // while verifyEmail stopped marking anything confirmed at all.
    private AccountConfirmation accountConfirmation;
    private final AccountMailLimit mailLimit = new AccountMailLimit(1, 100);
    private AuthService authService;
    private User testUser;

    @BeforeEach
    void setUp() {
        accountConfirmation = new AccountConfirmation(activityLogService, mock(ContactConversationClaim.class));
        authService = new AuthService(
            userRepository,
            authTokenRepository,
            passwordEncoder,
            jwtService,
            authMailService,
            adminEmailConfig,
            msg,
            consentLogRepository,
            passwordPolicy,
            verificationLinkIssuer,
            accountConfirmation,
            new SessionTokens(jwtService, authTokenRepository),
            // Real as well: what these tests assert about the lockout is its behaviour.
            new PasswordAttempts(userRepository, passwordEncoder, mock(PlatformTransactionManager.class)),
            new TransactionTemplate(mock(PlatformTransactionManager.class)),
            mailLimit
        );

        testUser = new User("test@example.com", "John", "Doe", "+48123456789", "johndoe");
        setUserIdViaReflection(testUser, UUID.randomUUID());
        testUser.setPasswordHash("hashedPassword");
        testUser.setEmailVerified(true);
        testUser.setRole(UserRole.USER);
        lenient().when(userRepository.findById(testUser.getId())).thenReturn(Optional.of(testUser));
        lenient().when(userRepository.findByIdForUpdate(testUser.getId())).thenReturn(Optional.of(testUser));
    }

    // ========== REGISTRATION TESTS ==========

    @Test
    void shouldRegisterNewUserSuccessfully() {
        // Given
        RegisterRequest request = new RegisterRequest(
            "new@example.com",
            "password123",
            "Jane",
            "Smith",
            "+48987654321",
            null,
            null
        );
        when(userRepository.existsByEmail(request.email())).thenReturn(false);
        when(passwordEncoder.encode(request.password())).thenReturn("encodedPassword");
        when(adminEmailConfig.isAdminEmail(request.email())).thenReturn(false);
        when(verificationLinkIssuer.issue(any(User.class))).thenReturn("secureToken123");
        when(msg.get("auth.register.success")).thenReturn("Registration successful");

        // When
        MessageResponse response = authService.register(request);

        // Then
        assertNotNull(response);
        assertEquals("Registration successful", response.message());

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());

        User savedUser = userCaptor.getValue();
        assertEquals(request.email(), savedUser.getEmail());
        assertEquals(request.firstName(), savedUser.getFirstName());
        assertEquals(request.lastName(), savedUser.getLastName());
        assertEquals(request.phone(), savedUser.getPhone());
        assertEquals("encodedPassword", savedUser.getPasswordHash());
        assertFalse(savedUser.isEmailVerified());
        assertEquals(UserRole.USER, savedUser.getRole());

        verify(authMailService).sendVerificationEmail(any(User.class), eq("secureToken123"));
    }

    @Test
    void shouldThrowExceptionWhenEmailAlreadyExists() {
        // Given
        RegisterRequest request = new RegisterRequest(
            "existing@example.com",
            "password123",
            "Jane",
            "Smith",
            "+48987654321",
            null,
            null
        );
        when(userRepository.existsByEmail(request.email())).thenReturn(true);
        when(msg.get("auth.email.exists")).thenReturn("Email already exists");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.register(request)
        );
        assertEquals("Email already exists", exception.getMessage());

        verify(userRepository, never()).save(any(User.class));
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    @Test
    void shouldAutoPromoteAdminDuringRegistration() {
        // Given
        RegisterRequest request = new RegisterRequest(
            "admin@nextsteppro.pl",
            "password123",
            "Admin",
            "User",
            "+48123456789",
            null,
            null
        );
        when(userRepository.existsByEmail(request.email())).thenReturn(false);
        when(passwordEncoder.encode(request.password())).thenReturn("encodedPassword");
        when(adminEmailConfig.isAdminEmail(request.email())).thenReturn(true);
        when(verificationLinkIssuer.issue(any(User.class))).thenReturn("secureToken123");
        when(msg.get("auth.register.success")).thenReturn("Registration successful");

        // When
        authService.register(request);

        // Then
        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());

        User savedUser = userCaptor.getValue();
        assertEquals(UserRole.ADMIN, savedUser.getRole());
    }

    @Test
    void shouldGenerateUniqueNicknameDuringRegistration() {
        // Given
        RegisterRequest request = new RegisterRequest(
            "test@example.com",
            "password123",
            "John-Paul",
            "Smith",
            "+48123456789",
            null,
            null
        );
        when(userRepository.existsByEmail(request.email())).thenReturn(false);
        when(passwordEncoder.encode(request.password())).thenReturn("encodedPassword");
        when(adminEmailConfig.isAdminEmail(request.email())).thenReturn(false);
        when(verificationLinkIssuer.issue(any(User.class))).thenReturn("secureToken123");
        when(msg.get("auth.register.success")).thenReturn("Registration successful");

        // When
        authService.register(request);

        // Then
        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());

        User savedUser = userCaptor.getValue();
        // First name without the hyphen, the last name's initial — the same shape Google sign-up gets.
        assertTrue(savedUser.getNickname().startsWith("johnpauls_"), savedUser.getNickname());
        assertTrue(savedUser.getNickname().matches("^[\\p{L}\\p{N}_]+$"));
    }

    // ========== LOGIN TESTS ==========

    @Test
    void shouldLoginSuccessfullyWithValidCredentials() {
        // Given
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(true);
        when(adminEmailConfig.isAdminEmail(request.email())).thenReturn(false);
        when(jwtService.generateAccessToken(testUser)).thenReturn("accessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("refreshToken");
        when(jwtService.hashToken("refreshToken")).thenReturn("hashedRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        AuthTokensResponse response = authService.login(request);

        // Then
        assertNotNull(response);
        assertEquals("accessToken", response.accessToken());
        assertEquals("refreshToken", response.refreshToken());
        assertEquals(900L, response.expiresIn());

        verify(authTokenRepository).save(any(AuthToken.class));
    }

    @Test
    void shouldThrowExceptionWhenUserNotFound() {
        // Given
        LoginRequest request = new LoginRequest("nonexistent@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.empty());
        when(msg.get("auth.login.invalid")).thenReturn("Invalid credentials");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.login(request)
        );
        assertEquals("Invalid credentials", exception.getMessage());
    }

    @Test
    void shouldRunPasswordCheckEvenWhenUserDoesNotExist() {
        // Given - timing-attack mitigation: a missing email must still trigger a BCrypt comparison
        // so the response time is indistinguishable from a real (existing) account.
        LoginRequest request = new LoginRequest("nonexistent@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.empty());
        when(msg.get("auth.login.invalid")).thenReturn("Invalid credentials");

        // When
        assertThrows(IllegalArgumentException.class, () -> authService.login(request));

        // Then - a password comparison ran despite no user being found
        verify(passwordEncoder).matches(eq("password123"), any());
    }

    @Test
    void shouldRunPasswordCheckEvenWhenOAuthUserHasNoPassword() {
        // Given - OAuth-only accounts (no password hash) must also burn the same BCrypt time.
        testUser.setPasswordHash(null);
        testUser.setOauthProvider("google");
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(msg.get("auth.login.oauth")).thenReturn("OAuth user cannot login with password");

        // When
        assertThrows(IllegalArgumentException.class, () -> authService.login(request));

        // Then - a password comparison ran even though there is no stored password hash
        verify(passwordEncoder).matches(eq("password123"), any());
    }

    @Test
    void shouldThrowExceptionWhenPasswordIsWrong() {
        // Given
        LoginRequest request = new LoginRequest("test@example.com", "wrongPassword");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(false);
        when(msg.get("auth.login.invalid")).thenReturn("Invalid credentials");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.login(request)
        );
        assertEquals("Invalid credentials", exception.getMessage());

        assertEquals(1, testUser.getFailedLoginAttempts());
    }

    @Test
    void shouldIncrementFailedAttemptsAndLockAccountAfter5Failures() {
        // Given
        testUser.incrementFailedLoginAttempts(); // 1
        testUser.incrementFailedLoginAttempts(); // 2
        testUser.incrementFailedLoginAttempts(); // 3
        testUser.incrementFailedLoginAttempts(); // 4

        LoginRequest request = new LoginRequest("test@example.com", "wrongPassword");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(false);

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> authService.login(request)
        );
        assertEquals("auth.login.locked", exception.getMessage());

        assertTrue(testUser.isAccountLocked());
        assertEquals(5, testUser.getFailedLoginAttempts());
        assertTrue(testUser.getRemainingLockoutMinutes() > 0);
    }

    @Test
    void shouldRejectLoginWhenAccountIsLocked() {
        // Given
        testUser.incrementFailedLoginAttempts();
        testUser.incrementFailedLoginAttempts();
        testUser.incrementFailedLoginAttempts();
        testUser.incrementFailedLoginAttempts();
        testUser.incrementFailedLoginAttempts();

        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> authService.login(request)
        );
        assertEquals("auth.login.locked", exception.getMessage());
    }

    @Test
    void shouldNotOpenASessionWithAPasswordThatWasReplacedWhileItWasBeingChecked() {
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), "hashedPassword")).thenAnswer(call -> {
            testUser.setPasswordHash("setByTheOwnerMeanwhile");
            return true;
        });
        when(msg.get("auth.login.invalid")).thenReturn("Invalid credentials");

        assertThrows(IllegalArgumentException.class, () -> authService.login(request));

        verify(authTokenRepository, never()).save(any());
    }

    @Test
    void shouldNotCostAnAttemptWhenTheServerIsTooBusyToCompare() {
        for (int i = 0; i < 4; i++) testUser.incrementFailedLoginAttempts();
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash()))
            .thenThrow(new LocalizedMessage.Conflict("auth.server.busy"));

        var refusal = assertThrows(LocalizedMessage.Conflict.class, () -> authService.login(request));

        assertEquals("auth.server.busy", refusal.messageKey());
        assertEquals(4, testUser.getFailedLoginAttempts());
        assertFalse(testUser.isAccountLocked());
    }

    @Test
    void shouldThrowExceptionWhenEmailNotVerified() {
        // Given
        testUser.setEmailVerified(false);
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(true);
        when(msg.get("auth.email.not.verified")).thenReturn("Email not verified");

        // When & Then
        IllegalStateException exception = assertThrows(
            IllegalStateException.class,
            () -> authService.login(request)
        );
        assertEquals("Email not verified", exception.getMessage());
    }

    @Test
    void shouldResetFailedAttemptsOnSuccessfulLogin() {
        // Given
        testUser.incrementFailedLoginAttempts();
        testUser.incrementFailedLoginAttempts();

        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(true);
        when(adminEmailConfig.isAdminEmail(request.email())).thenReturn(false);
        when(jwtService.generateAccessToken(testUser)).thenReturn("accessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("refreshToken");
        when(jwtService.hashToken("refreshToken")).thenReturn("hashedRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        authService.login(request);

        // Then
        assertEquals(0, testUser.getFailedLoginAttempts());
        assertNull(testUser.getLockedUntil());
    }

    @Test
    void shouldThrowExceptionWhenOAuthUserTriesToLoginWithPassword() {
        // Given
        testUser.setPasswordHash(null);
        testUser.setOauthProvider("google");

        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(msg.get("auth.login.oauth")).thenReturn("OAuth user cannot login with password");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.login(request)
        );
        assertEquals("OAuth user cannot login with password", exception.getMessage());
    }

    @Test
    void shouldAutoPromoteAdminDuringLogin() {
        // Given
        LoginRequest request = new LoginRequest("test@example.com", "password123");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches(request.password(), testUser.getPasswordHash())).thenReturn(true);
        when(adminEmailConfig.isAdminEmail(testUser.getEmail())).thenReturn(true);
        when(jwtService.generateAccessToken(testUser)).thenReturn("accessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("refreshToken");
        when(jwtService.hashToken("refreshToken")).thenReturn("hashedRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        authService.login(request);

        // Then
        assertEquals(UserRole.ADMIN, testUser.getRole());
        verify(userRepository, atLeast(1)).save(testUser);
    }

    // ========== EMAIL VERIFICATION TESTS ==========

    @Test
    void shouldVerifyEmailSuccessfully() {
        // Given
        String token = "verificationToken123";
        String hashedToken = "hashedToken123";
        AuthToken authToken = new AuthToken(testUser, hashedToken, TokenType.EMAIL_VERIFICATION, Instant.now().plusSeconds(900));
        testUser.setEmailVerified(false);

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(Optional.of(authToken));
        when(authTokenRepository.spend(any(), any(Instant.class))).thenReturn(1);
        when(msg.get("auth.verify.success")).thenReturn("Email verified");

        // When
        MessageResponse response = authService.verifyEmail(token);

        // Then
        assertEquals("Email verified", response.message());
        assertTrue(testUser.isEmailVerified());
        assertNotNull(testUser.getEmailVerifiedAt());

        verify(userRepository).save(testUser);
        verify(authTokenRepository).spend(any(), any(Instant.class));
        // The admin panel badge counts email_verified_at, so a confirmation the timeline cannot
        // show would leave the dot claiming an account nobody can find.
        verify(activityLogService).logAccountConfirmed(testUser, "e-mail");
    }

    @Test
    void shouldThrowExceptionWhenVerificationTokenIsInvalid() {
        // Given
        String token = "invalidToken";
        String hashedToken = "hashedInvalidToken";

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(Optional.empty());
        when(msg.get("auth.verify.invalid")).thenReturn("Invalid verification token");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.verifyEmail(token)
        );
        assertEquals("Invalid verification token", exception.getMessage());
    }

    @Test
    void shouldReportSuccessWhenLinkWasAlreadyUsedForConfirmedAccount() {
        // Given — a mail scanner opened the link first, so the token is spent but the account is live
        String token = "scannedToken";
        String hashedToken = "hashedScannedToken";

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.isLinkOfConfirmedAccount(hashedToken)).thenReturn(true);
        when(msg.get("auth.verify.success")).thenReturn("Email verified");

        // When
        MessageResponse response = authService.verifyEmail(token);

        // Then — the same answer as a first click, and nothing re-done behind it
        assertEquals("Email verified", response.message());
        verify(authMailService, never()).sendWelcomeEmail(any());
        verify(activityLogService, never()).logAccountConfirmed(any(), any());
        verify(userRepository, never()).save(any());
    }

    @Test
    void shouldReportSuccessWhenAnotherRequestSpendsTheLinkBetweenTheTwoReads() {
        when(jwtService.hashToken("sharedToken")).thenReturn("hashedShared");
        when(authTokenRepository.isLinkOfConfirmedAccount("hashedShared")).thenReturn(false, true);
        when(authTokenRepository.findValidToken(eq("hashedShared"), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(Optional.empty());
        when(msg.get("auth.verify.success")).thenReturn("Email verified");

        assertEquals("Email verified", authService.verifyEmail("sharedToken").message());

        verify(authMailService, never()).sendWelcomeEmail(any());
    }

    @Test
    void shouldStillRejectDeadLinkWhenAccountIsNotConfirmed() {
        // Given
        String token = "expiredToken";
        String hashedToken = "hashedExpiredToken";
        testUser.setEmailVerified(false);

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(Optional.empty());
        when(authTokenRepository.isLinkOfConfirmedAccount(hashedToken)).thenReturn(false);
        when(msg.get("auth.verify.invalid")).thenReturn("Invalid verification token");

        // When & Then
        assertThrows(IllegalArgumentException.class, () -> authService.verifyEmail(token));
        assertFalse(testUser.isEmailVerified());
    }

    // ========== RESEND VERIFICATION TESTS ==========

    @Test
    void shouldResendVerificationEmailSuccessfully() {
        // Given
        testUser.setEmailVerified(false);
        ResendVerificationRequest request = new ResendVerificationRequest("test@example.com");

        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(false);
        when(verificationLinkIssuer.issue(testUser)).thenReturn("newToken123");
        when(msg.get("auth.resend.success")).thenReturn("Verification email sent");

        // When
        MessageResponse response = authService.resendVerification(request);

        // Then
        assertEquals("Verification email sent", response.message());
        verify(authMailService).sendVerificationEmail(testUser, "newToken123");
    }

    @Test
    void shouldNotRevealThatTheAddressBelongsToAConfirmedAccount() {
        // Given
        ResendVerificationRequest request = new ResendVerificationRequest("test@example.com");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(msg.get("auth.resend.success")).thenReturn("If the account exists");

        // When
        MessageResponse response = authService.resendVerification(request);

        // Then
        assertEquals("If the account exists", response.message());
        verify(verificationLinkIssuer, never()).issue(any());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    @Test
    void shouldReturnSuccessWhenUserNotFoundForSecurity() {
        // Given
        ResendVerificationRequest request = new ResendVerificationRequest("nonexistent@example.com");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.empty());
        when(msg.get("auth.resend.success")).thenReturn("Verification email sent");

        // When
        MessageResponse response = authService.resendVerification(request);

        // Then
        assertEquals("Verification email sent", response.message());
        verify(verificationLinkIssuer, never()).issue(any());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    @Test
    void shouldReturnGenericSuccessWhenResendCooldownNotExpired() {
        // Given - cooldown must not be revealed via a distinct response, or two requests would
        // enumerate account existence. Skip the resend silently, return the generic success.
        testUser.setEmailVerified(false);
        ResendVerificationRequest request = new ResendVerificationRequest("test@example.com");

        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(true);
        when(msg.get("auth.resend.success")).thenReturn("Verification email sent");

        // When
        MessageResponse response = authService.resendVerification(request);

        // Then - same response as a real send, but no email actually goes out
        assertEquals("Verification email sent", response.message());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
        verify(verificationLinkIssuer, never()).issue(any());
    }

    // ========== RENEWING AN EXPIRED VERIFICATION LINK ==========

    @Test
    void shouldRenewAnExpiredVerificationLinkFromTheDeadTokenItself() {
        // Given: the exact case this endpoint exists for — someone clicked a confirmation link a
        // day too late. The row is found despite being expired; findValidToken would refuse it.
        testUser.setEmailVerified(false);
        String deadToken = "expiredToken123";
        AuthToken expired = new AuthToken(testUser, "hashedExpired", TokenType.EMAIL_VERIFICATION,
            Instant.now().minusSeconds(3600));

        when(jwtService.hashToken(deadToken)).thenReturn("hashedExpired");
        when(authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc("hashedExpired", TokenType.EMAIL_VERIFICATION))
            .thenReturn(Optional.of(expired));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(false);
        when(verificationLinkIssuer.issue(testUser)).thenReturn("freshToken456");
        when(msg.get("auth.resend.token.sent")).thenReturn("New link sent");

        // When
        MessageResponse response = authService.resendVerificationByToken(deadToken);

        // Then
        assertEquals("New link sent", response.message());
        verify(authMailService).sendVerificationEmail(testUser, "freshToken456");
    }

    @Test
    void shouldTellPlainlyWhenTheTokenIsNoLongerKnown() {
        // Given: swept with the account it belonged to. Unlike the address-based resend there is
        // nobody to hide the account from here, so the answer says what happened instead of
        // leaving someone waiting for a mail that will never arrive.
        when(jwtService.hashToken("ancientToken")).thenReturn("hashedAncient");
        when(authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc("hashedAncient", TokenType.EMAIL_VERIFICATION))
            .thenReturn(Optional.empty());
        when(msg.get("auth.resend.token.unknown")).thenReturn("Too old, register again");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.resendVerificationByToken("ancientToken")
        );
        assertEquals("Too old, register again", exception.getMessage());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    @Test
    void shouldNotRenewALinkWhoseAccountIsAlreadyConfirmed() {
        // Given: testUser is verified in setUp
        AuthToken spent = new AuthToken(testUser, "hashedSpent", TokenType.EMAIL_VERIFICATION,
            Instant.now().minusSeconds(3600));

        when(jwtService.hashToken("spentToken")).thenReturn("hashedSpent");
        when(authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc("hashedSpent", TokenType.EMAIL_VERIFICATION))
            .thenReturn(Optional.of(spent));
        when(msg.get("auth.resend.already.verified")).thenReturn("Email already verified");

        // When
        MessageResponse response = authService.resendVerificationByToken("spentToken");

        // Then
        assertEquals("Email already verified", response.message());
        verify(verificationLinkIssuer, never()).issue(any());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    @Test
    void shouldNotMailTwiceWhenTheRenewButtonIsHammered() {
        // Given
        testUser.setEmailVerified(false);
        AuthToken expired = new AuthToken(testUser, "hashedExpired", TokenType.EMAIL_VERIFICATION,
            Instant.now().minusSeconds(3600));

        when(jwtService.hashToken("expiredToken123")).thenReturn("hashedExpired");
        when(authTokenRepository.findFirstByTokenHashAndTokenTypeOrderByCreatedAtDesc("hashedExpired", TokenType.EMAIL_VERIFICATION))
            .thenReturn(Optional.of(expired));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.EMAIL_VERIFICATION), any(Instant.class)))
            .thenReturn(true);
        when(msg.get("auth.resend.token.sent")).thenReturn("New link sent");

        // When
        MessageResponse response = authService.resendVerificationByToken("expiredToken123");

        // Then: same reply as a real send — the cooldown is about mail volume, not about hiding
        // anything from a caller who already holds one of our tokens
        assertEquals("New link sent", response.message());
        verify(verificationLinkIssuer, never()).issue(any());
        verify(authMailService, never()).sendVerificationEmail(any(), any());
    }

    // ========== FORGOT PASSWORD TESTS ==========

    @Test
    void shouldSendPasswordResetEmailSuccessfully() {
        // Given
        ForgotPasswordRequest request = new ForgotPasswordRequest("test@example.com");

        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.PASSWORD_RESET), any(Instant.class)))
            .thenReturn(false);
        when(jwtService.generateSecureToken()).thenReturn("resetToken123");
        when(jwtService.hashToken("resetToken123")).thenReturn("hashedResetToken123");
        when(msg.get("auth.forgot.success")).thenReturn("Reset email sent");

        // When
        MessageResponse response = authService.forgotPassword(request);

        // Then
        assertEquals("Reset email sent", response.message());
        verify(authTokenRepository).save(any(AuthToken.class));
        verify(authMailService).sendPasswordResetEmail(testUser, "resetToken123");
    }

    @Test
    void shouldReturnSuccessWhenUserNotFoundForSecurityInForgotPassword() {
        // Given
        ForgotPasswordRequest request = new ForgotPasswordRequest("nonexistent@example.com");
        when(userRepository.findByEmail(request.email())).thenReturn(Optional.empty());
        when(msg.get("auth.forgot.success")).thenReturn("Reset email sent");

        // When
        MessageResponse response = authService.forgotPassword(request);

        // Then
        assertEquals("Reset email sent", response.message());
        verify(authTokenRepository, never()).save(any(AuthToken.class));
        verify(authMailService, never()).sendPasswordResetEmail(any(), any());
    }

    @Test
    void shouldReturnSuccessWhenOAuthUserRequestsPasswordReset() {
        // Given
        testUser.setPasswordHash(null);
        testUser.setOauthProvider("google");
        ForgotPasswordRequest request = new ForgotPasswordRequest("test@example.com");

        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(msg.get("auth.forgot.success")).thenReturn("Reset email sent");

        // When
        MessageResponse response = authService.forgotPassword(request);

        // Then
        assertEquals("Reset email sent", response.message());
        verify(authTokenRepository, never()).save(any(AuthToken.class));
        verify(authMailService, never()).sendPasswordResetEmail(any(), any());
    }

    @Test
    void shouldReturnGenericSuccessWhenForgotPasswordCooldownNotExpired() {
        // Given - cooldown must not be revealed via a distinct response, or two requests would
        // enumerate account existence. Skip the send silently, return the generic success.
        ForgotPasswordRequest request = new ForgotPasswordRequest("test@example.com");

        when(userRepository.findByEmail(request.email())).thenReturn(Optional.of(testUser));
        when(authTokenRepository.hasRecentUnusedToken(eq(testUser.getId()), eq(TokenType.PASSWORD_RESET), any(Instant.class)))
            .thenReturn(true);
        when(msg.get("auth.forgot.success")).thenReturn("Reset email sent");

        // When
        MessageResponse response = authService.forgotPassword(request);

        // Then - same response as a real send, but no email actually goes out
        assertEquals("Reset email sent", response.message());
        verify(authMailService, never()).sendPasswordResetEmail(any(), any());
        verify(authTokenRepository, never()).save(any(AuthToken.class));
    }

    // ========== RESET PASSWORD TESTS ==========

    @Test
    void shouldResetPasswordSuccessfully() {
        // Given
        String token = "resetToken123";
        String hashedToken = "hashedResetToken123";
        AuthToken authToken = new AuthToken(testUser, hashedToken, TokenType.PASSWORD_RESET, Instant.now().plusSeconds(3600));

        ResetPasswordRequest request = new ResetPasswordRequest(token, "newPassword123");

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.PASSWORD_RESET), any(Instant.class)))
            .thenReturn(Optional.of(authToken));
        when(authTokenRepository.spend(any(), any(Instant.class))).thenReturn(1);
        when(passwordEncoder.encode(request.newPassword())).thenReturn("encodedNewPassword");
        when(msg.get("auth.reset.success")).thenReturn("Password reset successfully");

        // When
        MessageResponse response = authService.resetPassword(request);

        // Then
        assertEquals("Password reset successfully", response.message());
        assertEquals("encodedNewPassword", testUser.getPasswordHash());

        verify(userRepository).save(testUser);
        verify(authTokenRepository).spend(any(), any(Instant.class));
        verify(authTokenRepository).deleteByUserIdAndTokenTypeIn(testUser.getId(),
            Set.of(TokenType.REFRESH_TOKEN, TokenType.PASSWORD_RESET, TokenType.OAUTH_EXCHANGE));
        verify(authMailService).sendPasswordChangedNotification(testUser);
    }

    @Test
    void shouldThrowExceptionWhenResetTokenIsInvalid() {
        // Given
        String token = "invalidResetToken";
        String hashedToken = "hashedInvalidToken";
        ResetPasswordRequest request = new ResetPasswordRequest(token, "newPassword123");

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.PASSWORD_RESET), any(Instant.class)))
            .thenReturn(Optional.empty());
        when(msg.get("auth.reset.invalid")).thenReturn("Invalid reset token");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.resetPassword(request)
        );
        assertEquals("Invalid reset token", exception.getMessage());
    }

    @Test
    void shouldInvalidateAllRefreshTokensAfterPasswordReset() {
        // Given
        String token = "resetToken123";
        String hashedToken = "hashedResetToken123";
        AuthToken authToken = new AuthToken(testUser, hashedToken, TokenType.PASSWORD_RESET, Instant.now().plusSeconds(3600));
        ResetPasswordRequest request = new ResetPasswordRequest(token, "newPassword123");

        when(jwtService.hashToken(token)).thenReturn(hashedToken);
        when(authTokenRepository.findValidToken(eq(hashedToken), eq(TokenType.PASSWORD_RESET), any(Instant.class)))
            .thenReturn(Optional.of(authToken));
        when(authTokenRepository.spend(any(), any(Instant.class))).thenReturn(1);
        when(passwordEncoder.encode(request.newPassword())).thenReturn("encodedNewPassword");
        when(msg.get("auth.reset.success")).thenReturn("Password reset successfully");

        // When
        authService.resetPassword(request);

        // Then
        verify(authTokenRepository).deleteByUserIdAndTokenTypeIn(testUser.getId(),
            Set.of(TokenType.REFRESH_TOKEN, TokenType.PASSWORD_RESET, TokenType.OAUTH_EXCHANGE));
    }

    // ========== REFRESH TOKEN TESTS ==========

    @Test
    void shouldRefreshTokensSuccessfully() {
        // Given
        String oldRefreshToken = "oldRefreshToken";
        String hashedOldToken = "hashedOldToken";
        AuthToken storedToken = new AuthToken(testUser, hashedOldToken, TokenType.REFRESH_TOKEN, Instant.now().plusSeconds(604800));

        RefreshTokenRequest request = new RefreshTokenRequest(oldRefreshToken);

        when(jwtService.validateToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.isRefreshToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.hashToken(oldRefreshToken)).thenReturn(hashedOldToken);
        when(authTokenRepository.findRefreshableToken(eq(hashedOldToken), eq(TokenType.REFRESH_TOKEN), any(Instant.class), any(Instant.class)))
            .thenReturn(Optional.of(storedToken));
        when(jwtService.generateAccessToken(testUser)).thenReturn("newAccessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("newRefreshToken");
        when(jwtService.hashToken("newRefreshToken")).thenReturn("hashedNewRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        AuthTokensResponse response = authService.refreshTokens(request);

        // Then
        assertNotNull(response);
        assertEquals("newAccessToken", response.accessToken());
        assertEquals("newRefreshToken", response.refreshToken());
        assertEquals(900L, response.expiresIn());

        verify(authTokenRepository, times(2)).save(any(AuthToken.class)); // Old token marked as used + new token saved
    }

    @Test
    void shouldAllowConcurrentRefreshWithinGraceWindowWithoutReRotating() {
        // Given a refresh token already used moments ago (a concurrent tab won the rotation race).
        // Within the grace window it must still refresh instead of logging the user out.
        String oldRefreshToken = "oldRefreshToken";
        String hashedOldToken = "hashedOldToken";
        AuthToken storedToken = new AuthToken(testUser, hashedOldToken, TokenType.REFRESH_TOKEN, Instant.now().plusSeconds(604800));
        storedToken.markAsUsed(); // already rotated by a concurrent refresh, still inside the grace window

        RefreshTokenRequest request = new RefreshTokenRequest(oldRefreshToken);

        when(jwtService.validateToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.isRefreshToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.hashToken(oldRefreshToken)).thenReturn(hashedOldToken);
        when(authTokenRepository.findRefreshableToken(eq(hashedOldToken), eq(TokenType.REFRESH_TOKEN), any(Instant.class), any(Instant.class)))
            .thenReturn(Optional.of(storedToken));
        when(jwtService.generateAccessToken(testUser)).thenReturn("newAccessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("newRefreshToken");
        when(jwtService.hashToken("newRefreshToken")).thenReturn("hashedNewRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        AuthTokensResponse response = authService.refreshTokens(request);

        // Then: succeeds with fresh tokens, and the already-used token is NOT re-rotated —
        // only the new refresh token is persisted (a single save, not two).
        assertNotNull(response);
        assertEquals("newAccessToken", response.accessToken());
        assertEquals("newRefreshToken", response.refreshToken());
        verify(authTokenRepository, times(1)).save(any(AuthToken.class));
    }

    @Test
    void shouldThrowExceptionWhenRefreshTokenIsInvalid() {
        // Given
        RefreshTokenRequest request = new RefreshTokenRequest("invalidToken");
        when(jwtService.validateToken("invalidToken")).thenReturn(false);
        when(msg.get("auth.refresh.invalid")).thenReturn("Invalid refresh token");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.refreshTokens(request)
        );
        assertEquals("Invalid refresh token", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenAccessTokenUsedAsRefreshToken() {
        // Given
        RefreshTokenRequest request = new RefreshTokenRequest("accessToken");
        when(jwtService.validateToken("accessToken")).thenReturn(true);
        when(jwtService.isRefreshToken("accessToken")).thenReturn(false);
        when(msg.get("auth.refresh.invalid.type")).thenReturn("Not a refresh token");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.refreshTokens(request)
        );
        assertEquals("Not a refresh token", exception.getMessage());
    }

    @Test
    void shouldThrowExceptionWhenRefreshTokenIsRevoked() {
        // Given
        String refreshToken = "revokedToken";
        String hashedToken = "hashedRevokedToken";

        RefreshTokenRequest request = new RefreshTokenRequest(refreshToken);

        when(jwtService.validateToken(refreshToken)).thenReturn(true);
        when(jwtService.isRefreshToken(refreshToken)).thenReturn(true);
        when(jwtService.hashToken(refreshToken)).thenReturn(hashedToken);
        when(authTokenRepository.findRefreshableToken(eq(hashedToken), eq(TokenType.REFRESH_TOKEN), any(Instant.class), any(Instant.class)))
            .thenReturn(Optional.empty());
        when(msg.get("auth.refresh.revoked")).thenReturn("Token has been revoked");

        // When & Then
        IllegalArgumentException exception = assertThrows(
            IllegalArgumentException.class,
            () -> authService.refreshTokens(request)
        );
        assertEquals("Token has been revoked", exception.getMessage());
    }

    @Test
    void shouldRotateRefreshTokenOnRefresh() {
        // Given
        String oldRefreshToken = "oldRefreshToken";
        String hashedOldToken = "hashedOldToken";
        AuthToken storedToken = new AuthToken(testUser, hashedOldToken, TokenType.REFRESH_TOKEN, Instant.now().plusSeconds(604800));

        RefreshTokenRequest request = new RefreshTokenRequest(oldRefreshToken);

        when(jwtService.validateToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.isRefreshToken(oldRefreshToken)).thenReturn(true);
        when(jwtService.hashToken(oldRefreshToken)).thenReturn(hashedOldToken);
        when(authTokenRepository.findRefreshableToken(eq(hashedOldToken), eq(TokenType.REFRESH_TOKEN), any(Instant.class), any(Instant.class)))
            .thenReturn(Optional.of(storedToken));
        when(jwtService.generateAccessToken(testUser)).thenReturn("newAccessToken");
        when(jwtService.generateRefreshToken(testUser)).thenReturn("newRefreshToken");
        when(jwtService.hashToken("newRefreshToken")).thenReturn("hashedNewRefreshToken");
        when(jwtService.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(jwtService.getRefreshTokenExpirationMs()).thenReturn(604800000L);

        // When
        authService.refreshTokens(request);

        // Then
        ArgumentCaptor<AuthToken> tokenCaptor = ArgumentCaptor.forClass(AuthToken.class);
        verify(authTokenRepository, times(2)).save(tokenCaptor.capture());

        // First save is marking old token as used
        // Second save is the new refresh token
        assertNotEquals("hashedOldToken", tokenCaptor.getAllValues().get(1).getTokenHash());
    }

    // ========== HELPER METHODS ==========

    private void setUserIdViaReflection(User user, UUID id) {
        try {
            var idField = User.class.getDeclaredField("id");
            idField.setAccessible(true);
            idField.set(user, id);

            var createdAtField = User.class.getDeclaredField("createdAt");
            createdAtField.setAccessible(true);
            createdAtField.set(user, Instant.now());

            var updatedAtField = User.class.getDeclaredField("updatedAt");
            updatedAtField.setAccessible(true);
            updatedAtField.set(user, Instant.now());
        } catch (Exception e) {
            throw new RuntimeException("Failed to set user ID", e);
        }
    }

    /** The same answer for every address: refused only where an account exists, it would reveal one. */
    @Test
    void shouldRefuseAccountMailsForAnyAddressOnceTheLimitIsReached() {
        when(userRepository.findByEmail("test@example.com")).thenReturn(Optional.of(testUser));
        when(jwtService.generateSecureToken()).thenReturn("reset");
        authService.forgotPassword(new ForgotPasswordRequest("test@example.com"));

        for (String address : new String[]{"test@example.com", "nobody@example.com"}) {
            assertThrows(LocalizedMessage.Conflict.class,
                () -> authService.forgotPassword(new ForgotPasswordRequest(address)));
            assertThrows(LocalizedMessage.Conflict.class,
                () -> authService.resendVerification(new ResendVerificationRequest(address)));
            assertThrows(LocalizedMessage.Conflict.class, () -> authService.register(new RegisterRequest(
                address, "Zielony-Rower-2026", "Jan", "Kowalski", "+48123456789", null, null)));
        }
        assertThrows(LocalizedMessage.Conflict.class, () -> authService.resendVerificationByToken("old-link"));
        verify(authMailService, times(1)).sendPasswordResetEmail(any(), any());
        verify(userRepository, never()).save(any());
    }
}
