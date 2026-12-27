package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import pl.nextsteppro.climbing.api.auth.AuthDtos.ResetPasswordRequest;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;

/**
 * One-time tokens presented by several requests at the same moment. "Is it unused? Then mark it
 * used" are two steps, and every request that reads between them believes it was first.
 *
 * <p>Outside the base class's transaction: the requests run on their own threads and must see the
 * committed row.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class OneTimeTokenRaceIntegrationTest extends BaseIntegrationTest {

    private static final int REQUESTS = 4;
    private static final String TOKEN = "one-time-token";

    @Autowired private AuthService authService;
    @Autowired private JwtService jwtService;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactionManager;

    private User user;

    @BeforeEach
    void setUp() {
        clean();
        User u = new User("race@example.com", "Ola", "Skała", "+48123456789", "ola");
        u.setRole(UserRole.USER);
        u.setPasswordHash(passwordEncoder.encode("Stare-Haslo-2026!"));
        user = userRepository.saveAndFlush(u);
    }

    @AfterEach
    void clean() {
        authTokenRepository.deleteAll();
        reservationRepository.deleteAll();
        timeSlotRepository.deleteAll();
        userRepository.deleteAll();
    }

    private void issue(TokenType type) {
        authTokenRepository.saveAndFlush(
            new AuthToken(user, jwtService.hashToken(TOKEN), type, Instant.now().plusSeconds(3600)));
    }

    /** Runs the calls at once; returns what each refused request threw. */
    private static List<Throwable> refusals(List<Callable<Object>> calls) throws Exception {
        CyclicBarrier start = new CyclicBarrier(calls.size());
        List<Throwable> refused = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(calls.size())) {
            List<Future<Object>> running = calls.stream().map(call -> pool.submit(() -> {
                start.await();
                return call.call();
            })).toList();
            for (Future<Object> one : running) {
                try {
                    one.get();
                } catch (ExecutionException e) {
                    refused.add(e.getCause());
                }
            }
        }
        return refused;
    }

    @Test
    void shouldAcceptAResetLinkOnceWhenItIsUsedByParallelRequests() throws Exception {
        issue(TokenType.PASSWORD_RESET);
        List<Callable<Object>> calls = new ArrayList<>();
        for (int i = 0; i < REQUESTS; i++) {
            String password = "Nowe-Haslo-Wspin-" + i + "!";
            calls.add(() -> authService.resetPassword(new ResetPasswordRequest(TOKEN, password)));
        }

        List<Throwable> refused = refusals(calls);

        assertEquals(REQUESTS - 1, refused.size(), "Exactly one request may set the password");
        refused.forEach(e -> assertInstanceOf(IllegalArgumentException.class, e));
    }

    @Test
    void shouldConfirmAnAccountOnceWhenItsLinkIsOpenedInParallel() throws Exception {
        issue(TokenType.EMAIL_VERIFICATION);
        List<Callable<Object>> calls = new ArrayList<>();
        for (int i = 0; i < REQUESTS; i++) calls.add(() -> authService.verifyEmail(TOKEN));

        List<Throwable> refused = refusals(calls);

        assertEquals(List.of(), refused, "The account is confirmed, so every one of them is told so");
        assertEquals(1, jdbc.queryForObject(
            "SELECT count(*) FROM activity_logs WHERE action_type = 'USER_ACCOUNT_CONFIRMED' AND user_id = ?",
            Integer.class, user.getId()));
    }

    @Test
    void shouldTellALateClickTheAccountIsConfirmedWhenTheOtherOneCommitsHalfWayThrough() {
        issue(TokenType.EMAIL_VERIFICATION);

        // The parallel test above meets this order only now and then: the late request has already read
        // the account as unconfirmed when the other one commits, and then finds the link spent.
        assertDoesNotThrow(() -> new TransactionTemplate(transactionManager).execute(status -> {
            userRepository.findById(user.getId()).orElseThrow();
            CompletableFuture.runAsync(() -> authService.verifyEmail(TOKEN)).join();
            return authService.verifyEmail(TOKEN);
        }));
    }
}
