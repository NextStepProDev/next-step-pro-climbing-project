package pl.nextsteppro.climbing.domain.user;

import java.util.Locale;
import java.util.concurrent.ThreadLocalRandom;

/**
 * The nickname an account starts with, before its owner picks one.
 *
 * <p>It has to satisfy the same rule the profile form enforces (3–50 characters: letters, digits,
 * space, {@code . _ -}) and fit the 50-character column. Two generators used to disagree on that:
 * <ul>
 *   <li>e-mail sign-up dropped every non-ASCII letter ("Łucja" became "ucja") and, with a first
 *       name allowed up to 100 characters, could build more than 50 — the INSERT failed;</li>
 *   <li>Google sign-up kept whatever {@code given_name} held, apostrophes included, and a
 *       one-letter name gave a two-character nickname. The "complete your profile" form sends the
 *       nickname back unchanged, so saving a phone number was refused over a field the person
 *       could not even see — and without the phone they could not book.</li>
 * </ul>
 */
public final class Nicknames {

    static final int MAX_LENGTH = 50;
    private static final int SUFFIX_LENGTH = 5; // "_" + four digits
    private static final String FALLBACK = "user";

    private Nicknames() {}

    /** Letters of the first name (Polish ones kept), the last name's initial, "_" and four digits. */
    public static String generate(String firstName, String lastName) {
        String base = lettersAndDigits(firstName) + initial(lastName);
        if (base.isEmpty()) base = FALLBACK;
        int room = MAX_LENGTH - SUFFIX_LENGTH;
        if (base.codePointCount(0, base.length()) > room) {
            base = base.substring(0, base.offsetByCodePoints(0, room));
        }
        return base + "_" + ThreadLocalRandom.current().nextInt(1000, 10000);
    }

    private static String lettersAndDigits(String value) {
        StringBuilder out = new StringBuilder();
        value.toLowerCase(Locale.ROOT).codePoints()
            .filter(Character::isLetterOrDigit)
            .forEach(out::appendCodePoint);
        return out.toString();
    }

    private static String initial(String lastName) {
        String letters = lettersAndDigits(lastName);
        return letters.isEmpty() ? "" : letters.substring(0, letters.offsetByCodePoints(0, 1));
    }
}
