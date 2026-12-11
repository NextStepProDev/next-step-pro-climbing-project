package pl.nextsteppro.climbing.infrastructure.mail;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.config.AppConfig;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ContactMailServiceTest {

    private final MailDispatcher dispatcher = mock(MailDispatcher.class);
    private final MessageService msg = mock(MessageService.class);
    private final AppConfig appConfig = new AppConfig();
    private final ContactMailService service;

    ContactMailServiceTest() {
        // The text itself is the message bundle's business; here a key stands for its text, with
        // the arguments appended so that what reaches the template can be checked.
        when(msg.getForLang(anyString(), anyString(), any(Object[].class))).thenAnswer(invocation -> {
            Object[] all = invocation.getArguments();
            StringBuilder text = new StringBuilder((String) all[0]);
            for (int i = 2; i < all.length; i++) text.append(' ').append(all[i]);
            return text.toString();
        });
        when(msg.getForLang(anyString(), anyString())).thenAnswer(invocation -> invocation.getArgument(0));
        service = new ContactMailService(dispatcher, appConfig, mock(AdminEmailConfig.class), msg);
    }

    @Test
    void shouldRemindWithALinkToTheChatAndNoContent() {
        service.sendUnseenReminder("ala@example.com", "Ala", "pl");

        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(eq("ala@example.com"), eq("email.contact.unseen.subject"), html.capture());
        String body = html.getValue();
        assertTrue(body.contains("href=\"" + appConfig.getSiteUrl() + "/my-reservations?tab=messages\""), "the way into the chat");
        assertTrue(body.contains("email.contact.unseen.hint"), "where to turn these mails off");
        assertEquals(-1, body.indexOf("email.contact.reply"), "no part of the reply mail, which carries the message");
    }

    @Test
    void shouldNoticeAnAnswerWithALinkToTheChatAndNoContent() {
        service.sendReplyNotice("ala@example.com", "<b>Ala</b>", "en");

        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(eq("ala@example.com"), eq("email.contact.notice.subject"), html.capture());
        String body = html.getValue();
        assertTrue(body.contains("href=\"" + appConfig.getSiteUrl() + "/my-reservations?tab=messages\""), "the way into the chat");
        assertTrue(body.contains("email.contact.notice.hint"), "where this mail is turned off");
        assertTrue(body.contains("&lt;b&gt;Ala&lt;/b&gt;"), "the name is data, never markup");
        assertEquals(-1, body.indexOf("email.contact.reply"), "no part of the reply mail, which carries the message");
    }

    // The team's notice of a chat message names who wrote and links to the conversation, but the
    // message itself stays in the app - and no Reply-To, since an inbox answer never reaches the chat.
    @Test
    void shouldTellTheTeamWhoWroteInTheChatWithoutTheMessage() {
        AdminEmailConfig admins = mock(AdminEmailConfig.class);
        when(admins.getAdminEmails()).thenReturn(java.util.Set.of("trener@example.com"));
        var withAdmins = new ContactMailService(dispatcher, appConfig, admins, msg);
        java.util.UUID conversationId = java.util.UUID.randomUUID();

        withAdmins.sendAccountInboundNotice(conversationId, "<b>Jan</b> Kowalski");

        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(eq("trener@example.com"), eq("email.contact.chat.subject <b>Jan</b> Kowalski"),
            html.capture());
        String body = html.getValue();
        assertTrue(body.contains("href=\"" + appConfig.getSiteUrl() + "/admin/messages?conversation=" + conversationId + "\""),
            "the way into the conversation");
        assertTrue(body.contains("&lt;b&gt;Jan&lt;/b&gt; Kowalski"), "the name is data, never markup");
        assertFalse(body.contains("<b>Jan</b>"));
        assertTrue(body.contains("email.contact.chat.hint"), "says that further messages stay silent");
        verify(dispatcher, org.mockito.Mockito.never()).sendHtmlWithReplyTo(anyString(), anyString(), anyString(), anyString());
    }

    // The reply is written in the panel's rich-text editor: a guest must get the formatting, not
    // raw **markers** - and what the editor cannot produce (<script>) stays text.
    @Test
    void shouldFormatAGuestReplyAndKeepMarkupOut() {
        service.sendReply("gosc@example.com", "Ola", "**Ważne:** zabierz\n• kask\n• uprząż\n<script>x</script>", "pl");

        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(eq("gosc@example.com"), anyString(), html.capture());
        String body = html.getValue();
        assertTrue(body.contains("<strong>Ważne:</strong>"), body);
        assertTrue(body.contains("<li>kask</li>") && body.contains("<li>uprząż</li>"), body);
        assertFalse(body.contains("**"), "no raw markers");
        assertFalse(body.contains("<script>"));
        assertTrue(body.contains("&lt;script&gt;"));
    }

    // A name from Google arrives unvalidated; in a mail it is data, never markup.
    @Test
    void shouldEscapeTheNameInTheGreeting() {
        service.sendUnseenReminder("x@example.com", "<b>Ala</b>", "pl");

        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(dispatcher).sendHtml(anyString(), anyString(), html.capture());
        assertFalse(html.getValue().contains("<b>Ala</b>"));
        assertTrue(html.getValue().contains("&lt;b&gt;Ala&lt;/b&gt;"));
    }
}
