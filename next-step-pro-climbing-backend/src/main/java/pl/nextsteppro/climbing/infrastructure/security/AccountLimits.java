package pl.nextsteppro.climbing.infrastructure.security;

import org.springframework.stereotype.Component;

import java.time.Duration;

/** The limits of a single account, in one place. All sit far above what a person does. */
@Component
public class AccountLimits {

    static final int BOOKING_CHANGES_PER_HOUR = 20;
    static final int CHAT_FILES_PER_DAY = 60;
    static final int ASCENTS_PER_DAY = 50;

    private final AccountLimit bookingChanges =
        new AccountLimit(BOOKING_CHANGES_PER_HOUR, Duration.ofHours(1), "limit.booking.changes");
    private final AccountLimit chatFiles =
        new AccountLimit(CHAT_FILES_PER_DAY, Duration.ofDays(1), "limit.chat.files");
    private final AccountLimit ascents =
        new AccountLimit(ASCENTS_PER_DAY, Duration.ofDays(1), "limit.ascents");

    /**
     * Booking, joining a queue, proposing or asking to move a term: each one mails the team or the
     * queue. ⚠️ Cancelling is never refused. It needs a booking to exist, so limiting the bookings
     * already ends a book-and-cancel loop, and nobody may be kept in a term they cannot attend.
     */
    public AccountLimit bookingChanges() {
        return bookingChanges;
    }

    public AccountLimit chatFiles() {
        return chatFiles;
    }

    public AccountLimit ascents() {
        return ascents;
    }
}
