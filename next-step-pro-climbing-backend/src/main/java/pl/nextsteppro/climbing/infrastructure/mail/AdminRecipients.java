package pl.nextsteppro.climbing.infrastructure.mail;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.config.AppConfig;

import java.util.List;

/**
 * Who receives the team's notification mail: the admin addresses, or MAIL_FROM when none is set.
 *
 * <p>Five mail services kept their own copy of this and two had already drifted (no warning on
 * the fallback, different error text); one copy also logged the fallback address in full, which
 * the logging rule forbids — addresses go through {@link MailDispatcher#maskAddress}.
 *
 * <p>Static, taking the config the caller already holds, rather than a method on
 * {@link AdminEmailConfig}: tests mock that class and stub {@code getAdminEmails()}, and a new
 * method on the mock would answer an empty list without anybody noticing.
 */
public final class AdminRecipients {

    private static final Logger log = LoggerFactory.getLogger(AdminRecipients.class);

    private AdminRecipients() {}

    /** Never null; empty (with an ERROR logged) when there is nobody to write to. */
    public static List<String> resolve(AdminEmailConfig adminEmailConfig, AppConfig appConfig) {
        var emails = adminEmailConfig.getAdminEmails();
        if (!emails.isEmpty()) {
            return List.copyOf(emails);
        }
        String fallback = appConfig.getMail().getFrom();
        if (fallback != null && !fallback.isBlank()) {
            log.warn("ADMIN_EMAIL is empty, falling back to MAIL_FROM: {}", MailDispatcher.maskAddress(fallback.trim()));
            return List.of(fallback.trim());
        }
        log.error("Cannot send admin notification: no admin email configured (ADMIN_EMAIL and MAIL_FROM are both empty)");
        return List.of();
    }
}
