package pl.nextsteppro.climbing.domain.user;

import java.util.Locale;

/**
 * One account per mailbox, whatever case the address was typed in (decision 2026-12-01).
 *
 * <p>The standard lets the part before {@code @} be case-sensitive, but no real provider treats it so:
 * {@code Jan@gmail.com} and {@code jan@gmail.com} reach the same inbox, so they are one person. Kept as
 * typed, they were two accounts — a login in the other case was refused, Google (which reports the
 * address in lower case) could open a second account instead of signing into the first, and a reset
 * mail could land on the wrong one. Every address a person gives goes through here before it is stored
 * or looked up; the {@code lower(email)} index (V112) holds the rule if a path ever forgets.
 *
 * <p>Only case and surrounding spaces. Dots and {@code +tags} stay: Gmail ignores them, other providers
 * do not, so folding them would merge different people's accounts.
 */
public final class Emails {

    private Emails() {}

    public static String normalize(String address) {
        return address.strip().toLowerCase(Locale.ROOT);
    }
}
