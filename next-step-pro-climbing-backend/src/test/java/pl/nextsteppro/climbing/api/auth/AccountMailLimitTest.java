package pl.nextsteppro.climbing.api.auth;

import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import static org.junit.jupiter.api.Assertions.*;

class AccountMailLimitTest {

    @Test
    void shouldCloseAfterTheHourlyNumberOfMails() {
        assertClosesAfterTwo(new AccountMailLimit(2, 100));
    }

    @Test
    void shouldCloseAfterTheDailyNumberOfMails() {
        assertClosesAfterTwo(new AccountMailLimit(100, 2));
    }

    private static void assertClosesAfterTwo(AccountMailLimit limit) {
        limit.countOne();
        assertDoesNotThrow(limit::requireRoom);
        limit.countOne();
        var refusal = assertThrows(LocalizedMessage.Conflict.class, limit::requireRoom);
        assertEquals("limit.account.mail", refusal.messageKey());
    }
}
