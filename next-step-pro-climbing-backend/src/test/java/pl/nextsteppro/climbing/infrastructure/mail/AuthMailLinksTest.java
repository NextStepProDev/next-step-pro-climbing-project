package pl.nextsteppro.climbing.infrastructure.mail;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.config.AppConfig;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The one-time token in a mailed link follows '#', so no server on the way ever logs it. */
class AuthMailLinksTest {

    private static final String TOKEN = "one-time_token-123";

    private final MailDispatcher dispatcher = mock(MailDispatcher.class);
    private final AppConfig appConfig = new AppConfig();
    private final User user = new User("ola@example.com", "Ola", "Skała", "", "ola");
    private final AuthMailService service;

    AuthMailLinksTest() {
        MessageService msg = mock(MessageService.class);
        when(msg.getForLang(anyString(), anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        when(msg.getForLang(anyString(), anyString(), any(Object[].class))).thenAnswer(invocation -> invocation.getArgument(0));
        service = new AuthMailService(dispatcher, appConfig, mock(AdminEmailConfig.class), msg);
    }

    private void assertLink(String page) {
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(anyString(), anyString(), html.capture());
        String link = appConfig.getBaseUrl() + page + "#token=" + TOKEN;
        assertTrue(html.getValue().contains("href=\"" + link + "\""), html.getValue());
        assertFalse(html.getValue().contains("?token="));
        // The text/plain part is derived from the HTML, and there the address is all there is to click.
        assertTrue(MailPlainText.fromHtml(html.getValue()).contains("(" + link + ")"));
    }

    @Test
    void shouldPutTheConfirmationTokenInTheFragment() {
        service.sendVerificationEmail(user, TOKEN);
        assertLink("/verify-email");
    }

    @Test
    void shouldPutTheReminderTokenInTheFragment() {
        service.sendVerificationReminder(user, TOKEN);
        assertLink("/verify-email");
    }

    @Test
    void shouldPutThePasswordResetTokenInTheFragment() {
        service.sendPasswordResetEmail(user, TOKEN);
        assertLink("/reset-password");
    }
}
