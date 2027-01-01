package pl.nextsteppro.climbing.domain.user;

import jakarta.persistence.*;
import org.hibernate.annotations.DynamicUpdate;
import org.jspecify.annotations.Nullable;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * ⚠️ {@code @DynamicUpdate}: only the columns that changed are written. Saving a language preference
 * used to write back every column as it was read, so it could undo an attempt counted meanwhile by
 * {@code PasswordAttempts} or a marker set by a direct UPDATE.
 */
@Entity
@DynamicUpdate
@Table(name = "users")
public class User {

    // Account lockout policy
    private static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    private static final Duration LOCKOUT_DURATION = Duration.ofMinutes(15);

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "first_name", nullable = false)
    private String firstName;

    @Column(name = "last_name", nullable = false)
    private String lastName;

    @Column(nullable = false)
    private String phone;

    @Column(nullable = false)
    private String nickname;

    @Column(name = "avatar_filename")
    @Nullable
    private String avatarFilename;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private UserRole role = UserRole.USER;

    @Column(name = "oauth_provider")
    @Nullable
    private String oauthProvider;

    @Column(name = "oauth_id")
    @Nullable
    private String oauthId;

    @Column(name = "password_hash")
    @Nullable
    private String passwordHash;

    @Column(name = "email_verified", nullable = false)
    private boolean emailVerified = false;

    @Column(name = "email_verified_at")
    @Nullable
    private Instant emailVerifiedAt;

    @Column(name = "email_notifications_enabled", nullable = false)
    private boolean emailNotificationsEnabled = true;

    /**
     * Opt-in (V113): a content-free mail as soon as the team answers in the chat, instead of the
     * 48 h reminder. Only counts while {@link #emailNotificationsEnabled} is on - see
     * {@link #wantsChatReplyMail()}.
     */
    @Column(name = "chat_reply_mail", nullable = false)
    private boolean chatReplyMail = false;

    /**
     * Whether this climber's ascents appear on the public "recent ascents" list, by name.
     *
     * <p>Off until they choose it themselves (V116; before that everybody was listed by default).
     * One switch then removes every entry at once. Per-entry hiding is deliberately not offered:
     * visibility belongs to the author, and a hidden row that still counts in the statistics needs
     * explaining.
     */
    @Column(name = "ascents_public", nullable = false)
    private boolean ascentsPublic = false;

    /** Whether they have answered that question at all. While false, a new ascent asks it. */
    @Column(name = "ascents_visibility_chosen", nullable = false)
    private boolean ascentsVisibilityChosen = false;

    /** When they stated they are at least 16, which publishing requires. Null = never stated. */
    @Column(name = "ascents_age_confirmed_at")
    @Nullable
    private Instant ascentsAgeConfirmedAt;

    @Column(name = "newsletter_subscribed", nullable = false)
    private boolean newsletterSubscribed = false;

    @Column(name = "newsletter_choice_made", nullable = false)
    private boolean newsletterChoiceMade = false;

    @Column(name = "newsletter_subscribed_at")
    @Nullable
    private Instant newsletterSubscribedAt;

    /**
     * Stable, long-lived token behind the unsubscribe link in every newsletter. {@code updatable =
     * false} on purpose: it is the same value in every email we ever send, so every link we have
     * sent keeps working. Rotating it — which is what the previous hashed {@code auth_tokens} row
     * did on each send — invalidates every message already sitting in people's inboxes, and they
     * unsubscribe from whichever one they have open, rarely the newest.
     */
    @Column(name = "newsletter_unsubscribe_token", nullable = false, updatable = false)
    private UUID newsletterUnsubscribeToken = UUID.randomUUID();

    @Column(name = "preferred_language", nullable = false)
    private String preferredLanguage = "en";

    @Column(name = "failed_login_attempts", nullable = false)
    private int failedLoginAttempts = 0;

    @Column(name = "locked_until")
    @Nullable
    private Instant lockedUntil;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    // Coach-designated athlete: unlocks the personal training calendar.
    // Toggled by admin; switching off hides the calendar but keeps its data.
    @Column(name = "is_athlete", nullable = false)
    private boolean athlete = false;

    // When anybody on the team last opened this athlete's training calendar; null = never. Shared
    // by all admins. Written only by UserRepository#markCalendarSeenByTeam: saving a stale User
    // must not move it back.
    @Column(name = "calendar_seen_by_team_at", insertable = false, updatable = false)
    @Nullable
    private Instant calendarSeenByTeamAt;

    // Explicit consent to processing training-calendar data (GDPR art. 9(2)(a)): weigh-ins,
    // weight goals, RPE and post-session feedback. NULL = not given; the timestamp itself is
    // the required proof of consent. Cleared when the athlete flag is switched off.
    @Column(name = "training_consent_at")
    @Nullable
    private Instant trainingConsentAt;

    protected User() {}

    public User(String email, String firstName, String lastName, String phone, String nickname) {
        // Stored in one case, whichever path creates the account — see Emails.
        this.email = Emails.normalize(email);
        this.firstName = firstName;
        this.lastName = lastName;
        this.phone = phone;
        this.nickname = nickname;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = Instant.now();
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getFirstName() {
        return firstName;
    }

    public String getLastName() {
        return lastName;
    }

    public String getFullName() {
        return firstName + " " + lastName;
    }

    public void setFirstName(String firstName) {
        this.firstName = firstName;
    }

    public void setLastName(String lastName) {
        this.lastName = lastName;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getNickname() {
        return nickname;
    }

    public void setNickname(String nickname) {
        this.nickname = nickname;
    }

    @Nullable
    public String getAvatarFilename() {
        return avatarFilename;
    }

    public void setAvatarFilename(@Nullable String avatarFilename) {
        this.avatarFilename = avatarFilename;
    }

    public UserRole getRole() {
        return role;
    }

    public void setRole(UserRole role) {
        this.role = role;
    }

    @Nullable
    public String getOauthProvider() {
        return oauthProvider;
    }

    public void setOauthProvider(@Nullable String oauthProvider) {
        this.oauthProvider = oauthProvider;
    }

    @Nullable
    public String getOauthId() {
        return oauthId;
    }

    public void setOauthId(@Nullable String oauthId) {
        this.oauthId = oauthId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public @Nullable Instant getCalendarSeenByTeamAt() {
        return calendarSeenByTeamAt;
    }

    public boolean isAdmin() {
        return role == UserRole.ADMIN;
    }

    public boolean isAthlete() {
        return athlete;
    }

    public void setAthlete(boolean athlete) {
        this.athlete = athlete;
        // Losing the athlete status also drops the consent: coming back to the calendar months
        // later must be a fresh, conscious decision, not one inherited from a past arrangement.
        if (!athlete) {
            this.trainingConsentAt = null;
        }
    }

    @Nullable
    public Instant getTrainingConsentAt() {
        return trainingConsentAt;
    }

    public boolean hasTrainingConsent() {
        return trainingConsentAt != null;
    }

    /** Idempotent: re-confirming keeps the original proof-of-consent timestamp. */
    public void grantTrainingConsent() {
        if (trainingConsentAt == null) {
            trainingConsentAt = Instant.now();
        }
    }

    @Nullable
    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(@Nullable String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public boolean isEmailVerified() {
        return emailVerified;
    }

    public void setEmailVerified(boolean emailVerified) {
        this.emailVerified = emailVerified;
    }

    @Nullable
    public Instant getEmailVerifiedAt() {
        return emailVerifiedAt;
    }

    public void setEmailVerifiedAt(@Nullable Instant emailVerifiedAt) {
        this.emailVerifiedAt = emailVerifiedAt;
    }

    public void markEmailVerified() {
        this.emailVerified = true;
        this.emailVerifiedAt = Instant.now();
    }

    public boolean hasPassword() {
        return passwordHash != null;
    }

    public boolean isEmailNotificationsEnabled() {
        return emailNotificationsEnabled;
    }

    public void setEmailNotificationsEnabled(boolean emailNotificationsEnabled) {
        this.emailNotificationsEnabled = emailNotificationsEnabled;
    }

    /** The stored choice, shown in the settings whatever the main switch says. */
    public boolean isChatReplyMail() {
        return chatReplyMail;
    }

    public void setChatReplyMail(boolean chatReplyMail) {
        this.chatReplyMail = chatReplyMail;
    }

    /**
     * Whether a team answer in the chat mails this person right away. The main e-mail switch wins:
     * turning all notifications off must not leave one kind still coming.
     */
    public boolean wantsChatReplyMail() {
        return chatReplyMail && emailNotificationsEnabled;
    }

    public boolean isNewsletterSubscribed() {
        return newsletterSubscribed;
    }

    /** Both flags: an account created by a rolled-back release carries "public" nobody chose (V116). */
    public boolean isAscentsPublic() {
        return ascentsPublic && ascentsVisibilityChosen;
    }

    /** Any call is an answer, so it also settles the question a first ascent would ask. */
    public void setAscentsPublic(boolean ascentsPublic) {
        this.ascentsPublic = ascentsPublic;
        this.ascentsVisibilityChosen = true;
    }

    public boolean isAscentsVisibilityChosen() {
        return ascentsVisibilityChosen;
    }

    @Nullable
    public Instant getAscentsAgeConfirmedAt() {
        return ascentsAgeConfirmedAt;
    }

    /** Keeps the first statement: that is the date worth being able to show. */
    public void confirmAgeForPublicAscents(Instant at) {
        if (ascentsAgeConfirmedAt == null) ascentsAgeConfirmedAt = at;
    }

    /**
     * Whether an admin may read this person's climbing logbook — the whole rule, in one place,
     * because it is asked from two sides (the endpoint that serves the logbook and the user card
     * that decides whether to offer the tab) and a second copy would drift.
     *
     * <p>Two ways in, and they are not the same decision. A <b>designated athlete</b> qualifies
     * unconditionally: being coached 1:1 already is a decision somebody made, and the visibility
     * switch is aimed at the public list of strangers — letting it cut the coach off would break a
     * working relationship as a side effect of a setting pointed elsewhere. <b>Everyone else</b>
     * qualifies exactly while {@link #isAscentsPublic()} is on, so the switch that takes somebody
     * off the public list takes them off the admin's screen too.
     */
    public boolean isLogbookVisibleToCoach() {
        return athlete || ascentsPublic;
    }

    public void setNewsletterSubscribed(boolean newsletterSubscribed) {
        this.newsletterSubscribed = newsletterSubscribed;
    }

    public boolean isNewsletterChoiceMade() {
        return newsletterChoiceMade;
    }

    public void setNewsletterChoiceMade(boolean newsletterChoiceMade) {
        this.newsletterChoiceMade = newsletterChoiceMade;
    }

    @Nullable
    public Instant getNewsletterSubscribedAt() {
        return newsletterSubscribedAt;
    }

    public void setNewsletterSubscribedAt(@Nullable Instant newsletterSubscribedAt) {
        this.newsletterSubscribedAt = newsletterSubscribedAt;
    }

    /** No setter: the value is written once, at insert, and never rotated. */
    public UUID getNewsletterUnsubscribeToken() {
        return newsletterUnsubscribeToken;
    }

    public String getPreferredLanguage() {
        return preferredLanguage;
    }

    public void setPreferredLanguage(String preferredLanguage) {
        this.preferredLanguage = preferredLanguage;
    }

    // Account lockout methods
    public int getFailedLoginAttempts() {
        return failedLoginAttempts;
    }

    @Nullable
    public Instant getLockedUntil() {
        return lockedUntil;
    }

    public boolean isAccountLocked() {
        return lockedUntil != null && Instant.now().isBefore(lockedUntil);
    }

    public void incrementFailedLoginAttempts() {
        incrementFailedLoginAttempts(Instant.now());
    }

    // Package-private overload for deterministic testing (inject "now")
    void incrementFailedLoginAttempts(Instant now) {
        // If a previous lockout has already expired, start a fresh counting window.
        // Without this, the first wrong password after the lockout expires would push
        // the stale counter past the threshold and re-lock the account immediately.
        if (this.lockedUntil != null && now.isAfter(this.lockedUntil)) {
            this.failedLoginAttempts = 0;
            this.lockedUntil = null;
        }
        this.failedLoginAttempts++;
        // Lock account after too many failed attempts
        if (this.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
            this.lockedUntil = now.plus(LOCKOUT_DURATION);
        }
    }

    /** Undoes one counted attempt whose password was never compared, and the lock if that one set it. */
    public void takeBackLoginAttempt() {
        this.failedLoginAttempts = Math.max(0, this.failedLoginAttempts - 1);
        if (this.failedLoginAttempts < MAX_FAILED_LOGIN_ATTEMPTS) {
            this.lockedUntil = null;
        }
    }

    public long getRemainingLockoutMinutes() {
        if (lockedUntil == null) return 0;
        long seconds = Duration.between(Instant.now(), lockedUntil).getSeconds();
        if (seconds <= 0) return 0;
        return (seconds + 59) / 60;
    }

    public void resetFailedLoginAttempts() {
        this.failedLoginAttempts = 0;
        this.lockedUntil = null;
    }
}
