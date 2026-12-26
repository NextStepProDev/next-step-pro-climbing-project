package pl.nextsteppro.climbing.config;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.auth.AuthDtos.LoginRequest;
import pl.nextsteppro.climbing.api.auth.AuthService;
import pl.nextsteppro.climbing.domain.auth.AuthToken;
import pl.nextsteppro.climbing.domain.auth.TokenType;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Google sign-in on an address somebody registered with a password and never confirmed.
 *
 * <p>Whoever typed that password never proved the address is theirs, so nothing they set may survive
 * the moment its real owner signs in.
 *
 * <p>Outside the base class's transaction: the replacement runs in its own, and the assertions have
 * to read what it committed.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class OAuthUnconfirmedAccountIntegrationTest extends BaseIntegrationTest {

    private static final String EMAIL = "owner@example.com";
    private static final String STRANGERS_PASSWORD = "Obce-Haslo-2026!";
    private static final String STRANGERS_LINK = "link-mailed-for-the-stranger";

    @Autowired private OAuth2UserService oAuth2UserService;
    @Autowired private AuthService authService;
    @Autowired private JwtService jwtService;
    @Autowired private PasswordEncoder passwordEncoder;

    @BeforeEach
    @AfterEach
    void clean() {
        authTokenRepository.deleteAll();
        reservationRepository.deleteAll();
        timeSlotRepository.deleteAll();
        userRepository.deleteAll();
    }

    private User registered(boolean confirmed, UserRole role) {
        User user = new User(EMAIL, "Obcy", "Ktoś", "+48123456789", "obcy");
        user.setRole(role);
        user.setEmailVerified(confirmed);
        user.setPasswordHash(passwordEncoder.encode(STRANGERS_PASSWORD));
        User saved = userRepository.saveAndFlush(user);
        authTokenRepository.saveAndFlush(new AuthToken(saved, jwtService.hashToken(STRANGERS_LINK),
            TokenType.EMAIL_VERIFICATION, Instant.now().plusSeconds(3600)));
        return saved;
    }

    private User signInWithGoogle(boolean emailVerified) {
        OAuth2User google = new DefaultOAuth2User(List.of(), Map.of(
            "sub", "sub-owner", "email", EMAIL, "email_verified", emailVerified,
            "given_name", "Ola", "family_name", "Skała"), "sub");
        return ((CustomOAuth2User) oAuth2UserService.processOAuth2User("google", google)).getUser();
    }

    @Test
    void shouldNotLetThePasswordOfAnUnconfirmedRegistrationOpenTheOwnersAccount() {
        User strangers = registered(false, UserRole.USER);

        signInWithGoogle(true);

        assertThrows(IllegalArgumentException.class,
            () -> authService.login(new LoginRequest(EMAIL, STRANGERS_PASSWORD)));
        assertEquals(1, userRepository.count());
        User owner = userRepository.findByEmail(EMAIL).orElseThrow();
        assertNotEquals(strangers.getId(), owner.getId());
        assertNull(owner.getPasswordHash());
        assertEquals("Ola", owner.getFirstName(), "The account carries the owner's details, not the stranger's");
        assertTrue(owner.isEmailVerified());
        assertThrows(IllegalArgumentException.class, () -> authService.verifyEmail(STRANGERS_LINK),
            "Links issued for the discarded registration go with it");
    }

    @Test
    void shouldReplaceAnUnconfirmedAdminRegistrationToo() {
        // The nightly sweep keeps unconfirmed admins so they are noticed. Here the owner of the
        // address has arrived, and an admin account opened by a stranger's password is the worst case.
        registered(false, UserRole.ADMIN);

        signInWithGoogle(true);

        assertThrows(IllegalArgumentException.class,
            () -> authService.login(new LoginRequest(EMAIL, STRANGERS_PASSWORD)));
        assertEquals(UserRole.USER, userRepository.findByEmail(EMAIL).orElseThrow().getRole(),
            "The role comes from the admin list, never from the discarded row");
    }

    @Test
    void shouldKeepAConfirmedAccountAndItsPasswordWhenLinkingGoogle() {
        User confirmed = registered(true, UserRole.USER);

        User signedIn = signInWithGoogle(true);

        assertEquals(confirmed.getId(), signedIn.getId());
        assertEquals("sub-owner", userRepository.findByEmail(EMAIL).orElseThrow().getOauthId());
        assertDoesNotThrow(() -> authService.login(new LoginRequest(EMAIL, STRANGERS_PASSWORD)));
    }

    @Test
    void shouldLeaveTheRegistrationAloneWhenGoogleDoesNotVouchForTheAddress() {
        User strangers = registered(false, UserRole.USER);

        assertThrows(OAuth2AuthenticationException.class, () -> signInWithGoogle(false));

        User untouched = userRepository.findByEmail(EMAIL).orElseThrow();
        assertEquals(strangers.getId(), untouched.getId());
        assertFalse(untouched.isEmailVerified());
    }
}
