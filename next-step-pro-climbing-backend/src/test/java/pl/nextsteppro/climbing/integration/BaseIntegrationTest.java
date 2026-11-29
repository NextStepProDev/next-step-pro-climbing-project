package pl.nextsteppro.climbing.integration;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.event.EventRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;
import pl.nextsteppro.climbing.domain.user.UserRepository;

/**
 * Base class for integration tests with Testcontainers PostgreSQL setup.
 *
 * Provides:
 * - PostgreSQL 18 container
 * - All repositories auto-wired
 * - Transactional test isolation
 */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
public abstract class BaseIntegrationTest {

    @MockitoBean
    JavaMailSender javaMailSender;

    // Singleton pattern: one container for the entire JVM, shared across all subclasses.
    // @Testcontainers + @Container would stop the container after each test class finishes,
    // causing connection errors when subsequent test classes try to reuse the Spring context.
    //
    // ⚠️ This version must match the one production runs (hub/docker-compose.prod.yml), and nothing
    // enforces it: no Dependabot ecosystem reads Java source, so this string never moves on its own.
    // It already drifted once — production was bumped to 18 while this said 17, which quietly turns
    // 1300 integration tests into evidence about a database the application does not run on.
    @SuppressWarnings("resource")
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:18-alpine")
            .withDatabaseName("testdb")
            .withUsername("test")
            .withPassword("test");

    static {
        postgres.start();
    }

    /**
     * Runs the file unlinks this test's code asked for. Storage deletes a file only after the
     * transaction COMMITS (a rollback must not take the bytes of a row that survives), and these
     * tests roll back — so a test asserting "the file is gone" calls this first. Only the storage
     * callbacks run; nothing else Spring registered on the transaction is touched.
     */
    protected static void unlinkDeletedFiles() {
        org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations().stream()
            .filter(sync -> sync instanceof pl.nextsteppro.climbing.infrastructure.storage.LocalFileStorageService.DeferredDelete)
            .forEach(org.springframework.transaction.support.TransactionSynchronization::afterCommit);
    }

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        // ddl-auto and flyway.enabled come from application-test.yml. A clean-on-validation-error
        // line used to sit here too: the Flyway in use (12) has no such option, so it was silently
        // ignored while reading as if a failed validation would wipe the test schema.
    }

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected TimeSlotRepository timeSlotRepository;

    @Autowired
    protected EventRepository eventRepository;

    @Autowired
    protected ReservationRepository reservationRepository;

    @Autowired
    protected AuthTokenRepository authTokenRepository;
}
