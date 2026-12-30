package pl.nextsteppro.climbing.api.admin.course;

import jakarta.validation.constraints.NotNull;
import pl.nextsteppro.climbing.infrastructure.validation.HttpUrl;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Admin DTOs for course management
 */
public class AdminCourseDtos {

    public record CourseAdminDto(
            UUID id,
            String title,
            @Nullable String price,
            @Nullable String thumbnailUrl,
            int displayOrder,
            boolean published,
            String language,
            UUID translationGroupId,
            @Nullable Instant publishedAt,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record CourseDetailAdminDto(
            UUID id,
            String title,
            @Nullable String price,
            @Nullable String thumbnailFilename,
            @Nullable String thumbnailUrl,
            @Nullable Float thumbnailFocalPointX,
            @Nullable Float thumbnailFocalPointY,
            boolean published,
            String language,
            UUID translationGroupId,
            @Nullable Instant publishedAt,
            List<ContentBlockAdminDto> blocks,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ContentBlockAdminDto(
            UUID id,
            String blockType,
            @Nullable String content,
            @Nullable String imageFilename,
            @Nullable String imageUrl,
            @Nullable String caption,
            int displayOrder
    ) {}

    // --- Requests ---

    public record CreateCourseRequest(
            @NotBlank @Size(max = 500) String title,
            @Nullable @Size(max = 255) String price,
            @Nullable @Size(max = 5) String language
    ) {}

    public record DuplicateAsTranslationRequest(
            @NotBlank @Size(max = 5) String targetLanguage
    ) {}

    public record UpdateCourseMetaRequest(
            @Nullable @Size(max = 500) String title,
            @Nullable @Size(max = 255) String price
    ) {}

    public record AddTextBlockRequest(
            @NotBlank @Size(max = 100000) String content
    ) {}

    public record UpdateTextBlockRequest(
            @NotBlank @Size(max = 100000) String content
    ) {}

    public record UpdateImageBlockRequest(
            @Nullable @Size(max = 1000) String caption
    ) {}

    public record AddImageBlockFromUrlRequest(
            @NotBlank @Size(max = 2048) @HttpUrl String imageUrl,
            @Nullable @Size(max = 1000) String caption
    ) {}

    public record SetThumbnailUrlRequest(
            @Size(max = 2048) @HttpUrl String thumbnailUrl
    ) {}

    public record MoveBlockRequest(
            String direction
    ) {}

    public record UpdateThumbnailFocalPointRequest(
            @Nullable Float focalPointX,
            @Nullable Float focalPointY
    ) {}

    public record ReorderCoursesRequest(
            @NotNull @Size(max = 1000) List<@NotNull UUID> orderedIds
    ) {}

    public record UploadBlockImageResponse(
            UUID blockId,
            String imageFilename,
            String imageUrl,
            int displayOrder
    ) {}

    public record SyncMediaResultDto(int blocksAdded) {}
}
