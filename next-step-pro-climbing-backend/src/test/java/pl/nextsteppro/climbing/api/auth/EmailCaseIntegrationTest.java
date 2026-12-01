package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.auth.AuthDtos.LoginRequest;
import pl.nextsteppro.climbing.api.auth.AuthDtos.RegisterRequest;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * One account per mailbox, whatever case the address was typed in (see {@code Emails}). Kept as typed,
 * {@code Jan@Example.pl} and {@code jan@example.pl} were two accounts, and a login in the other case
 * was refused.
 *
 * <p>NOT inside the base class's per-test transaction, like {@code SessionRevocationIntegrationTest}:
 * the login bookkeeping writes in {@code REQUIRES_NEW} and cannot see an uncommitted user.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class EmailCaseIntegrationTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Korona-Gor-2026!";

    @Autowired private AuthService authService;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        authTokenRepository.deleteAll();
        userRepository.deleteAll();
        User user = new User("  Jan.Kowal@Example.PL ", "Jan", "Kowal", "+48123456789", "jan");
        user.setRole(UserRole.USER);
        user.setEmailVerified(true);
        user.setPasswordHash(passwordEncoder.encode(PASSWORD));
        userRepository.saveAndFlush(user);
    }

    @AfterEach
    void tearDown() {
        authTokenRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void shouldStoreTheAddressInOneCase() {
        assertEquals("jan.kowal@example.pl",
            jdbc.queryForObject("SELECT email FROM users", String.class));
    }

    @Test
    void shouldLetThePersonInWhicheverCaseTheyType() {
        assertNotNull(authService.login(new LoginRequest("JAN.KOWAL@example.pl", PASSWORD)).accessToken());
    }

    @Test
    void shouldRefuseASecondAccountForTheSameMailbox() {
        IllegalArgumentException refusal = assertThrows(IllegalArgumentException.class, () ->
            authService.register(new RegisterRequest(
                "Jan.Kowal@Example.pl", PASSWORD, "Jan", "Kowal", "+48123456780", null, "pl")));

        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM users", Integer.class));
        assertNotNull(refusal.getMessage());
    }

    @Test
    void shouldHaveTheDatabaseHoldTheRuleForAPathThatSkipsIt() {
        // A row written around Emails.normalize: the lower(email) index (V112) still refuses it.
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
            INSERT INTO users (id, email, first_name, last_name, phone, nickname, role, created_at, updated_at)
            VALUES (gen_random_uuid(), 'JAN.KOWAL@EXAMPLE.PL', 'J', 'K', '+48000000000', 'jan2', 'USER', now(), now())
            """));
    }
}
