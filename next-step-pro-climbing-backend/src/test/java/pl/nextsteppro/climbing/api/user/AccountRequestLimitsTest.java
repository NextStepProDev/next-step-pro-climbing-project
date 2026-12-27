package pl.nextsteppro.climbing.api.user;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import pl.nextsteppro.climbing.api.auth.AuthDtos.*;

import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/** What an account request may carry before anything looks at it: length limits and the language code. */
class AccountRequestLimitsTest {

    private static final String HUGE = "x".repeat(5000);

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    static Stream<Record> requestsWithAnEndlessField() {
        String email = "a@" + "b".repeat(60) + ("." + "b".repeat(60)).repeat(4) + ".pl";
        return Stream.of(
            new LoginRequest("jan@example.com", HUGE),
            new LoginRequest(email, "x"),
            new RegisterRequest(email, "Zielony-Rower-2026", "Jan", "Kowalski", "+48123456789", null, null),
            new ForgotPasswordRequest(email),
            new ResendVerificationRequest(email),
            new RefreshTokenRequest(HUGE),
            new TokenRequest(HUGE),
            new ResetPasswordRequest(HUGE, "Zielony-Rower-2026"),
            new ChangePasswordRequest(HUGE, "Zielony-Rower-2026"),
            new DeleteAccountRequest(HUGE));
    }

    @ParameterizedTest(name = "case {index}")
    @MethodSource("requestsWithAnEndlessField")
    void shouldRefuseAnEndlessField(Record request) {
        assertFalse(validator.validate(request).isEmpty(), () -> request.getClass().getSimpleName() + " accepts it");
    }

    @Test
    void shouldStillAcceptDeletingAGoogleAccountWithoutAPassword() {
        assertTrue(validator.validate(new DeleteAccountRequest(null)).isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"pl", "en", "es"})
    void shouldAcceptALanguageTheAppSpeaks(String language) {
        assertTrue(validator.validate(new UpdateLanguageRequest(language)).isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "de", "pl-PL", "\"><script>", "plplplplplplpl"})
    void shouldRefuseAnyOtherLanguage(String language) {
        assertFalse(validator.validate(new UpdateLanguageRequest(language)).isEmpty());
    }

    @Test
    void shouldRefuseAMissingLanguage() {
        assertFalse(validator.validate(new UpdateLanguageRequest(null)).isEmpty());
    }
}
