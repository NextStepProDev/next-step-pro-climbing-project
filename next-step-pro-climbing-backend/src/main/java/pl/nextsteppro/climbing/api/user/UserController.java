package pl.nextsteppro.climbing.api.user;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.util.HtmlUtils;
import pl.nextsteppro.climbing.api.auth.AuthDtos;
import pl.nextsteppro.climbing.api.auth.AuthDtos.AuthTokensResponse;
import pl.nextsteppro.climbing.config.AppConfig;
import pl.nextsteppro.climbing.config.CurrentUserId;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.storage.FileUrls;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/api/user")
@Tag(name = "User", description = "User profile")
public class UserController {

    private final UserService userService;
    private final MessageService msg;
    private final String siteUrl;

    public UserController(UserService userService, MessageService msg, AppConfig appConfig) {
        this.userService = userService;
        this.msg = msg;
        this.siteUrl = appConfig.getSiteUrl();
    }

    @Operation(
        summary = "Get profile",
        description = "Returns the logged-in user's profile data"
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile data",
            content = @Content(schema = @Schema(implementation = UserProfileDto.class))),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @GetMapping("/me")
    public ResponseEntity<UserProfileDto> getCurrentUser(
            @Parameter(hidden = true) @CurrentUserId UUID userId) {

        return ResponseEntity.ok(toProfileDto(userService.getProfile(userId)));
    }

