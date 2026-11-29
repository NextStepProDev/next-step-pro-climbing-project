package pl.nextsteppro.climbing.domain.reservation;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Reservation Entity Tests")
class ReservationTest {

    @Test
    @DisplayName("should return null when sanitizing blank or null comment")
    void shouldReturnNullWhenSanitizingBlankOrNullComment() {
        assertNull(Reservation.sanitizeComment(null));
        assertNull(Reservation.sanitizeComment(""));
        assertNull(Reservation.sanitizeComment("   "));
    }

    @Test
    @DisplayName("should preserve Polish and Spanish accented characters")
    void shouldPreserveAccentedCharacters() {
        String comment = "Czy jest możliwość treningu dla dwóch osób? ñ á é í ó ú";

        String sanitized = Reservation.sanitizeComment(comment);

        // Accented letters must survive untouched (no &oacute;-style entities)
        assertEquals(comment, sanitized);
        assertFalse(sanitized.contains("&oacute;"), "ó must not be turned into an HTML entity");
    }

    @Test
    @DisplayName("should escape dangerous HTML characters to prevent XSS")
    void shouldEscapeDangerousHtmlCharacters() {
        String sanitized = Reservation.sanitizeComment("<script>alert('x')</script> & \"quotes\"");

        assertNotNull(sanitized);
        assertFalse(sanitized.contains("<script>"));
        assertTrue(sanitized.contains("&lt;script&gt;"));
        assertTrue(sanitized.contains("&amp;"));
        assertTrue(sanitized.contains("&quot;"));
    }

    @Test
    @DisplayName("should truncate sanitized comment to 500 characters")
    void shouldTruncateLongComment() {
        String longComment = "a".repeat(600);

        String sanitized = Reservation.sanitizeComment(longComment);

        assertNotNull(sanitized);
        assertEquals(500, sanitized.length());
    }

    @Test
    @DisplayName("should take back a cancelled row as the new booking, forgetting the old one")
    void shouldForgetTheCancelledBookingWhenTakenAgain() {
        Reservation reservation = booking();
        reservation.setParticipants(3);
        reservation.setComment("Dojadę z kolegą");
        reservation.setCreatedByAdmin(true);
        reservation.cancel();

        Instant before = Instant.now();
        reservation.reactivate(1, null, false);

        assertTrue(reservation.isConfirmed());
        assertEquals(1, reservation.getParticipants(), "a waitlist seat is one seat, whatever the old group was");
        assertNull(reservation.getComment(), "the old booking's note must not follow the new one");
        assertFalse(reservation.isCreatedByAdmin(), "who made the new booking, not the first one");
        assertFalse(reservation.getCreatedAt().isBefore(before), "dated by the new booking, for the admin's dot");
    }

    @Test
    @DisplayName("should refuse to take back a row that is not cancelled")
    void shouldRefuseToReactivateAConfirmedRow() {
        Reservation reservation = booking();

        assertThrows(IllegalStateException.class, () -> reservation.reactivate(1, null, false));
    }

    private static Reservation booking() {
        return new Reservation(
            new User("a@example.com", "A", "B", "+48123456789", "ab"),
            new TimeSlot(LocalDate.of(2030, 6, 10), LocalTime.of(10, 0), LocalTime.of(12, 0), 6));
    }
}
