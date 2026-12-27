package pl.nextsteppro.climbing.api.contact;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import pl.nextsteppro.climbing.config.ClientNetwork;
import pl.nextsteppro.climbing.infrastructure.security.ServiceWindow;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Hourly caps on sending, on top of the per-minute {@code RateLimitFilter} bucket.
 *
 * <p>The filter's window is one minute, so on its own it allows a few hundred messages an hour
 * from one address - each of them a mail in the team's inbox. A person writes to a coach a few
 * times a day at most; a script writes until somebody stops it. Guests are keyed on their network
 * ({@link ClientNetwork}), accounts on their id (an office NAT must not throttle a signed-in client
 * because a guest at the next desk wrote too).
 *
 * <p><b>And there is a ceiling on guest messages across all addresses</b>, because rotating them
 * defeats any per-address cap. Past it a message is refused, not quietly kept: every stored one is a
 * row and a conversation in the panel, and the refusal tells a real person to call instead.
 *
 * <p>In memory, like the filter: a restart resets it, which costs nothing worth a table.
 */
@Component
public class ContactSendThrottle {

    private static final Logger log = LoggerFactory.getLogger(ContactSendThrottle.class);

    static final int GUEST_PER_HOUR = 5;
    static final int ACCOUNT_PER_HOUR = 30;

    private final ServiceWindow allGuests;

    private final Cache<String, AtomicInteger> counts = Caffeine.newBuilder()
        .expireAfterWrite(Duration.ofHours(1))
        .maximumSize(10_000)
        .build();

    public ContactSendThrottle(@Value("${app.contact.guest-messages-per-hour:40}") int guestMessagesPerHour) {
        this.allGuests = new ServiceWindow(guestMessagesPerHour, Duration.ofHours(1));
    }

    /** Counts one send and answers whether it is still within both caps. */
    public boolean tryGuest(String clientIp) {
        // The address first, so one that is already over its own cap cannot use up everybody's.
        if (!tryAcquire("ip:" + ClientNetwork.key(clientIp), GUEST_PER_HOUR)) return false;
        if (allGuests.tryAcquire()) return true;
        log.warn("Contact form: guest messages from all addresses reached the hourly ceiling; refusing more");
        return false;
    }

    public boolean tryAccount(String userId) {
        return tryAcquire("user:" + userId, ACCOUNT_PER_HOUR);
    }

    private boolean tryAcquire(String key, int limit) {
        AtomicInteger counter = counts.get(key, k -> new AtomicInteger(0));
        return counter.incrementAndGet() <= limit;
    }
}
