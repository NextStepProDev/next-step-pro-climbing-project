package pl.nextsteppro.climbing.domain;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

import static pl.nextsteppro.climbing.domain.AppTime.WARSAW;

public final class BookingTimeValidator {

    /**
     * How long before its start a term stops taking bookings (invitees excepted). One number for
     * both sides of the wire: the calendar used to keep its own copy to decide what it SHOWS,
     * while this class decides what is ACCEPTED, and the two could only agree by coincidence.
     */
    private static final int BOOKING_WINDOW_HOURS = 12;

    private BookingTimeValidator() {}

    public static boolean isWithinBookingWindow(LocalDate date, LocalTime time) {
        return isWithinBookingWindow(LocalDateTime.of(date, time), LocalDateTime.now(WARSAW));
    }

    /** Overload for callers that read "now" once for a whole calendar, and for tests. */
    public static boolean isWithinBookingWindow(LocalDateTime start, LocalDateTime nowWarsaw) {
        return start.isAfter(nowWarsaw.plusHours(BOOKING_WINDOW_HOURS));
    }

    public static boolean isPast(LocalDate date, LocalTime time) {
        return isPast(date, time, LocalDateTime.now(WARSAW));
    }

    /** Testable overload — "now" passed in explicitly. */
    public static boolean isPast(LocalDate date, LocalTime time, LocalDateTime nowWarsaw) {
        return LocalDateTime.of(date, time).isBefore(nowWarsaw);
    }

    /**
     * Whether a whole day is behind us — the date-level counterpart of {@link #isPast}, for entries
     * that carry no time at all (an all-day event has null start/end times).
     *
     * <p>Same line as {@code isPast} draws, just at day resolution: over means the LAST MINUTE has
     * passed, so a date that is still today has not passed. Notification decisions depend on this —
     * an event ending today is still an event people are going to.
     */
    public static boolean dayHasPassed(LocalDate date) {
        return dayHasPassed(date, LocalDate.now(WARSAW));
    }

    /** Testable overload — "today" passed in explicitly. */
    public static boolean dayHasPassed(LocalDate date, LocalDate todayWarsaw) {
        return date.isBefore(todayWarsaw);
    }
}
