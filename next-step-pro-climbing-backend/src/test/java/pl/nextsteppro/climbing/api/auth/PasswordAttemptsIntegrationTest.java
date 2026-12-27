package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import pl.nextsteppro.climbing.api.auth.AuthDtos.LoginRequest;
import pl.nextsteppro.climbing.api.auth.AuthDtos.ResetPasswordRequest;
import pl.nextsteppro.climbing.api.user.UserService;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The five-attempt limit on a password, and what gives a person their account back.
 *
 * <p>Outside the base class's transaction: attempts are counted in a transaction of their own and
 * the parallel ones run on their own threads, so the user has to be committed.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PasswordAttemptsIntegrationTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Korona-Gor-2026!";
    private static final String NEW_PASSWORD = "Nowe-Haslo-Wspin-2026!";
    private static final int PARALLEL = 20;

    @Autowired private AuthService authService;
    @Autowired private UserService userService;
    @Autowired private JwtService jwtService;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private PlatformTransactionManager transactionManager;

    private User user;

    @BeforeEach
    void setUp() {
        clean();
        User u = new User("climber@example.com", "Ola", "Skała", "+48123456789", "ola");
        u.setRole(UserRole.USER);
        u.setEmailVerified(true);
        u.setPasswordHash(passwordEncoder.encode(PASSWORD));
        user = userRepository.saveAndFlush(u);
    }

    @AfterEach
    void clean() {
        authTokenRepository.deleteAll();
        reservationRepository.deleteAll();
        timeSlotRepository.deleteAll();
        userRepository.deleteAll();
    }

    private User stored() {
        return userRepository.findById(user.getId()).orElseThrow();
    }

    private void login(String password) {
        authService.login(new LoginRequest("climber@example.com", password));
    }

    private void failTimes(int times) {
        for (int i = 0; i < times; i++) assertThrows(RuntimeException.class, () -> login("zgadywane"));
    }

    private void issue(String token, TokenType type) {
        authTokenRepository.saveAndFlush(
            new AuthToken(user, jwtService.hashToken(token), type, Instant.now().plusSeconds(3600)));
    }

    /** Runs the call at once from many threads and returns the refusals' messages. */
    private static List<String> refusalsInParallel(Runnable call) throws Exception {
        CyclicBarrier start = new CyclicBarrier(PARALLEL);
        List<String> refusals = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(PARALLEL)) {
            List<Future<?>> running = new ArrayList<>();
            for (int i = 0; i < PARALLEL; i++) {
                running.add(pool.submit(() -> {
                    LocaleContextHolder.setLocale(Locale.forLanguageTag("pl"));
                    start.await();
                    call.run();
                    return null;
                }));
            }
            for (Future<?> one : running) {
                try {
                    one.get();
                } catch (ExecutionException e) {
                    refusals.add(e.getCause().getClass().getSimpleName() + ": " + e.getCause().getMessage());
                }
            }
        }
        return refusals;
    }

    /**
     * "Wrong password" is said only about a password that was compared. Four of those plus the fifth,
     * which announces the lock, are the five guesses a person gets — however they arrive.
     */
    private static void assertAtMostFourWereToldTheyGuessedWrong(List<String> refusals, String wrongMessage) {
        assertEquals(PARALLEL, refusals.size(), "None of them held the right password");
        // Anything else (a database connection nobody gave back in time) would hide in the count below.
        refusals.forEach(m -> assertTrue(m.contains(wrongMessage) || m.contains("auth.login.locked"), m));
        long compared = refusals.stream().filter(m -> m.contains(wrongMessage)).count();
        assertTrue(compared > 0 && compared <= 4, () -> compared + " of " + PARALLEL + " parallel guesses were compared: " + refusals);
    }

    @Test
    void shouldCompareAtMostFivePasswordsWhenTheGuessesArriveTogether() throws Exception {
        List<String> refusals = refusalsInParallel(() -> login("zgadywane"));

        assertAtMostFourWereToldTheyGuessedWrong(refusals, "Nieprawidłowy email lub hasło");
        assertTrue(stored().isAccountLocked());
    }

    @Test
    void shouldCompareAtMostFiveCurrentPasswordsWhenTheGuessesArriveTogether() throws Exception {
        List<String> refusals = refusalsInParallel(
            () -> userService.changePassword(user.getId(), "zgadywane", NEW_PASSWORD));

        assertAtMostFourWereToldTheyGuessedWrong(refusals, "Nieprawidłowe aktualne hasło");
        assertTrue(stored().isAccountLocked());
    }

    @Test
    void shouldNotUndoACountedAttemptByAnUnrelatedSaveReadBeforeIt() {
        User readEarlier = new TransactionTemplate(transactionManager).execute(status -> {
            User mine = userRepository.findById(user.getId()).orElseThrow();
            // Another request guesses wrong while this one is still working on the same account.
            CompletableFuture.runAsync(() -> failTimes(1)).join();
            mine.setPreferredLanguage("es");
            return mine;
        });

        assertEquals("es", readEarlier.getPreferredLanguage());
        assertEquals("es", stored().getPreferredLanguage());
        assertEquals(1, stored().getFailedLoginAttempts());
    }

    @Test
    void shouldLetTheRightPasswordInAsTheFifthAttempt() {
        failTimes(4);

        assertDoesNotThrow(() -> login(PASSWORD));

        assertEquals(0, stored().getFailedLoginAttempts());
        assertFalse(stored().isAccountLocked());
    }

    @Test
    void shouldNotLockAnUnconfirmedAccountThatKeepsUsingTheRightPassword() {
        User unconfirmed = stored();
        unconfirmed.setEmailVerified(false);
        userRepository.saveAndFlush(unconfirmed);

        for (int i = 0; i < 6; i++) assertThrows(EmailNotVerifiedException.class, () -> login(PASSWORD));

        assertEquals(0, stored().getFailedLoginAttempts());
    }

    @Test
    void shouldUnlockTheAccountWhenThePasswordIsResetFromTheMailedLink() {
        failTimes(5);
        assertTrue(stored().isAccountLocked());
        issue("reset-link", TokenType.PASSWORD_RESET);

        authService.resetPassword(new ResetPasswordRequest("reset-link", NEW_PASSWORD));

        assertDoesNotThrow(() -> login(NEW_PASSWORD), "Whoever proved they own the mailbox gets in");
    }

    @Test
    void shouldKillEveryOtherResetLinkWhenOneOfThemIsUsed() {
        issue("first-link", TokenType.PASSWORD_RESET);
        issue("second-link", TokenType.PASSWORD_RESET);

        authService.resetPassword(new ResetPasswordRequest("second-link", NEW_PASSWORD));

        assertThrows(IllegalArgumentException.class,
            () -> authService.resetPassword(new ResetPasswordRequest("first-link", "Jeszcze-Inne-2026!")));
        assertDoesNotThrow(() -> login(NEW_PASSWORD));
    }

    @Test
    void shouldKillAPendingResetLinkWhenThePasswordIsChangedInSettings() {
        issue("old-link", TokenType.PASSWORD_RESET);
        issue("confirmation", TokenType.EMAIL_VERIFICATION);

        userService.changePassword(user.getId(), PASSWORD, NEW_PASSWORD);

        assertThrows(IllegalArgumentException.class,
            () -> authService.resetPassword(new ResetPasswordRequest("old-link", "Jeszcze-Inne-2026!")));
        // A confirmation link opened late has to keep answering "confirmed", so its row stays.
        assertDoesNotThrow(() -> authService.verifyEmail("confirmation"));
    }
}
