package pl.nextsteppro.climbing.api.auth;

import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.auth.AuthDtos.AuthTokensResponse;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;

import java.time.Duration;
import java.time.Instant;

/**
 * The one-time code the browser gets after Google sign-in, in place of the tokens.
 *
 * <p>⚠️ The tokens used to ride the redirect URL ({@code /oauth-callback?accessToken=…&refreshToken=…}),
 * so a seven-day refresh token sat in the nginx access log, in the browser history and in anything
 * else that records URLs, before the page could strip it. The code goes in the FRAGMENT (never sent
 * to a server), lives a minute, works once, and only its hash is stored.
 *
 * <p>⚠️ The code alone is not enough: it is one half of a pair, and the other half is a cookie set in
 * the browser that finished signing in. A URL can be passed on, so a page that accepted any code
 * would sign the reader in to whichever account the sender chose. What is stored is the hash of both
 * halves together, so there is no separate comparison to forget.
 *
 * <p>Its own component rather than methods on {@code AuthService}: the OAuth success handler is
 * built by the security configuration, and {@code AuthService} needs the password encoder that the
 * same configuration defines — depending on it from the handler is a bean cycle and the context
 * does not start.
 */
@Component
public class OAuthExchangeCodes {

    static final Duration TTL = Duration.ofSeconds(60);

    /** Holds the browser's half of the pair. Named in the privacy policy as a sign-in cookie. */
    public static final String BROWSER_COOKIE = "nsp_oauth_browser";

    /** The cookie travels to the exchange endpoint and nowhere else. */
    static final String COOKIE_PATH = "/api/auth/oauth";

    private final JwtService jwtService;
    private final AuthTokenRepository authTokenRepository;
    private final SessionTokens sessionTokens;
    private final MessageService msg;

    public OAuthExchangeCodes(JwtService jwtService, AuthTokenRepository authTokenRepository,
                              SessionTokens sessionTokens, MessageService msg) {
        this.jwtService = jwtService;
        this.authTokenRepository = authTokenRepository;
        this.sessionTokens = sessionTokens;
        this.msg = msg;
    }

    /** Both halves of one sign-in: {@code code} goes in the URL, {@code browserKey} in the cookie. */
    public record Issued(String code, String browserKey) {

        /** @param secure whether the visitor is on https; a Secure cookie is dropped on local http */
        public ResponseCookie cookie(boolean secure) {
            return ResponseCookie.from(BROWSER_COOKIE, browserKey)
                .path(COOKIE_PATH)
                .maxAge(TTL)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .build();
        }
    }

    @Transactional
    public Issued issue(User user) {
        Issued issued = new Issued(jwtService.generateSecureToken(), jwtService.generateSecureToken());
        authTokenRepository.save(new AuthToken(user, hashOf(issued.code(), issued.browserKey()),
            TokenType.OAUTH_EXCHANGE, Instant.now().plus(TTL)));
        return issued;
    }

    @Transactional
    public AuthTokensResponse exchange(String code, @Nullable String browserKey) {
        Instant now = Instant.now();
        AuthToken stored = authTokenRepository
            .findValidToken(hashOf(code, browserKey), TokenType.OAUTH_EXCHANGE, now)
            .filter(token -> authTokenRepository.spend(token.getId(), now) == 1)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("auth.oauth.code.invalid")));
        return sessionTokens.issue(stored.getUser());
    }

    /** A missing cookie hashes to something no sign-in ever stored, so it is refused like a wrong one. */
    private String hashOf(String code, @Nullable String browserKey) {
        return jwtService.hashToken(code + "." + (browserKey == null ? "" : browserKey));
    }
}
