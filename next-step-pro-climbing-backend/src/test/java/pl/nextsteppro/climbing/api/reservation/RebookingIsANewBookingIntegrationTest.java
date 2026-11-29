package pl.nextsteppro.climbing.api.reservation;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Cancelling and booking again reuses the row — (user, slot) is unique — and the reused row must
 * read as the new booking it is. It kept its first {@code created_at}, so the admin's "new
 * reservations" dot, which counts by that column, never lit for somebody who came back.
 */
class RebookingIsANewBookingIntegrationTest extends BaseIntegrationTest {

    @Autowired private ReservationService reservationService;
    @PersistenceContext private EntityManager entityManager;

    @Test
    void shouldLightTheNewReservationsDotWhenSomebodyBooksAgainAfterCancelling() {
        User client = userRepository.save(verifiedUser("rebook-" + UUID.randomUUID() + "@example.com"));
        TimeSlot slot = timeSlotRepository.save(
            new TimeSlot(LocalDate.now().plusDays(7), LocalTime.of(10, 0), LocalTime.of(12, 0), 6));

        UUID reservationId = reservationService.createReservation(slot.getId(), client.getId(), null, 1).reservationId();
        // The first booking happened an hour ago and the admin has read the panel since.
        backdate(reservationId, Instant.now().minus(1, ChronoUnit.HOURS));
        Instant adminSeenAt = Instant.now().minus(1, ChronoUnit.MINUTES);
        int dotBefore = reservationRepository.countConfirmedCreatedAfter(adminSeenAt);

        reservationService.cancelReservation(reservationId, client.getId());
        reservationService.createReservation(slot.getId(), client.getId(), null, 2);
        entityManager.flush();
        entityManager.clear();

        Reservation rebooked = reservationRepository.findById(reservationId).orElseThrow();
        assertEquals(reservationId, rebooked.getId(), "booking again reuses the row");
        assertTrue(rebooked.getCreatedAt().isAfter(adminSeenAt), "the reused row is dated by the new booking");
        assertEquals(dotBefore + 1, reservationRepository.countConfirmedCreatedAfter(adminSeenAt),
            "the admin's dot counts the new booking");
    }

    private void backdate(UUID reservationId, Instant when) {
        entityManager.flush();
        entityManager.createNativeQuery("UPDATE reservations SET created_at = :when WHERE id = :id")
            .setParameter("when", when)
            .setParameter("id", reservationId)
            .executeUpdate();
        entityManager.clear();
    }

    private static User verifiedUser(String email) {
        User user = new User(email, "Ola", "Wrócona", "+48123456789", email.substring(0, 12));
        user.setRole(UserRole.USER);
        user.setEmailVerified(true);
        return user;
    }
}
