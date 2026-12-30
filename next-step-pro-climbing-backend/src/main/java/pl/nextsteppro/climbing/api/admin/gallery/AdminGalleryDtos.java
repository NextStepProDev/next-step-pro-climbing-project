package pl.nextsteppro.climbing.api.admin.gallery;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Admin gallery DTOs with full details
 */
public class AdminGalleryDtos {

    // Album DTOs
    public record CreateAlbumRequest(
            @NotBlank @Size(max = 255) String name,
            @Nullable @Size(max = 5000) String description
    ) {}

    public record UpdateAlbumRequest(
            @Nullable @Size(max = 255) String name,
            @Nullable @Size(max = 5000) String description
    ) {}

    public record AlbumAdminDto(
            UUID id,
            String name,
            @Nullable String description,
            @Nullable String thumbnailUrl,
            @Nullable Float thumbnailFocalPointX,
            @Nullable Float thumbnailFocalPointY,
            long photoCount,
            int displayOrder,
            boolean published,
            @Nullable Instant publishedAt,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ReorderAlbumsRequest(
            @NotNull @Size(max = 1000) List<@NotNull UUID> orderedIds
    ) {}

    public record AlbumDetailAdminDto(
            UUID id,
            String name,
            @Nullable String description,
            @Nullable UUID thumbnailPhotoId,
            List<PhotoAdminDto> photos,
            Instant createdAt,
            Instant updatedAt
    ) {}

    // Photo DTOs
    public record PhotoAdminDto(
            UUID id,
            String filename,
            String url,
            @Nullable String caption,
            int displayOrder,
            @Nullable Float focalPointX,
            @Nullable Float focalPointY,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record SetThumbnailRequest(
            @NotNull UUID photoId
    ) {}

    public record UpdatePhotoRequest(
            @Nullable @Size(max = 1000) String caption,
            @Nullable Integer displayOrder,
            @Nullable Float focalPointX,
            @Nullable Float focalPointY
    ) {}

    public record UploadPhotoResponse(
            UUID id,
            String filename,
            String url
    ) {}

    /** An article whose gallery block shows the album; asked before the album is deleted. */
    public record AlbumArticleDto(
            UUID newsId,
            String title,
            String language,
            boolean published
    ) {}
}
