package pl.nextsteppro.climbing.api.admin.instructor;

import pl.nextsteppro.climbing.infrastructure.validation.HttpUrl;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;
import pl.nextsteppro.climbing.domain.instructor.InstructorType;

import java.time.Instant;
import java.util.UUID;

public class AdminInstructorDtos {

    public record CreateInstructorRequest(
            @NotBlank @Size(max = 100) String firstName,
            @NotBlank @Size(max = 100) String lastName,
            @Nullable @Size(max = 20000) String bio,
            @Nullable @Size(max = 5000) String certifications,
            @Nullable InstructorType memberType,
            @Nullable @Size(max = 2048) @HttpUrl String profile8aUrl,
            @Nullable @Size(max = 5) String language
    ) {}

    public record UpdateInstructorRequest(
            @Nullable @Size(max = 100) String firstName,
            @Nullable @Size(max = 100) String lastName,
            @Nullable @Size(max = 20000) String bio,
            @Nullable @Size(max = 5000) String certifications,
            @Nullable Boolean active,
            @Nullable Integer displayOrder,
            @Nullable Float focalPointX,
            @Nullable Float focalPointY,
            @Nullable InstructorType memberType,
            @Nullable @Size(max = 2048) @HttpUrl String profile8aUrl
    ) {}

    public record DuplicateAsTranslationRequest(
            @NotBlank @Size(max = 5) String targetLanguage
    ) {}

    public record SetBadgeRequest(@Nullable @Size(max = 2048) @HttpUrl String badgeUrl) {}

    public record SetPhotoUrlRequest(@Nullable @Size(max = 2048) @HttpUrl String photoUrl) {}

    public record SyncMediaResultDto(int updatedCount) {}

    public record InstructorAdminDto(
            UUID id,
            String firstName,
            String lastName,
            @Nullable String photoFilename,
            @Nullable String photoUrl,
            @Nullable Float focalPointX,
            @Nullable Float focalPointY,
            @Nullable String bio,
            @Nullable String certifications,
            @Nullable String badgeUrl,
            InstructorType memberType,
            @Nullable String profile8aUrl,
            int displayOrder,
            boolean active,
            Instant createdAt,
            Instant updatedAt,
            String language,
            UUID translationGroupId
    ) {}
}
