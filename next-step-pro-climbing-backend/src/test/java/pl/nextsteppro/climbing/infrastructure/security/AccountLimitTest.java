package pl.nextsteppro.climbing.infrastructure.security;

import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class AccountLimitTest {

    private final AccountLimit limit = new AccountLimit(3, Duration.ofHours(1), "limit.booking.changes");
    private final UUID account = UUID.randomUUID();

    @Test
    void shouldRefusePastTheLimitWithoutRunningTheAction() {
        for (int i = 0; i < 3; i++) limit.within(account, () -> "ok");

        var refusal = assertThrows(LocalizedMessage.Conflict.class,
            () -> limit.within(account, () -> fail("must not run")));

        assertEquals("limit.booking.changes", refusal.messageKey());
        assertArrayEquals(new Object[]{3}, refusal.messageArgs());
        assertEquals("ok", limit.within(UUID.randomUUID(), () -> "ok"), "another account is not affected");
    }

    @Test
    void shouldNotCountWhatWasRefused() {
        for (int i = 0; i < 10; i++) {
            assertThrows(IllegalStateException.class, () -> limit.within(account, () -> {
                throw new IllegalStateException("slot is full");
            }));
        }

        assertEquals("ok", limit.within(account, () -> "ok"));
    }

    @Test
    void shouldCountAnAmountAsAWhole() {
        limit.within(account, 2, () -> "two files");

        assertThrows(LocalizedMessage.Conflict.class, () -> limit.within(account, 2, () -> "two more"));
        assertEquals("one", limit.within(account, 1, () -> "one"), "the refused two took nothing");
        assertEquals("text", limit.within(account, 0, () -> "text"), "a message without files always goes");
    }

    @Test
    void shouldHoldWhenRequestsArriveTogether() throws Exception {
        AtomicInteger ran = new AtomicInteger();
        CountDownLatch start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(20)) {
            for (int i = 0; i < 20; i++) {
                pool.submit(() -> {
                    start.await();
                    return limit.within(account, ran::incrementAndGet);
                });
            }
            start.countDown();
        }
        assertEquals(3, ran.get());
    }

    @Test
    void shouldOpenTheServiceWindowAgainWhenItsTimeIsUp() {
        AtomicLong now = new AtomicLong();
        ServiceWindow window = new ServiceWindow(2, Duration.ofHours(1), now::get);
        assertTrue(window.tryAcquire());
        assertTrue(window.tryAcquire());
        assertFalse(window.tryAcquire());
        assertTrue(window.isFull());

        now.set(Duration.ofHours(1).toMillis());

        assertFalse(window.isFull());
        assertTrue(window.tryAcquire());
    }
}
