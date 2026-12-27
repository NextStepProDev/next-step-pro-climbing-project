package pl.nextsteppro.climbing.infrastructure.security;

import java.time.Duration;
import java.util.function.LongSupplier;

/**
 * A ceiling on something the whole service does in a fixed window, whoever asks. Rotating addresses
 * (a botnet, a cloud range) walks past any per-address limit; this is what it still meets.
 *
 * <p>Its own counter rather than an entry in a size-bounded cache: the flood it exists for is what
 * fills such a cache, and an evicted ceiling would start again from zero.
 */
public final class ServiceWindow {

    private final int max;
    private final long windowMillis;
    private final LongSupplier clock;
    private long start;
    private int count;

    public ServiceWindow(int max, Duration window) {
        this(max, window, System::currentTimeMillis);
    }

    ServiceWindow(int max, Duration window, LongSupplier clock) {
        this.max = max;
        this.windowMillis = window.toMillis();
        this.clock = clock;
        this.start = clock.getAsLong();
    }

    public synchronized boolean isFull() {
        roll();
        return count >= max;
    }

    /** Counts one and answers whether there was still room for it. */
    public synchronized boolean tryAcquire() {
        if (isFull()) return false;
        count++;
        return true;
    }

    private void roll() {
        long now = clock.getAsLong();
        if (now - start >= windowMillis) {
            start = now;
            count = 0;
        }
    }
}
