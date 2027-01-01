package pl.nextsteppro.climbing.api.contact;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Does a guest's message carry a web address? The same rule lives in {@code webAddress.ts} of
 * abcwspinania and enjoytheride: a change here belongs in all three.
 *
 * <p>Until 2027-01-01 only {@code https://} and {@code www.} counted, and spam came through with a
 * bare domain - which a mail program turns into a link all the same.
 */
final class WebAddress {

    private static final Pattern SCHEME = Pattern.compile("(?i)https?://|\\bwww\\.");

    /**
     * The endings that make "word.ending" an address. A list, not "any letters after a dot": people
     * forget the space after a full stop and write abbreviations with dots, and a customer must not
     * be told to remove a link that is not there.
     */
    private static final String ENDINGS =
        "com|net|org|info|biz|edu|gov|mobi|pl|eu|de|uk|us|cz|sk|fr|nl|ch|ru|ua|cn|jp|io|ai|ly|gl|gg|cc|tv|pw|"
        + "xyz|top|online|site|website|shop|store|club|vip|pro|app|dev|tech|live|link|click|space|blog|page|"
        + "icu|cyou|sbs|agency|digital|media|email|cloud|world|life|today|fun|bet|casino|finance|loan";

    /** Endings that are also everyday words: an address only with a path after them ("t.me/x"). */
    private static final String WORD_ENDINGS = "co|me|to|it|is|in|at|be|by|es|se|so|am|la|no|do|my|id|st|sh|ws|art";

    /**
     * Lower case or ALL CAPS, never "Info": a capital after the dot is the next sentence written
     * without a space.
     */
    private static final Pattern DOMAIN = Pattern.compile(
        "[\\p{L}\\p{N}]\\.(?:" + lowerOrUpper(ENDINGS) + "(?![\\p{L}\\p{N}])|"
            + lowerOrUpper(WORD_ENDINGS) + "/[\\p{L}\\p{N}])");

    /** An e-mail address is allowed, so it must not count as its own domain. */
    private static final Pattern EMAIL = Pattern.compile("[\\w.%+-]{1,64}@[\\w-]+(?:\\.[\\w-]+)+");

    private WebAddress() {}

    static boolean isIn(String text) {
        return SCHEME.matcher(text).find() || DOMAIN.matcher(EMAIL.matcher(text).replaceAll(" ")).find();
    }

    private static String lowerOrUpper(String endings) {
        return "(?:" + endings + "|" + endings.toUpperCase(Locale.ROOT) + ")";
    }
}
