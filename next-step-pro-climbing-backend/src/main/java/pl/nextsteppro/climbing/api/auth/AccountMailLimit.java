package pl.nextsteppro.climbing.api.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;
import pl.nextsteppro.climbing.infrastructure.security.ServiceWindow;

import java.time.Duration;

/**
 * How many confirmation and password-reset mails the whole site sends. Anyone can ask for one without
 * an account, and they leave through the same mailbox as booking confirmations: a script registering
 * addresses would use up its daily allowance, and then nobody gets any mail from us.
 */
@Component
public class AccountMailLimit {

    private static final Logger log = LoggerFactory.getLogger(AccountMailLimit.class);

    private final ServiceWindow hour;
    private final ServiceWindow day;

    public AccountMailLimit(@Value("${app.account-mail.per-hour:30}") int perHour,
                            @Value("${app.account-mail.per-day:150}") int perDay) {
        this.hour = new ServiceWindow(perHour, Duration.ofHours(1));
        this.day = new ServiceWindow(perDay, Duration.ofDays(1));
    }

    /**
     * ⚠️ Ask before looking the address up. Asked only for addresses that have an account, the refusal
     * itself would tell which ones do.
     */
    void requireRoom() {
        if (hour.isFull() || day.isFull()) {
            log.warn("Account mail limit reached: confirmation and reset mails are refused for now");
            throw new LocalizedMessage.Conflict("limit.account.mail");
        }
    }

    void countOne() {
        hour.tryAcquire();
        day.tryAcquire();
    }
}
