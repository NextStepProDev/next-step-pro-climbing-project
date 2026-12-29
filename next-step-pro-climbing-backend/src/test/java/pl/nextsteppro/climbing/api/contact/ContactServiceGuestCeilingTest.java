package pl.nextsteppro.climbing.api.contact;

import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.domain.contact.ContactConversation;
import pl.nextsteppro.climbing.domain.contact.ContactConversationRepository;
import pl.nextsteppro.climbing.domain.contact.ContactMessage;
import pl.nextsteppro.climbing.domain.contact.ContactMessageRepository;
import pl.nextsteppro.climbing.domain.course.CourseRepository;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;
import pl.nextsteppro.climbing.infrastructure.mail.ContactMailService;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** Past the hourly ceiling on guest messages nothing is stored and nothing is mailed. */
class ContactServiceGuestCeilingTest {

    private final ContactConversationRepository conversations = mock(ContactConversationRepository.class);
    private final ContactMessageRepository messages = mock(ContactMessageRepository.class);
    private final ContactMailService mail = mock(ContactMailService.class);

    private ContactService service(int guestMessagesPerHour) {
        when(conversations.findByGuestEmail(anyString())).thenReturn(Optional.empty());
        when(conversations.save(any(ContactConversation.class))).thenAnswer(inv -> inv.getArgument(0));
        return new ContactService(conversations, messages, mock(UserRepository.class), mock(CourseRepository.class),
            new ContactSendThrottle(guestMessagesPerHour), mail, mock(ContactFileSupport.class));
    }

    private static SendContactMessageRequest guest(int n) {
        return new SendContactMessageRequest("Bot " + n, "bot" + n + "@example.com", "spam " + n, true,
            null, 10_000L, null, null, null, "pl");
    }

    @Test
    void shouldRefuseGuestMessagesPastTheCeiling() {
        ContactService service = service(2);
        service.send(null, "198.51.100.1", guest(1));
        service.send(null, "198.51.100.2", guest(2));

        var refusal = assertThrows(LocalizedMessage.Conflict.class,
            () -> service.send(null, "198.51.100.3", guest(3))); // a different address every time

        assertEquals("contact.too.many", refusal.messageKey());
        verify(messages, times(2)).save(any(ContactMessage.class));
        verify(mail, times(2)).sendInboundToStaff(any(), anyString(), anyString(), anyString(), any(), anyString());
    }
}
