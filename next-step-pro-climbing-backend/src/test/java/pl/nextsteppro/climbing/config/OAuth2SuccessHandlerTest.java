package pl.nextsteppro.climbing.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.test.util.ReflectionTestUtils;
import pl.nextsteppro.climbing.api.auth.OAuthExchangeCodes;
import pl.nextsteppro.climbing.domain.user.User;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** What the browser is handed after Google sign-in: a code in the URL, its other half in a cookie. */
class OAuth2SuccessHandlerTest {

    private final OAuthExchangeCodes exchangeCodes = mock(OAuthExchangeCodes.class);
    private final OAuth2SuccessHandler handler = new OAuth2SuccessHandler(exchangeCodes);

    private MockHttpServletResponse signIn(boolean https) throws IOException {
        ReflectionTestUtils.setField(handler, "frontendUrl", "https://nextsteppro.pl,https://www.nextsteppro.pl");
        User user = new User("ola@example.com", "Ola", "Skała", "", "ola");
        when(exchangeCodes.issue(user)).thenReturn(new OAuthExchangeCodes.Issued("the-code", "the-browser-key"));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setSecure(https);
        MockHttpServletResponse response = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(request, response, new TestingAuthenticationToken(
            new CustomOAuth2User(new DefaultOAuth2User(List.of(), Map.of("sub", "1"), "sub"), user), null));
        return response;
    }

    @Test
    void shouldKeepTheBrowsersHalfOutOfTheUrlAndOutOfReachOfScripts() throws IOException {
        MockHttpServletResponse response = signIn(true);

        assertEquals("https://nextsteppro.pl/oauth-callback#code=the-code", response.getRedirectedUrl());
        String cookie = response.getHeader("Set-Cookie");
        assertTrue(cookie != null && cookie.startsWith("nsp_oauth_browser=the-browser-key;"), cookie);
        for (String attribute : List.of("Path=/api/auth/oauth", "Max-Age=60", "Secure", "HttpOnly", "SameSite=Lax")) {
            assertTrue(cookie.contains(attribute), "Missing " + attribute + " in " + cookie);
        }
    }

    @Test
    void shouldNotMarkTheCookieSecureOnLocalHttpWhereTheBrowserWouldDropIt() throws IOException {
        String cookie = signIn(false).getHeader("Set-Cookie");

        assertFalse(cookie == null || cookie.contains("Secure"), cookie);
    }
}
