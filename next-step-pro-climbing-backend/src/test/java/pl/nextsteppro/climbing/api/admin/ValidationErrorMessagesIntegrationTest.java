package pl.nextsteppro.climbing.api.admin;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.core.MethodParameter;
import org.springframework.validation.DirectFieldBindingResult;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;
import org.springframework.web.bind.MethodArgumentNotValidException;
import pl.nextsteppro.climbing.api.GlobalExceptionHandler;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * What a person reads when a form is rejected. The raw field name ("sameDayTimeRangeValid", "note")
 * is a Java identifier and must never be in that sentence, and a bare constraint must come out
 * translated, not as Hibernate's English default or as an unresolved {@code {jakarta...}} key.
 *
 * <p>Lives in this package because the request records are package-private.
 */
class ValidationErrorMessagesIntegrationTest extends BaseIntegrationTest {

    @Autowired
    private LocalValidatorFactoryBean validator;

    @Autowired
    private GlobalExceptionHandler handler;

    @AfterEach
    void resetLocale() {
        LocaleContextHolder.resetLocaleContext();
    }

    @Test
    void shouldNotLeakTheValidatorMethodNameForACustomSentence() throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag("pl"));
        LocalDate day = LocalDate.of(2027, 1, 10);

        String message = messageFor(new CreateEventRequest("Wyjazd", null, null, "UNAVAILABLE", day, day, 0,
            LocalTime.of(20, 0), LocalTime.of(8, 0), null, null, null));

        assertEquals("Przy jednodniowym wydarzeniu godzina zakończenia musi być późniejsza niż godzina rozpoczęcia",
            message);
    }

    @Test
    void shouldPutTheFieldLabelBeforeATranslatedFragmentInPolish() throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag("pl"));

        String message = messageFor(new AddGuestParticipantRequest(" ", 1));

        assertEquals("Notatka: nie może być puste", message);
    }

    @Test
    void shouldFillInTheBoundsOfAConstraint() throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag("pl"));

        String message = messageFor(new AddGuestParticipantRequest("Anna", 0));

        assertEquals("Uczestnicy: musi wynosić co najmniej 1", message);
    }

    @Test
    void shouldTranslateTheSameErrorIntoEnglishAndSpanish() throws Exception {
        LocaleContextHolder.setLocale(Locale.ENGLISH);
        assertEquals("Note: must not be empty", messageFor(new AddGuestParticipantRequest("", 1)));

        LocaleContextHolder.setLocale(Locale.forLanguageTag("es"));
        assertEquals("Nota: no puede estar vacío", messageFor(new AddGuestParticipantRequest("", 1)));
    }

    @Test
    void shouldNeverReturnAnUnresolvedKeyOrAFieldIdentifier() throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag("pl"));

        String message = messageFor(new AddGuestParticipantRequest("", 99));

        assertFalse(message.contains("{"), message);
        assertFalse(message.contains("jakarta"), message);
        assertFalse(message.contains("participants:"), message);
    }

    private String messageFor(Object request) throws Exception {
        var errors = new DirectFieldBindingResult(request, "request");
        validator.validate(request, errors);
        var parameter = new MethodParameter(
            ValidationErrorMessagesIntegrationTest.class.getDeclaredMethod("endpoint", Object.class), 0);
        var response = handler.handleValidation(new MethodArgumentNotValidException(parameter, errors));
        assertEquals(400, response.getStatusCode().value());
        // ErrorResponse is a package-private nested record of the handler, so read it reflectively.
        Object body = response.getBody();
        var accessor = body.getClass().getDeclaredMethod("message");
        accessor.setAccessible(true);
        return (String) accessor.invoke(body);
    }

    @SuppressWarnings("unused")
    private void endpoint(Object body) {
    }
}
