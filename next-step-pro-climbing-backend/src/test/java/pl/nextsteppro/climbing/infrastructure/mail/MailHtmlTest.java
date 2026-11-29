package pl.nextsteppro.climbing.infrastructure.mail;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class MailHtmlTest {

    @Test
    void shouldEscapeWhatHtmlNeedsAndLeaveLettersAlone() {
        // Five services had their own esc(), in two variants: one turned "ó" into "&oacute;".
        // Both render the same, but only one is what the rest of the codebase writes (StoredText).
        assertEquals("Zofia Łęcka-Ośród &lt;b&gt;&amp;&quot;&#39;", MailHtml.esc("Zofia Łęcka-Ośród <b>&\"'"));
    }

    @Test
    void shouldTurnAMissingValueIntoNothingRatherThanTheWordNull() {
        assertEquals("", MailHtml.esc(null));
    }
}
