package pl.nextsteppro.climbing.api.admin;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Invitations live in {@link AdminInviteService}, and the slot form's create and edit paths in
 * {@link AdminService} reach them across beans, through Spring's transactional proxy. The unit
 * tests assemble both services by hand and cannot see that hop: a sync method the proxy does not
 * hand to the real bean would run on the proxy's empty fields, or drop the held seats silently.
 * This goes through the real beans, as the controller does.
 */
class AdminInviteWiringIntegrationTest extends BaseIntegrationTest {

    @PersistenceContext private EntityManager entityManager;
    @Autowired private AdminService adminService;
    @Autowired private AdminInviteService adminInviteService;
    @Autowired private ReservedSeatRepository reservedSeatRepository;

    private User admin;
    private User invitee;

    @BeforeEach
    void setUp() {
        admin = verifiedUser("wiring-admin@test.local", UserRole.ADMIN);
        invitee = verifiedUser("wiring-invitee@test.local", UserRole.USER);
    }

    @Test
    void shouldHoldAndReleaseInvitedSeatsThroughTheSlotForm() {
        UUID slotId = adminService.createTimeSlot(admin.getId(), new CreateTimeSlotRequest(
            LocalDate.now().plusDays(10), LocalTime.of(10, 0), LocalTime.of(12, 0), 4,
            null, null, false, false, List.of(invitee.getId()), null)).id();
        flushAndClear();

        assertEquals(List.of(invitee.getId()), adminInviteService.getSlotInvites(slotId).stream()
            .map(InvitedUserDto::userId).toList(), "creating with an invitee holds their seat");

        adminService.updateTimeSlot(admin.getId(), slotId,
            new UpdateTimeSlotRequest(null, null, null, null, null, null, null, false, List.of()));
        flushAndClear();

        assertEquals(0, reservedSeatRepository.findBySlotIdWithUser(slotId).size(),
            "an empty list releases every held seat");
    }

    private User verifiedUser(String email, UserRole role) {
        User user = new User(email, "Te", "St", "+48123123123", email.substring(0, email.indexOf('@')));
        user.setRole(role);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }
}
