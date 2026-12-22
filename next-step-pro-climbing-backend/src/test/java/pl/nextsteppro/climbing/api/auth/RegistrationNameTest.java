package pl.nextsteppro.climbing.api.auth;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The name typed at registration goes into an e-mail sent to whatever address was typed next to it.
 * An address of a web page there would be a stranger's link sent from our domain.
 */
class RegistrationNameTest {

    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    @ParameterizedTest
    @ValueSource(strings = {"www.bank.example", "Wejdz na zly-adres.fr", "Nagroda.pl"})
    void shouldRefuseAWebAddressAsAName(String name) {
        assertFalse(VALIDATOR.validateValue(AuthDtos.RegisterRequest.class, "firstName", name).isEmpty(), name);
    }

    @ParameterizedTest
    @ValueSource(strings = {"Anna-Maria", "O'Brien", "J.R. Nowak", "St. John", "Łucja", "Jan Kowalski"})
    void shouldAcceptOrdinaryNames(String name) {
        assertTrue(VALIDATOR.validateValue(AuthDtos.RegisterRequest.class, "firstName", name).isEmpty(), name);
    }
}
