package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.scheduler.TokenCleanupScheduler;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A confirmation link opened twice: first by a mail scanner that runs the page, then by its owner.
 *
 * <p>Outside the base class's transaction on purpose — the two clicks are two requests, so the
 * second must read what the first one committed, not a shared persistence context.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class VerifyEmailIntegrationTest extends BaseIntegrationTest {

    private static final String LINK_TOKEN = "confirmation-link-token";

    @Autowired private AuthService authService;
    @Autowired private JwtService jwtService;
    @Autowired private TokenCleanupScheduler tokenCleanup;
    @Autowired private JdbcTemplate jdbc;

    private User user;

    @BeforeEach
    void setUp() {
        authTokenRepository.deleteAll();
        reservationRepository.deleteAll();
        timeSlotRepository.deleteAll();
        userRepository.deleteAll();
        User u = new User("scanned@example.com", "Ola", "Skała", "+48123456789", "ola");
        u.setRole(UserRole.USER);
        user = userRepository.saveAndFlush(u);
    }

    @AfterEach
    void tearDown() {
        authTokenRepository.deleteAll();
        userRepository.deleteAll();
    }

    private void issueLink(Instant expiresAt) {
        issueLink(LINK_TOKEN, expiresAt);
    }

    private void issueLink(String token, Instant expiresAt) {
        authTokenRepository.saveAndFlush(
            new AuthToken(user, jwtService.hashToken(token), TokenType.EMAIL_VERIFICATION, expiresAt));
    }

    private Integer confirmationsLogged() {
        return jdbc.queryForObject(
            "SELECT count(*) FROM activity_logs WHERE action_type = 'USER_ACCOUNT_CONFIRMED' AND user_id = ?",
            Integer.class, user.getId());
    }

    @Test
    void shouldTellTheOwnerTheAccountIsConfirmedWhenAScannerOpenedTheLinkFirst() {
        issueLink(Instant.now().plusSeconds(3600));

        String scanner = authService.verifyEmail(LINK_TOKEN).message();
        // The owner may click hours later: past the link's expiry and past the hourly token sweep.
        jdbc.update("UPDATE auth_tokens SET expires_at = now() - interval '1 hour'");
        tokenCleanup.cleanupExpiredTokens();
        String owner = authService.verifyEmail(LINK_TOKEN).message();

        assertEquals(scanner, owner);
        assertTrue(userRepository.findById(user.getId()).orElseThrow().isEmailVerified());
        assertEquals(1, confirmationsLogged(), "The second click confirms nothing, so it must log nothing");
    }

    @Test
    void shouldConfirmOnlyOnceWhenBothTheOriginalAndTheResentLinkAreOpened() {
        issueLink(Instant.now().plusSeconds(3600));
        issueLink("resent-link-token", Instant.now().plusSeconds(3600));

        authService.verifyEmail("resent-link-token");
        Instant confirmedAt = userRepository.findById(user.getId()).orElseThrow().getEmailVerifiedAt();
        authService.verifyEmail(LINK_TOKEN);

        assertEquals(1, confirmationsLogged(), "The older link was still live, but had nothing left to confirm");
        assertEquals(confirmedAt, userRepository.findById(user.getId()).orElseThrow().getEmailVerifiedAt(),
            "Restamping would light the new-account badge a second time");
    }

    @Test
    void shouldNotConfirmAnAccountThroughAnExpiredLink() {
        issueLink(Instant.now().minusSeconds(60));

        assertThrows(IllegalArgumentException.class, () -> authService.verifyEmail(LINK_TOKEN));

        assertFalse(userRepository.findById(user.getId()).orElseThrow().isEmailVerified());
    }
}
