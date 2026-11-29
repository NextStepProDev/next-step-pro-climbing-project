package pl.nextsteppro.climbing.api.user;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import pl.nextsteppro.climbing.domain.user.Nicknames;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every nickname an account starts with must pass the very rule the profile form applies — this
 * validates through {@link UpdateProfileRequest} itself, so the two cannot drift. The "complete
 * your profile" form sends the nickname back unchanged; a generated one that fails the rule made
 * saving a phone number impossible, and with it booking.
 */
class GeneratedNicknameIsAValidProfileNicknameTest {

    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    @ParameterizedTest
    // Quote character changed: the default one is the apostrophe, which the cases below are about.
    @CsvSource(delimiter = '|', quoteCharacter = '"', value = {
        "Łucja|Żółć",                // Polish letters are letters, not noise to drop
        "D'Arcy|O'Neil",              // Google keeps apostrophes; the nickname rule does not allow them
        "J|K",                        // a one-letter name gave a two-character nickname
        "Олег|Иванов",                // any script
        "'|-",                        // nothing usable at all
        "Maria Magdalena Anna Katarzyna Aleksandra Bernadetta|Kowalska",  // over 50 once joined
    })
    void shouldProduceANicknameTheProfileFormAccepts(String firstName, String lastName) {
        String nickname = Nicknames.generate(firstName, lastName);

        Set<ConstraintViolation<UpdateProfileRequest>> violations = VALIDATOR.validateProperty(
            new UpdateProfileRequest(null, null, null, nickname), "nickname");
        assertTrue(violations.isEmpty(), () -> "'" + nickname + "' fails the profile rule: " + violations);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"Łucja|Żółć|łucjaż", "Jan|Kowalski|jank"})
    void shouldKeepTheNameRecognisable(String firstName, String lastName, String expectedBase) {
        String nickname = Nicknames.generate(firstName, lastName);

        assertEquals(expectedBase, nickname.substring(0, nickname.lastIndexOf('_')));
    }
}
