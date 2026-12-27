package pl.nextsteppro.climbing.infrastructure.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

/**
 * How much of one thing an account may do in a window. The per-minute {@code RateLimitFilter} counts
 * requests from an address; this counts what they left behind (a mail to the team, a file on disk),
 * which at twenty a minute still adds up to thousands a day.
 *
 * <p>Only what succeeded counts: a full slot or a refused file gives the attempt back.
 *
 * <p>In memory, like the filter: a restart resets it, which costs nothing worth a table.
 */
public final class AccountLimit {

    private final int max;
    private final String refusalKey;
    private final Cache<UUID, AtomicInteger> used;

    /** @param refusalKey message shown past the limit; gets {@code max} as its argument */
    AccountLimit(int max, Duration window, String refusalKey) {
        this.max = max;
        this.refusalKey = refusalKey;
        this.used = Caffeine.newBuilder().expireAfterWrite(window).maximumSize(10_000).build();
    }

    public <T> T within(UUID accountId, Supplier<T> action) {
        return within(accountId, 1, action);
    }

    /** ⚠️ Call it around the transaction, not inside: a rollback at commit has to give the amount back too. */
    public <T> T within(UUID accountId, int amount, Supplier<T> action) {
        AtomicInteger counter = used.get(accountId, id -> new AtomicInteger());
        // Taken before the action, so requests arriving together cannot all see the last free place.
        if (counter.addAndGet(amount) > max) {
            counter.addAndGet(-amount);
            throw new LocalizedMessage.Conflict(refusalKey, max);
        }
        try {
            return action.get();
        } catch (RuntimeException | Error e) {
            counter.addAndGet(-amount);
            throw e;
        }
    }
}
