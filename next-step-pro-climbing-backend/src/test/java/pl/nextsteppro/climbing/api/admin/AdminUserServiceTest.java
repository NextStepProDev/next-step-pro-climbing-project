package pl.nextsteppro.climbing.api.admin;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.nextsteppro.climbing.api.activitylog.ActivityLogService;
import pl.nextsteppro.climbing.api.contact.ContactConversationErasure;
import pl.nextsteppro.climbing.api.reservation.UserSeatReleaseService;
import pl.nextsteppro.climbing.api.trainingcalendar.AttachmentSupport;
import pl.nextsteppro.climbing.api.trainingcalendar.CommentFileSupport;
import pl.nextsteppro.climbing.api.user.AccountErasure;
import pl.nextsteppro.climbing.domain.auth.AuthTokenRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.mail.AuthMailService;
import pl.nextsteppro.climbing.infrastructure.mail.MailService;
import pl.nextsteppro.climbing.infrastructure.security.JwtAuthenticationFilter;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The guards on the admin's hand on accounts: an unconfirmed account cannot be made an admin or
 * an athlete, and deleting an account releases its seats through the shared service before the
 * row goes. Moved with the methods out of {@code AdminServiceInviteSyncTest}.
 */
@ExtendWith(MockitoExtension.class)
class AdminUserServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private AuthTokenRepository authTokenRepository;
    @Mock private MailService mailService;
    @Mock private AuthMailService authMailService;
    @Mock private ActivityLogService activityLogService;
    @Mock private JwtAuthenticationFilter jwtAuthenticationFilter;
    @Mock private MessageService msg;
    @Mock private UserSeatReleaseService userSeatReleaseService;
    @Mock private CommentFileSupport commentFileSupport;
    @Mock private AttachmentSupport attachmentSupport;
    @Mock private ContactConversationErasure contactConversationErasure;
    @Mock private FileStorageService fileStorageService;

    private AdminUserService adminUserService;

    private UUID adminId;
    private User admin;
    private User unverifiedUser;

    @BeforeEach
    void setUp() {
        adminUserService = new AdminUserService(userRepository, authTokenRepository, mailService, authMailService,
            activityLogService, jwtAuthenticationFilter, msg,
            new AccountErasure(userSeatReleaseService, commentFileSupport, attachmentSupport,
                contactConversationErasure, fileStorageService, authTokenRepository, userRepository, jwtAuthenticationFilter));

        adminId = UUID.randomUUID();
        admin = new User("admin@example.com", "Admin", "User", "+48111111111", "admin");
        setId(admin, adminId);

        unverifiedUser = new User("unverified@example.com", "Never", "Confirmed", "+48555555555", "never");
        setId(unverifiedUser, UUID.randomUUID());
    }

    @Test
    void shouldRejectMakeAdminWhenAccountIsUnverified() {
        // Given
        when(userRepository.findById(unverifiedUser.getId())).thenReturn(Optional.of(unverifiedUser));
        when(msg.get("admin.user.unverified", unverifiedUser.getFullName())).thenReturn("unverified");

        // When & Then
        assertThrows(IllegalArgumentException.class, () ->
            adminUserService.makeAdmin(adminId, unverifiedUser.getId()));
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void shouldRejectGrantingAthleteFlagWhenAccountIsUnverified() {
        // Given
        when(userRepository.findById(unverifiedUser.getId())).thenReturn(Optional.of(unverifiedUser));
        when(msg.get("admin.user.unverified", unverifiedUser.getFullName())).thenReturn("unverified");

        // When & Then
        assertThrows(IllegalArgumentException.class, () ->
            adminUserService.setAthlete(adminId, unverifiedUser.getId(), true));
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void shouldAllowRevokingAthleteFlagFromUnverifiedAccount() {
        // Given: a flag granted before the guard existed — taking it back must stay possible,
        // or the guard would trap the very state it forbids
        unverifiedUser.setAthlete(true);
        when(userRepository.findById(unverifiedUser.getId())).thenReturn(Optional.of(unverifiedUser));
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));

        // When
        adminUserService.setAthlete(adminId, unverifiedUser.getId(), false);

        // Then
        verify(userRepository).save(unverifiedUser);
    }

    // ========== REGRESSION: admin-side account deletion ==========

    @Test
    void shouldReleaseSeatsAndNotifyWaitlistsWhenAdminDeletesUser() {
        // Given — the admin path used to cancel the reservations with a bare bulk UPDATE and stop
        // there: no waitlist was ever told, so a queue could sit idle on seats that had just been
        // freed. The self-service path (UserService.deleteAccount) always did this properly.
        UUID victimId = UUID.randomUUID();
        User victim = new User("victim@example.com", "Vic", "Tim", "+48222222222", "victim");
        setId(victim, victimId);

        when(userRepository.findById(victimId)).thenReturn(Optional.of(victim));
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));

        // When
        adminUserService.deleteUser(adminId, victimId);

        // Then
        verify(userSeatReleaseService).releaseSeatsAndNotifyWaitlists(victimId);
        verify(userRepository).delete(victim);
        verify(jwtAuthenticationFilter).evictUser(victimId);
    }

    @Test
    void shouldReleaseSeatsBeforeDeletingWhenAdminDeletesUser() {
        // Given — the reservations cascade away with the user, so the seats have to be released
        // and re-offered while the rows still exist.
        UUID victimId = UUID.randomUUID();
        User victim = new User("victim2@example.com", "Vic", "Tim", "+48333333333", "victim2");
        setId(victim, victimId);

        when(userRepository.findById(victimId)).thenReturn(Optional.of(victim));
        when(userRepository.findById(adminId)).thenReturn(Optional.of(admin));

        // When
        adminUserService.deleteUser(adminId, victimId);

        // Then
        var inOrder = inOrder(userSeatReleaseService, contactConversationErasure, userRepository);
        inOrder.verify(userSeatReleaseService).releaseSeatsAndNotifyWaitlists(victimId);
        // Twin of the self-deletion path: what they wrote signed out goes too, before the user row
        inOrder.verify(contactConversationErasure).eraseChatOf(victim);
        inOrder.verify(userRepository).delete(victim);
    }

    @Test
    void shouldRefuseToDeleteAnotherAdmin() {
        UUID otherAdminId = UUID.randomUUID();
        User otherAdmin = new User("admin2@example.com", "Other", "Admin", "+48444444444", "admin2");
        setId(otherAdmin, otherAdminId);
        otherAdmin.setRole(UserRole.ADMIN);

        when(userRepository.findById(otherAdminId)).thenReturn(Optional.of(otherAdmin));
        when(msg.get("admin.user.cannot.delete.admin")).thenReturn("Cannot delete an admin");

        assertThrows(IllegalStateException.class, () -> adminUserService.deleteUser(adminId, otherAdminId));
        verify(userSeatReleaseService, never()).releaseSeatsAndNotifyWaitlists(any());
        verify(userRepository, never()).delete(any(User.class));
    }

    private void setId(Object entity, UUID id) {
        try {
            var idField = entity.getClass().getDeclaredField("id");
            idField.setAccessible(true);
            idField.set(entity, id);
        } catch (Exception e) {
            throw new RuntimeException("Failed to set entity id", e);
        }
    }
}
