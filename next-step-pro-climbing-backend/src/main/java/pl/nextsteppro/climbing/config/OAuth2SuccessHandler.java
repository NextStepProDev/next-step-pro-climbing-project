package pl.nextsteppro.climbing.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import pl.nextsteppro.climbing.api.auth.OAuthExchangeCodes;
import pl.nextsteppro.climbing.domain.user.User;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * After Google sign-in: hand the browser a one-time code in the URL FRAGMENT, never the tokens.
 *
 * <p>⚠️ The tokens used to go in the query string, so the seven-day refresh token landed in the
 * nginx access log and the browser history before the page could strip it. A fragment is never sent
 * to any server, and the code it carries is single-use, expires in a minute and works only together
 * with the cookie set here — see {@link OAuthExchangeCodes}.
 */
@Component
public class OAuth2SuccessHandler extends SimpleUrlAuthenticationSuccessHandler {

    // No default here on purpose: application.yml always sets app.site-url (production, or
    // localhost under the dev profile), and this one read localhost while AppConfig said production.
    @Value("${app.site-url}")
    private String frontendUrl;

    private final OAuthExchangeCodes exchangeCodes;

    public OAuth2SuccessHandler(OAuthExchangeCodes exchangeCodes) {
        this.exchangeCodes = exchangeCodes;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException {
        User user = ((CustomOAuth2User) authentication.getPrincipal()).getUser();
        OAuthExchangeCodes.Issued issued = exchangeCodes.issue(user);
        response.addHeader(HttpHeaders.SET_COOKIE, issued.cookie(request.isSecure()).toString());
        String targetUrl = getFrontendBaseUrl() + "/oauth-callback#code="
            + URLEncoder.encode(issued.code(), StandardCharsets.UTF_8);
        getRedirectStrategy().sendRedirect(request, response, targetUrl);
    }

    private String getFrontendBaseUrl() {
        // Take the first origin (comma-separated list)
        return frontendUrl.split(",")[0].trim();
    }
}