    @Operation(
        summary = "Update profile",
        description = "Updates the user's profile data (phone, nickname)"
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile updated",
            content = @Content(schema = @Schema(implementation = UserProfileDto.class))),
        @ApiResponse(responseCode = "401", description = "User not authenticated"),
        @ApiResponse(responseCode = "400", description = "Invalid data")
    })
    @PutMapping("/me")
    public ResponseEntity<UserProfileDto> updateProfile(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateProfileRequest request) {

        return ResponseEntity.ok(toProfileDto(
            userService.updateProfile(userId, request.firstName(), request.lastName(), request.phone(), request.nickname())
        ));
    }

    @Operation(summary = "Change password", description = "Changes the logged-in user's password")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Password changed; every other session ended, a fresh token pair for this one"),
        @ApiResponse(responseCode = "401", description = "User not authenticated"),
        @ApiResponse(responseCode = "400", description = "Invalid data")
    })
    @PutMapping("/me/password")
    public ResponseEntity<AuthTokensResponse> changePassword(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody ChangePasswordRequest request) {

        // Every other session ends here; this device carries on with the fresh pair returned.
        return ResponseEntity.ok(userService.changePassword(userId, request.currentPassword(), request.newPassword()));
    }

    @Operation(summary = "Delete account", description = "Permanently deletes the user account and cancels all reservations")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Account deleted"),
        @ApiResponse(responseCode = "401", description = "User not authenticated"),
        @ApiResponse(responseCode = "400", description = "Invalid password")
    })
    @DeleteMapping("/me")
    public ResponseEntity<Void> deleteAccount(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody DeleteAccountRequest request) {

        userService.deleteAccount(userId, request.password());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Log out of all devices",
        description = "Invalidates all of the user's refresh tokens — logs them out of all devices (within ≤15 min)")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Sessions invalidated"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PostMapping("/me/logout-all")
    public ResponseEntity<Void> logoutAllDevices(
            @Parameter(hidden = true) @CurrentUserId UUID userId) {

        userService.logoutAllDevices(userId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Notification settings", description = "Enables or disables email notifications")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Preferences updated"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PutMapping("/me/notifications")
    public ResponseEntity<Void> updateNotifications(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateNotificationsRequest request) {

        userService.updateNotificationPreference(userId, request.enabled());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Mail on a chat reply",
        description = "Opt-in: a content-free mail as soon as the team answers in the chat, instead of "
            + "the 48 h reminder. Has effect only while e-mail notifications are on.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Preference updated"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PutMapping("/me/notifications/chat-replies")
    public ResponseEntity<Void> updateChatReplyMail(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateNotificationsRequest request) {

        userService.updateChatReplyMail(userId, request.enabled());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Public visibility of my ascents",
        description = "Switches this climber in or out of the public recent-ascents list on the "
            + "news page. Nobody is listed until they choose it, and the first time requires the "
            + "statement that they are at least 16. Turning it off removes every entry at once.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Preference updated"),
        @ApiResponse(responseCode = "400", description = "Going public without having stated the age"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PutMapping("/me/ascents-visibility")
    public ResponseEntity<Void> updateAscentsVisibility(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateAscentsVisibilityRequest request) {

        userService.updateAscentsVisibility(userId, request.publicVisible(),
            Boolean.TRUE.equals(request.ageConfirmed()));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Set avatar", description = "Uploads the user's profile photo (replaces the previous one)")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Avatar saved",
            content = @Content(schema = @Schema(implementation = UserProfileDto.class))),
        @ApiResponse(responseCode = "401", description = "User not authenticated"),
        @ApiResponse(responseCode = "400", description = "Invalid file")
    })
    @PostMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<UserProfileDto> uploadAvatar(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @RequestParam("file") MultipartFile file) throws IOException {

        return ResponseEntity.ok(toProfileDto(userService.uploadAvatar(userId, file)));
    }

    @Operation(summary = "Delete avatar", description = "Deletes the user's profile photo")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Avatar deleted",
            content = @Content(schema = @Schema(implementation = UserProfileDto.class))),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @DeleteMapping("/me/avatar")
    public ResponseEntity<UserProfileDto> deleteAvatar(
            @Parameter(hidden = true) @CurrentUserId UUID userId) {

        return ResponseEntity.ok(toProfileDto(userService.deleteAvatar(userId)));
    }

    @Operation(summary = "Change language", description = "Sets the user's preferred language")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Language changed"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PutMapping("/me/language")
    public ResponseEntity<Void> updateLanguage(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateLanguageRequest request) {

        userService.updateLanguagePreference(userId, request.language());
        return ResponseEntity.noContent().build();
    }

    /**
     * Landing page for the unsubscribe link in the newsletter footer. Confirms the token is real
     * and offers a button — it does <strong>not</strong> unsubscribe anybody.
     *
     * <p>Opening the link used to be the whole action, which handed the decision to whoever opened
     * it first. Corporate mail security (Defender Safe Links and friends) fetches every URL in an
     * incoming message before the recipient sees it, and to this endpoint that fetch was
     * indistinguishable from a click — so the recipient was unsubscribed by their own employer's
     * scanner, silently, while still reading the email that carried the link. Nobody reports that;
     * mail simply stops arriving. Hence the split: scanners follow links, they do not submit forms.
     * (Same reasoning as RFC 8058, which makes one-click unsubscribe a POST for this exact reason.)
     */
    @Operation(summary = "Unsubscribe confirmation page",
        description = "Renders the confirmation page for the newsletter unsubscribe link. Does not change anything.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Confirmation page"),
        @ApiResponse(responseCode = "400", description = "Invalid token")
    })
    @GetMapping("/unsubscribe")
    public ResponseEntity<String> unsubscribeConfirmation(@RequestParam String token) {
        String lang;
        try {
            lang = userService.resolveUnsubscribeLanguage(token);
        } catch (IllegalArgumentException e) {
            return invalidLinkPage();
        }
        String body = """
            <p>%s</p>
            <form method="post" action="/api/user/unsubscribe">
            <input type="hidden" name="token" value="%s">
            <button type="submit" style="font:inherit;cursor:pointer;padding:12px 28px;margin:8px 0 24px;border:1px solid #475569;border-radius:6px;background:#334155;color:#fff;">%s</button>
            </form>
            """.formatted(
                msg.getForLang("newsletter.unsubscribe.confirm.text", lang),
                escapeHtmlAttribute(token),
                msg.getForLang("newsletter.unsubscribe.confirm.button", lang));

        return ResponseEntity.ok().contentType(HTML).body(page(lang, "#94a3b8",
            msg.getForLang("newsletter.unsubscribe.confirm.title", lang), body));
    }

    @Operation(summary = "Unsubscribe from newsletter",
        description = "Unsubscribes the user from the newsletter without login (submitted from the confirmation page)")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Unsubscribed successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid token")
    })
    @PostMapping(value = "/unsubscribe", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    public ResponseEntity<String> unsubscribe(@RequestParam String token) {
        String lang;
        try {
            lang = userService.unsubscribeByToken(token);
        } catch (IllegalArgumentException e) {
            return invalidLinkPage();
        }
        return ResponseEntity.ok().contentType(HTML).body(page(lang, "#94a3b8",
            msg.getForLang("newsletter.unsubscribe.done.title", lang),
            "<p>" + msg.getForLang("newsletter.unsubscribe.done.text", lang) + "</p>"));
    }

    /**
     * A dead token has no user, so there is nobody whose language to speak — fall back to what the
     * browser asked for ({@code Accept-Language}, Polish by default).
     */
    private ResponseEntity<String> invalidLinkPage() {
        String lang = LocaleContextHolder.getLocale().getLanguage();
        return ResponseEntity.badRequest().contentType(HTML).body(page(lang, "#ef4444",
            msg.get("newsletter.unsubscribe.invalid.title"),
            "<p>" + msg.get("newsletter.unsubscribe.invalid.text") + "</p>"));
    }

    /** Charset is explicit: without it the accented text on these pages is at the browser's mercy. */
    private static final MediaType HTML = MediaType.valueOf("text/html;charset=UTF-8");

    private String page(String lang, String headingColor, String heading, String bodyHtml) {
        return """
            <html lang="%s"><head><meta charset="utf-8"><meta name="robots" content="noindex"></head>
            <body style="font-family:Arial,sans-serif;text-align:center;padding:60px;background:#1a1816;color:#e0e0e0;">
            <h2 style="color:%s;">%s</h2>
            %s
            <p><a href="%s" style="color:#94a3b8;">%s</a></p>
            </body></html>
            """.formatted(escapeHtmlAttribute(lang), headingColor, heading, bodyHtml, siteUrl,
                msg.getForLang("newsletter.unsubscribe.home", lang));
    }

    /** A token of ours and a language code, but both land in an HTML attribute — quote them anyway. */
    private static String escapeHtmlAttribute(String value) {
        return HtmlUtils.htmlEscape(value, StandardCharsets.UTF_8.name());
    }

    @Operation(summary = "Newsletter subscription", description = "Enables or disables the newsletter")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Preference updated"),
        @ApiResponse(responseCode = "401", description = "User not authenticated")
    })
    @PutMapping("/me/newsletter")
    public ResponseEntity<Void> updateNewsletter(
            @Parameter(hidden = true) @CurrentUserId UUID userId,
            @Valid @RequestBody UpdateNewsletterRequest request) {

        userService.updateNewsletterSubscription(userId, request.subscribed());
        return ResponseEntity.noContent().build();
    }

    private UserProfileDto toProfileDto(User user) {
        String avatarUrl = FileUrls.avatar(user.getAvatarFilename());
        return new UserProfileDto(
            user.getId(),
            user.getEmail(),
            user.getFirstName(),
            user.getLastName(),
            user.getPhone(),
            user.getNickname(),
            user.getRole().name(),
            user.isAdmin(),
            user.isAthlete(),
            user.hasTrainingConsent(),
            user.isEmailNotificationsEnabled(),
            user.isChatReplyMail(),
            user.isAscentsPublic(),
            user.isAscentsVisibilityChosen(),
            user.getAscentsAgeConfirmedAt() != null,
            user.getPreferredLanguage(),
            user.isNewsletterSubscribed(),
            user.isNewsletterChoiceMade(),
            user.hasPassword(),
            avatarUrl,
            user.getCreatedAt()
        );
    }
}

