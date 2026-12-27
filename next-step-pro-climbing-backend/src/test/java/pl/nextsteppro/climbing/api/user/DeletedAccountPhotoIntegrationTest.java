package pl.nextsteppro.climbing.api.user;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import pl.nextsteppro.climbing.api.admin.AdminUserService;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;
import pl.nextsteppro.climbing.infrastructure.storage.TestImages;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The profile photo is a public file, so whoever deletes the account, the photo has to go with it. */
class DeletedAccountPhotoIntegrationTest extends BaseIntegrationTest {

    @Autowired private UserService userService;
    @Autowired private AdminUserService adminUserService;
    @Autowired private FileStorageService storage;

    private User person;
    private String photo;

    @BeforeEach
    void setUp() throws IOException {
        // No password: an account from Google, so self-deletion asks for none
        person = userRepository.saveAndFlush(new User("photo@test.local", "Anna", "Nowak", "+48200000000", "photo"));
        userService.uploadAvatar(person.getId(),
            new MockMultipartFile("file", "me.jpg", "image/jpeg", TestImages.jpeg()));
        photo = person.getAvatarFilename();
        assertTrue(storage.exists(photo, "avatars"));
    }

    @Test
    void shouldRemoveThePhotoWhenAnAdminDeletesTheAccount() {
        User admin = new User("photo-admin@test.local", "Coach", "Admin", "+48100000000", "photoadmin");
        admin.setRole(UserRole.ADMIN);
        userRepository.saveAndFlush(admin);

        adminUserService.deleteUser(admin.getId(), person.getId());
        unlinkDeletedFiles();

        assertFalse(storage.exists(photo, "avatars"));
    }

    @Test
    void shouldRemoveThePhotoWhenThePersonDeletesTheAccount() {
        userService.deleteAccount(person.getId(), null);
        unlinkDeletedFiles();

        assertFalse(storage.exists(photo, "avatars"));
    }
}
