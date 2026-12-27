package pl.nextsteppro.climbing.infrastructure.security;

import org.jspecify.annotations.Nullable;
import org.springframework.security.crypto.password.PasswordEncoder;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * At most two passwords are hashed at once. One hash is a few hundred milliseconds of pure CPU, by
 * design, and the server has a single core: an unlimited burst of logins from many addresses took all
 * of it, and nobody could open the calendar. The rest wait their turn, then are asked to try again.
 */
public class ThrottledPasswordEncoder implements PasswordEncoder {

    private static final int AT_ONCE = 2;

    private final PasswordEncoder delegate;
    private final Duration maxWait;
    private final Semaphore places = new Semaphore(AT_ONCE, true);

    public ThrottledPasswordEncoder(PasswordEncoder delegate, Duration maxWait) {
        this.delegate = delegate;
        this.maxWait = maxWait;
    }

    @Override
    public @Nullable String encode(@Nullable CharSequence rawPassword) {
        return inTurn(() -> delegate.encode(rawPassword));
    }

    @Override
    public boolean matches(@Nullable CharSequence rawPassword, @Nullable String encodedPassword) {
        return inTurn(() -> delegate.matches(rawPassword, encodedPassword));
    }

    @Override
    public boolean upgradeEncoding(@Nullable String encodedPassword) {
        return delegate.upgradeEncoding(encodedPassword);
    }

    private <T extends @Nullable Object> T inTurn(Supplier<T> hashing) {
        boolean admitted;
        try {
            admitted = places.tryAcquire(maxWait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            admitted = false;
        }
        if (!admitted) {
            throw new LocalizedMessage.Conflict("auth.server.busy");
        }
        try {
            return hashing.get();
        } finally {
            places.release();
        }
    }
}