@Schema(description = "User profile")
record UserProfileDto(
    @Schema(description = "User UUID") UUID id,
    @Schema(description = "Email address") String email,
    @Schema(description = "First name") String firstName,
    @Schema(description = "Last name") String lastName,
    @Schema(description = "Phone number") String phone,
    @Schema(description = "Nickname") String nickname,
    @Schema(description = "Role: USER or ADMIN") String role,
    @Schema(description = "Whether the user is an admin") boolean isAdmin,
    @Schema(description = "Whether the user is a coach-designated athlete (personal training calendar)") boolean isAthlete,
    @Schema(description = "Whether the athlete gave explicit consent to training-calendar data processing (drives the one-time consent screen)") boolean trainingConsentGiven,
    @Schema(description = "Whether email notifications are enabled") boolean emailNotificationsEnabled,
    @Schema(description = "Whether a team answer in the chat mails right away (opt-in, V113; only while email notifications are on)") boolean chatReplyMail,
    @Schema(description = "Whether this climber's ascents appear on the public recent-ascents list (off until they choose it)") boolean ascentsPublic,
    @Schema(description = "Whether the climber has chosen it either way; while false, a new ascent asks first") boolean ascentsVisibilityChosen,
    @Schema(description = "Whether the climber has stated they are at least 16, which going public requires") boolean ascentsAgeConfirmed,
    @Schema(description = "Preferred language (pl, en, es)") String preferredLanguage,
    @Schema(description = "Whether subscribed to the newsletter") boolean newsletterSubscribed,
    @Schema(description = "Whether the user has made a newsletter choice") boolean newsletterChoiceMade,
    @Schema(description = "Whether the account has a password (false = OAuth only)") boolean hasPassword,
    @Schema(description = "Avatar URL (null if none)") @org.jspecify.annotations.Nullable String avatarUrl,
    @Schema(description = "Account creation date") java.time.Instant createdAt
) {}

