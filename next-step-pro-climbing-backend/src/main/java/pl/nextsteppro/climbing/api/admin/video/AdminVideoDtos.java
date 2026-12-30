package pl.nextsteppro.climbing.api.admin.video;

import pl.nextsteppro.climbing.infrastructure.validation.HttpUrl;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

import java.time.Instant;
import java.util.UUID;

/**
 * Admin DTOs for video management
 */
public class AdminVideoDtos {

    public record VideoAdminDto(
            UUID id,
            String title,
            @Nullable String excerpt,
            @Nullable String content,
            String youtubeUrl,
            int displayOrder,
            boolean published,
            @Nullable Instant publishedAt,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record CreateVideoRequest(
            @NotBlank @Size(max = 500) String title,
            @Nullable @Size(max = 1000) String excerpt,
            @Nullable @Size(max = 100000) String content,
            @NotBlank @Size(max = 2048) @HttpUrl String youtubeUrl
    ) {}

    public record UpdateVideoRequest(
            @Nullable @Size(max = 500) String title,
            @Nullable @Size(max = 1000) String excerpt,
            @Nullable @Size(max = 100000) String content,
            @Nullable @Size(max = 2048) @HttpUrl String youtubeUrl
    ) {}
}
