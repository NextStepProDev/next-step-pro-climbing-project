package pl.nextsteppro.climbing.domain.teamseen;

/** One marker per tab that clears it: opening Reservations must not swallow a new account. */
public enum TeamSeenTopic {
    /** New reservations and waitlist joins; cleared by the Reservations tab. */
    RESERVATIONS,
    /** Newly confirmed accounts; cleared by the Users list. */
    USERS
}
