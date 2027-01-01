package pl.nextsteppro.climbing.api.contact;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WebAddressTest {

    @ParameterizedTest
    @ValueSource(strings = {
        "see https://spam.example",
        "HTTP://x.y",
        "wejdź na WWW.spam.example",
        "wejdź na spam.com",
        "SPAM.COM",
        "super-oferta.xyz, polecam",
        "Zobacz...spam.pl.",
        "sklep.spam.co.uk/promo",
        "pisz: t.me/promo",
        "bit.ly/3abc",
        "żółw.pl",
        "jan@wp.pl i spam.com"
    })
    void shouldFindAnAddressWithOrWithoutSchemeAndWww(String text) {
        assertTrue(WebAddress.isIn(text));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "Piszcie na jan@wp.pl. Pozdrawiam",
        "jan.kowalski@poczta.firma.com.pl",
        "firma.pl@gmail.com",
        "jan@wp.pl/anna@wp.pl, jan@wp.pl/600100200",
        "Dzień dobry.Chciałbym zapytać",
        "dzień dobry.chciałbym zapytać",
        "Dziękuję.Info o kursie mam",
        "Interesuje mnie m.in. kurs, np. w sobotę",
        "Wiem.to wszystko. Daj znać.no i tyle",
        "Sp. z o.o., godz. 17.30, 12.05.2027, ok. 1.5 h",
        "Mam 5 lat/2 dzieci, pn.-pt. itd."
    })
    void shouldNotMistakeOrdinaryWritingOrAnEmailForAnAddress(String text) {
        assertFalse(WebAddress.isIn(text));
    }
}
