package pl.nextsteppro.climbing.api.trainingcalendar;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTrainingRepository;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingAttachmentRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;

import java.lang.reflect.Field;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Unit tests for TrainingMaterialService. Access to stored materials is exercised end to end in
 * PrivateMaterialAccessIntegrationTest; this covers the upload half.
 */
@ExtendWith(MockitoExtension.class)
class TrainingMaterialServiceTest {

    @Mock private TrainingAttachmentRepository attachmentRepository;
    @Mock private PersonalTrainingRepository trainingRepository;
    @Mock private UserRepository userRepository;
    @Mock private FileStorageService fileStorageService;
    @Mock private MessageService msg;

    private TrainingMaterialService service;
    private UUID athleteId;

    @BeforeEach
    void setUp() {
        AttachmentSupport attachmentSupport = new AttachmentSupport(attachmentRepository, fileStorageService, msg);
        AthleteAccess access = new AthleteAccess(userRepository, trainingRepository, msg);
        service = new TrainingMaterialService(attachmentSupport, access, msg);

        lenient().when(msg.get(anyString())).thenAnswer(inv -> inv.getArgument(0));

        athleteId = UUID.randomUUID();
        User athlete = new User("athlete@example.com", "Anna", "Wspinaczka", "+48123456789", "anna");
        athlete.setAthlete(true);
        athlete.grantTrainingConsent();
        setField(athlete, "id", athleteId);
        lenient().when(userRepository.findById(athleteId)).thenReturn(Optional.of(athlete));
    }

    @Test
    void shouldUploadDocumentAndReturnMetadata() throws Exception {
        // Given
        when(fileStorageService.storeDocument(any(), eq("training")))
            .thenReturn("66666666-6666-6666-6666-666666666666.pdf");
        MockMultipartFile file = new MockMultipartFile(
            "file", "Plan.pdf", "application/pdf", new byte[]{1, 2, 3});

        // When
        AttachmentUploadResponse res = service.uploadMyAttachment(athleteId, file);

        // Then
        assertEquals("66666666-6666-6666-6666-666666666666.pdf", res.filename());
        assertEquals("Plan.pdf", res.originalName());
        // No URL: the upload is two-phase, so the file has no address until it is saved onto a
        // training or template — and the filename alone stopped being an address in V80.
    }

    @Test
    void shouldRefuseAnUploadFromSomebodyWhoIsNotAnAthlete() {
        UUID strangerId = UUID.randomUUID();
        User stranger = new User("someone@example.com", "Ola", "Nowak", "+48111222333", "ola");
        setField(stranger, "id", strangerId);
        when(userRepository.findById(strangerId)).thenReturn(Optional.of(stranger));
        MockMultipartFile file = new MockMultipartFile(
            "file", "Plan.pdf", "application/pdf", new byte[]{1, 2, 3});

        // Bytes on disk are the expensive half of an upload, so the gate comes before storing
        assertThrows(IllegalStateException.class, () -> service.uploadMyAttachment(strangerId, file));
        verifyNoInteractions(fileStorageService);
    }

    private static void setField(Object target, String fieldName, Object value) {
        try {
            Field field = target.getClass().getDeclaredField(fieldName);
            field.setAccessible(true);
            field.set(target, value);
        } catch (ReflectiveOperationException e) {
            throw new RuntimeException(e);
        }
    }
}
