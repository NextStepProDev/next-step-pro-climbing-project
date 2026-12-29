package pl.nextsteppro.climbing.api.contact;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** A guest's name goes into the team's mail and its subject, where a web address becomes a link. */
class GuestNameTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @ParameterizedTest
    @ValueSource(strings = {"Wygrana na evil.example", "https://evil", "evil/promo", "ktos@evil", "Ola\nevil.pl"})
    void shouldRefuseANameWithAnAddressInIt(String name) {
        assertFalse(accepted(name));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Ola", "J. Kowalski", "Anna Nowak-Kowalska", "O'Brien", "Jan (tata Zosi)", "Ania & Tomek", "Klub 4x4"})
    void shouldAcceptTheWaysPeopleSignThemselves(String name) {
        assertTrue(accepted(name));
    }

    private boolean accepted(String name) {
        var request = new SendContactMessageRequest(name, "ola@example.com", "Dzień dobry", true, null, 10_000L, null, null, null, "pl");
        return validator.validate(request).isEmpty();
    }
}
