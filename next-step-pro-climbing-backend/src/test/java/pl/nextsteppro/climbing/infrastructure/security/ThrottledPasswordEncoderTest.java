package pl.nextsteppro.climbing.infrastructure.security;

import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class ThrottledPasswordEncoderTest {

    /** Stands in for BCrypt: slow, and it remembers how many calls overlapped. */
    private static class Slow implements PasswordEncoder {
        final AtomicInteger running = new AtomicInteger();
        final AtomicInteger peak = new AtomicInteger();

        private <T> T slowly(T result) {
            peak.accumulateAndGet(running.incrementAndGet(), Math::max);
            try {
                Thread.sleep(30);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                running.decrementAndGet();
            }
            return result;
        }

        @Override public String encode(CharSequence raw) { return slowly("hash"); }
        @Override public boolean matches(CharSequence raw, String encoded) { return slowly(true); }
    }

    @Test
    void shouldNeverRunMoreThanTwoHashesAtOnce() throws Exception {
        Slow slow = new Slow();
        PasswordEncoder encoder = new ThrottledPasswordEncoder(slow, Duration.ofSeconds(10));

        try (ExecutorService pool = Executors.newFixedThreadPool(12)) {
            List<Future<?>> calls = new ArrayList<>();
            for (int i = 0; i < 12; i++) {
                boolean encode = i % 2 == 0;
                calls.add(pool.submit(() -> encode ? encoder.encode("x") : encoder.matches("x", "hash")));
            }
            for (Future<?> call : calls) call.get();
        }

        assertEquals(2, slow.peak.get());
    }

    @Test
    void shouldGiveThePlaceBackWhenHashingFails() {
        PasswordEncoder failing = new PasswordEncoder() {
            @Override public String encode(CharSequence raw) { throw new IllegalArgumentException("boom"); }
            @Override public boolean matches(CharSequence raw, String encoded) { return true; }
        };
        PasswordEncoder encoder = new ThrottledPasswordEncoder(failing, Duration.ofMillis(50));

        for (int i = 0; i < 5; i++) assertThrows(IllegalArgumentException.class, () -> encoder.encode("x"));

        assertTrue(encoder.matches("x", "hash"), "A leaked place would refuse every password from now on");
    }

    @Test
    void shouldRefuseInsteadOfQueueingForeverWhenTheServerIsBusy() throws Exception {
        CountDownLatch hold = new CountDownLatch(1);
        CountDownLatch bothInside = new CountDownLatch(2);
        PasswordEncoder stuck = new PasswordEncoder() {
            @Override public String encode(CharSequence raw) { return "hash"; }
            @Override public boolean matches(CharSequence raw, String encoded) {
                bothInside.countDown();
                try {
                    return hold.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    return false;
                }
            }
        };
        PasswordEncoder encoder = new ThrottledPasswordEncoder(stuck, Duration.ofMillis(50));

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            pool.submit(() -> encoder.matches("x", "hash"));
            pool.submit(() -> encoder.matches("x", "hash"));
            assertTrue(bothInside.await(5, TimeUnit.SECONDS));

            var refusal = assertThrows(LocalizedMessage.Conflict.class, () -> encoder.encode("x"));
            assertEquals("auth.server.busy", refusal.messageKey());
            hold.countDown();
        }
    }
}
