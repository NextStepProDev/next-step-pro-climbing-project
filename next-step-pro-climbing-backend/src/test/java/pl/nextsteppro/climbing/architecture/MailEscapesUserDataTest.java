package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every mail template is a run of {@code label, value} pairs fed to {@code .formatted(...)}:
 * {@code msg.getForLang("email.admin.phone", lang), esc(user.getPhone())}. A value a person typed
 * — a name, an address, a phone number, a title — goes through {@code esc()}, which also turns a
 * missing value into nothing rather than the word "null".
 *
 * <p>The 2026-10-19 audit found the two admin "waitlist offer confirmed" mails passing email and
 * phone raw, while the same fields in every other admin mail were escaped. Not exploitable that
 * day (both fields are validated on the way in), but an account from Google without a phone
 * printed "null" in the owner's inbox, and the next relaxed validator would have made it HTML.
 */
class MailEscapesUserDataTest {

    private static final Pattern RAW_VALUE_AFTER_LABEL = Pattern.compile(
        "getForLang\\([^()]*\\),\\s*(?!esc\\()([a-zA-Z]+\\.get(?:Email|Phone|FullName|FirstName|LastName|Nickname"
            + "|Title|DisplayTitle|Comment|Location|Description|Name)\\(\\))");

    @Test
    void shouldEscapeEveryValueAPersonTypedIntoAMail() {
        List<String> raw = new ArrayList<>();
        int labels = 0;
        for (Path file : SourceFiles.mainJavaFiles()) {
            if (!file.toString().replace('\\', '/').contains("/infrastructure/mail/")) {
                continue;
            }
            String source = SourceFiles.readWithoutComments(file);
            labels += source.split("getForLang\\(", -1).length - 1;
            Matcher matcher = RAW_VALUE_AFTER_LABEL.matcher(source);
            while (matcher.find()) {
                raw.add(file.getFileName() + ": " + matcher.group(1));
            }
        }
        assertTrue(labels > 100, "The scan must reach the templates (saw " + labels + " labels)");
        assertEquals(List.of(), raw, "Wrap it in esc(): HTML-safe, and blank instead of \"null\"");
    }

    /** The same fields as above, anywhere inside a {@code getForLang(...)} call's arguments. */
    private static final Pattern RAW_FIELD = Pattern.compile(
        "(?<!esc\\()\\b([a-zA-Z]+\\.get(?:Email|Phone|FullName|FirstName|LastName|Nickname"
            + "|Title|DisplayTitle|Comment|Location|Description|Name)\\(\\))");

    /**
     * The rule above reads the value AFTER a label, so it never saw a value passed INTO one: the
     * greeting is {@code msg.getForLang("email.invitation.greeting", lang, esc(user.getFirstName()))},
     * and that {@code esc()} could go with nothing failing. All of them escaped when this was added.
     *
     * <p>A subject is the one exception, and it is not leniency: it is a plain-text header, not
     * HTML, so {@code esc()} there would show the recipient a literal {@code &amp;}.
     */
    @Test
    void shouldEscapeEveryValueAPersonTypedPassedIntoAMessage() {
        List<String> raw = new ArrayList<>();
        int calls = 0;
        for (Path file : SourceFiles.mainJavaFiles()) {
            if (!file.toString().replace('\\', '/').contains("/infrastructure/mail/")) {
                continue;
            }
            String source = SourceFiles.readWithoutComments(file);
            for (String args : getForLangArguments(source)) {
                calls++;
                if (args.matches("(?s)\\s*\"[^\"]*\\.subject\".*")) {
                    continue;
                }
                Matcher matcher = RAW_FIELD.matcher(args);
                while (matcher.find()) {
                    raw.add(file.getFileName() + ": " + matcher.group(1) + " in getForLang(" + args.strip() + ")");
                }
            }
        }
        assertTrue(calls > 100, "The scan must reach the templates (saw " + calls + " calls)");
        assertEquals(List.of(), raw, "Wrap it in esc(): only a .subject key is plain text");
    }

    /** The argument text of every {@code getForLang(...)} call, matched by balanced parentheses. */
    private static List<String> getForLangArguments(String source) {
        List<String> all = new ArrayList<>();
        String opening = "getForLang(";
        int at = source.indexOf(opening);
        while (at >= 0) {
            int start = at + opening.length();
            int depth = 1;
            int end = start;
            while (end < source.length() && depth > 0) {
                char c = source.charAt(end);
                if (c == '(') depth++;
                else if (c == ')') depth--;
                end++;
            }
            all.add(source.substring(start, Math.max(start, end - 1)));
            at = source.indexOf(opening, end);
        }
        return all;
    }
}