@Schema(description = "Profile update data")
record UpdateProfileRequest(
    @Schema(description = "First name", example = "Jan")
    @jakarta.validation.constraints.Size(min = 3, max = 100, message = "{validation.firstname.size}")
    @jakarta.validation.constraints.Pattern(regexp = "^(?!.*\\.\\p{L}{2})[\\p{L} .'-]+$", message = "{validation.name.invalid}")
    String firstName,
    @Schema(description = "Last name", example = "Kowalski")
    @jakarta.validation.constraints.Size(min = 3, max = 100, message = "{validation.lastname.size}")
    @jakarta.validation.constraints.Pattern(regexp = "^(?!.*\\.\\p{L}{2})[\\p{L} .'-]+$", message = "{validation.name.invalid}")
    String lastName,
    @Schema(description = "Phone number", example = "+48123456789")
    @jakarta.validation.constraints.Pattern(regexp = "^\\+[0-9]{1,4}[0-9]{9}$", message = "{validation.phone.invalid}")
    String phone,
    @Schema(description = "Nickname", example = "Climber123")
    @jakarta.validation.constraints.Size(min = 3, max = 50, message = "{validation.nickname.size}")
    @jakarta.validation.constraints.Pattern(regexp = "^[\\p{L}\\p{N} ._-]+$", message = "{validation.nickname.invalid}")
    String nickname
) {}

@Schema(description = "Password change")
record ChangePasswordRequest(
    @Schema(description = "Current password")
    @jakarta.validation.constraints.NotBlank(message = "{validation.password.required}")
    @jakarta.validation.constraints.Size(max = AuthDtos.MAX_TYPED_PASSWORD, message = "{user.wrong.current.password}")
    String currentPassword,

    @Schema(description = "New password")
    @jakarta.validation.constraints.NotBlank(message = "{validation.password.required}")
    @jakarta.validation.constraints.Size(min = 10, max = 72, message = "{validation.password.size}")
    String newPassword
) {}

@Schema(description = "Account deletion")
record DeleteAccountRequest(
    @Schema(description = "Password for confirmation")
    @jakarta.validation.constraints.Size(max = AuthDtos.MAX_TYPED_PASSWORD, message = "{user.wrong.password}")
    String password
) {}

@Schema(description = "Notification settings")
record UpdateNotificationsRequest(
    @Schema(description = "Whether to enable email notifications") boolean enabled
) {}

@Schema(description = "Public visibility of this climber's ascents")
record UpdateAscentsVisibilityRequest(
    @Schema(description = "true = appear on the public recent-ascents list") boolean publicVisible,
    @Schema(description = "The climber states they are at least 16. Needed once, the first time they go public")
    @org.jspecify.annotations.Nullable Boolean ageConfirmed
) {}

@Schema(description = "Language change")
record UpdateLanguageRequest(
    @Schema(description = "Language code (pl, en, es)", example = "pl")
    @jakarta.validation.constraints.NotNull
    @jakarta.validation.constraints.Pattern(regexp = "pl|en|es")
    String language
) {}

@Schema(description = "Newsletter subscription")
record UpdateNewsletterRequest(
    @Schema(description = "Whether to subscribe to the newsletter") boolean subscribed
) {}
