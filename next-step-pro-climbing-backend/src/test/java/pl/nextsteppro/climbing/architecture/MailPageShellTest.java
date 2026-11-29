package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.infrastructure.mail.MailHtml;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A mail's page shell (body, card, logo header) is written once, in {@link MailHtml}.
 *
 * <p>It used to be copied into 37 templates, and the copies drifted where the reader sees it: the
 * waitlist mails kept a smaller logo without {@code border: 0} (Outlook framed it as a link) and
 * without the fix for the gap under it, the account mails without the body margin reset. A new
 * template that pastes {@code <html>} again starts that drift over.
 */
class MailPageShellTest {

    @Test
    void shouldBuildEveryMailPageThroughMailHtml() {
        List<String> offenders = new ArrayList<>();
        for (Path file : SourceFiles.mainJavaFiles()) {
            String path = file.toString().replace('\\', '/');
            if (!path.contains("/infrastructure/mail/") || path.endsWith("/MailHtml.java")) continue;
            if (SourceFiles.readWithoutComments(file).contains("<html")) offenders.add(path);
        }
        assertTrue(offenders.isEmpty(),
            "Wrap the content in MailHtml.lightPage/darkPage instead of a copied <html> shell:\n"
                + String.join("\n", offenders));
    }

    @Test
    void shouldKeepTheLogoLinkAsTheFirstPlaceholder() {
        // Callers keep `.formatted(siteUrl, ...)`: the shell's one placeholder must come first and be
        // the only one, or every argument after it lands in the wrong place without an error.
        for (String page : List.of(MailHtml.lightPage("<p>%s</p>"), MailHtml.darkPage("<p>%s</p>"))) {
            assertEquals("<a href=\"https://site\"", page.formatted("https://site", "x")
                .lines().map(String::strip).filter(l -> l.startsWith("<a href=")).findFirst().orElseThrow()
                .substring(0, "<a href=\"https://site\"".length()));
            assertEquals(2, page.split("%s", -1).length - 1, "the shell adds exactly one placeholder");
        }
    }

    @Test
    void shouldCarryTheHeaderFixesOnBothCards() {
        for (String page : List.of(MailHtml.lightPage(""), MailHtml.darkPage(""))) {
            assertTrue(page.contains("border: 0;"), "Outlook frames a linked image without border: 0");
            assertTrue(page.contains("line-height: 0; font-size: 0;"), "some clients leave a gap under the logo");
            assertTrue(page.contains("margin: 0;"), "body margin reset");
        }
        assertTrue(MailHtml.lightPage("").contains("height: 100px"), "booking mails use the 100 px logo");
    }
}
