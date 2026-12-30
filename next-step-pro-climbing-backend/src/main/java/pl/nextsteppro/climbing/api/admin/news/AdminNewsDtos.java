package pl.nextsteppro.climbing.api.admin.news;

import pl.nextsteppro.climbing.infrastructure.validation.HttpUrl;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Admin DTOs for news management
 */
public class AdminNewsDtos {

    public record NewsAdminDto(
            UUID id,
            String title,
            @Nullable String excerpt,
            @Nullable String thumbnailUrl,
            boolean published,
            @Nullable Instant publishedAt,
            String language,
            UUID translationGroupId,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record NewsDetailAdminDto(
            UUID id,
            String title,
            @Nullable String excerpt,
            @Nullable String thumbnailFilename,
            @Nullable String thumbnailUrl,
            @Nullable Float thumbnailFocalPointX,
            @Nullable Float thumbnailFocalPointY,
            boolean published,
            @Nullable Instant publishedAt,
            String language,
            UUID translationGroupId,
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
            @Nullable UUID albumId,
            int displayOrder
    ) {}

    // --- Requests ---

    public record CreateNewsRequest(
            @NotBlank @Size(max = 500) String title,
            @Nullable @Size(max = 1000) String excerpt,
            @Nullable @Size(max = 5) String language
    ) {}

    public record UpdateNewsMetaRequest(
            @Nullable @Size(max = 500) String title,
            @Nullable @Size(max = 1000) String excerpt
    ) {}

    public record DuplicateAsTranslationRequest(
            @NotBlank @Size(max = 5) String targetLanguage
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

    public record AddVideoEmbedBlockRequest(
            @NotBlank @Size(max = 2048) String url
    ) {}

    public record UpdateVideoEmbedBlockRequest(
            @NotBlank @Size(max = 2048) String url
    ) {}

    /** Adding and editing a gallery block take the same body: the album and an optional caption. */
    public record GalleryBlockRequest(
            @jakarta.validation.constraints.NotNull UUID albumId,
            @Nullable @Size(max = 1000) String caption
    ) {}

    public record UpdatePublishedAtRequest(
            @jakarta.validation.constraints.NotNull Instant publishedAt
    ) {}

    public record MoveBlockRequest(
            String direction
    ) {}

    public record UploadBlockImageResponse(
            UUID blockId,
            String imageFilename,
            String imageUrl,
            int displayOrder
    ) {}

    public record UpdateThumbnailFocalPointRequest(
            @Nullable Float focalPointX,
            @Nullable Float focalPointY
    ) {}

    public record AdminNewsPageDto(
            java.util.List<NewsAdminDto> content,
            int page,
            int size,
            long totalElements,
            boolean hasNext
    ) {}

    public record NewsletterSentDto(int subscriberCount) {}

    public record SyncMediaResultDto(int blocksAdded) {}
}
