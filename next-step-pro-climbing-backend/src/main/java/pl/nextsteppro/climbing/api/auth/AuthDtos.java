package pl.nextsteppro.climbing.api.auth;

import jakarta.validation.constraints.*;
import org.jspecify.annotations.Nullable;

public final class AuthDtos {

    /**
     * For a password typed to prove who you are. Above the 72 allowed for a new one on purpose: an
     * account from before that limit may have a longer password, and it still has to log in.
     */
    public static final int MAX_TYPED_PASSWORD = 200;

    private static final int MAX_MAILED_TOKEN = 256;

    private AuthDtos() {}

    public record RegisterRequest(
        @NotBlank(message = "{validation.email.required}")
        @Email(message = "{validation.email.invalid}")
        @Size(max = 255, message = "{validation.email.invalid}")
        String email,

        @NotBlank(message = "{validation.password.required}")
        @Size(min = 10, max = 72, message = "{validation.password.size}")
        String password,

        @NotBlank(message = "{validation.firstname.required}")
        @Size(min = 3, max = 100, message = "{validation.firstname.size}")
        @Pattern(regexp = "^(?!.*\\.\\p{L}{2})[\\p{L} .'-]+$", message = "{validation.name.invalid}")
        String firstName,

        @NotBlank(message = "{validation.lastname.required}")
        @Size(min = 3, max = 100, message = "{validation.lastname.size}")
        @Pattern(regexp = "^(?!.*\\.\\p{L}{2})[\\p{L} .'-]+$", message = "{validation.name.invalid}")
        String lastName,

        @NotBlank(message = "{validation.phone.required}")
        @Pattern(regexp = "^\\+[0-9]{1,4}[0-9]{9}$", message = "{validation.phone.invalid}")
        String phone,

        @Nullable Boolean newsletterSubscribed,

        @Nullable String preferredLanguage
    ) {}

    public record LoginRequest(
        @NotBlank(message = "{validation.email.required}")
        @Email(message = "{validation.email.invalid}")
        @Size(max = 255, message = "{validation.email.invalid}")
        String email,

        @NotBlank(message = "{validation.password.required}")
        @Size(max = MAX_TYPED_PASSWORD, message = "{auth.login.invalid}")
        String password
    ) {}

    public record AuthTokensResponse(
        String accessToken,
        String refreshToken,
        long expiresIn
    ) {}

    public record OAuthExchangeRequest(
        @NotBlank @Size(max = 128) String code
    ) {}

    public record RefreshTokenRequest(
        @NotBlank(message = "{validation.refresh.token.required}")
        @Size(max = 2048, message = "{auth.refresh.invalid}")
        String refreshToken
    ) {}

    public record ForgotPasswordRequest(
        @NotBlank(message = "{validation.email.required}")
        @Email(message = "{validation.email.invalid}")
        @Size(max = 255, message = "{validation.email.invalid}")
        String email
    ) {}

    /**
     * A one-time token from an e-mailed link, in the BODY. It used to travel as {@code ?token=} on a
     * POST, which every proxy access log records — the reset-password request always carried it here.
     */
    public record TokenRequest(
        @NotBlank(message = "{validation.token.required}")
        @Size(max = MAX_MAILED_TOKEN, message = "{auth.verify.invalid}")
        String token
    ) {}

    public record ResetPasswordRequest(
        @NotBlank(message = "{validation.token.required}")
        @Size(max = MAX_MAILED_TOKEN, message = "{auth.reset.invalid}")
        String token,

        @NotBlank(message = "{validation.password.required}")
        @Size(min = 10, max = 72, message = "{validation.password.size}")
        String newPassword
    ) {}

    public record ResendVerificationRequest(
        @NotBlank(message = "{validation.email.required}")
        @Email(message = "{validation.email.invalid}")
        @Size(max = 255, message = "{validation.email.invalid}")
        String email
    ) {}

    public record MessageResponse(
        String message
    ) {}
}
