package pl.nextsteppro.climbing.api.trainingcalendar;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pl.nextsteppro.climbing.domain.personaltraining.AttachmentKind;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingAttachment;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.util.Locale;
import java.util.UUID;

/**
 * Coach materials as bytes: uploading a file before it is attached to an entry, and streaming one
 * back to somebody allowed to see it. What a training's material LIST holds is part of saving the
 * training itself ({@link TrainingCalendarService}, via {@link AttachmentSupport}).
 *
 * <p>The folder these files live in is private (CLAUDE.md, File Storage): this class is the
 * ownership check that the public file controller deliberately does not have.
 */
@Service
@Transactional
public class TrainingMaterialService {

    private final AttachmentSupport attachments;
    private final AthleteAccess access;
    private final MessageService msg;

    public TrainingMaterialService(AttachmentSupport attachments, AthleteAccess access, MessageService msg) {
        this.attachments = attachments;
        this.access = access;
        this.msg = msg;
    }

    public AttachmentUploadResponse uploadMyAttachment(UUID userId, MultipartFile file) {
        access.requireAthlete(userId);
        return attachments.upload(file);
    }

    public AttachmentUploadResponse uploadAttachmentAsAdmin(MultipartFile file) {
        return attachments.upload(file);
    }

    /**
     * Streams a coach material (PDF/image) after checking who is asking. Two owners, two answers:
     * a training-owned file belongs to that athlete and to the coach; a TEMPLATE-owned file is the
     * coach's library, which an athlete never sees — and that must not come down to whether they
     * can guess an id.
     */
    @Transactional(readOnly = true)
    public CommentFileStream openMaterial(UUID viewerId, boolean viewerIsAdmin, UUID attachmentId) {
        TrainingAttachment attachment = attachments.requireAttachment(attachmentId);
        String filename = attachment.getFilename();
        if (attachment.getKind() != AttachmentKind.FILE || filename == null) {
            // A LINK has no bytes of ours to serve.
            throw new IllegalArgumentException(msg.get("training.attachment.not.found"));
        }

        if (attachment.getTraining() != null) {
            UUID trainingId = attachment.trainingId();
            if (!viewerIsAdmin) {
                access.requireAthlete(viewerId);
            }
            try {
                if (viewerIsAdmin) {
                    access.requireTrainingOfFlaggedAthlete(trainingId);
                } else {
                    access.requireOwnTraining(trainingId, viewerId);
                }
            } catch (IllegalArgumentException e) {
                // Same reply as a made-up id — see TrainingCommentService#requireReadableCommentFile.
                throw new IllegalArgumentException(msg.get("training.attachment.not.found"));
            }
        } else if (!viewerIsAdmin) {
            // Template-owned: coach's library only. Same message as not-found — an athlete should
            // not be able to tell an existing template file from a made-up id.
            throw new IllegalArgumentException(msg.get("training.attachment.not.found"));
        }

        if (!attachments.exists(filename)) {
            throw new IllegalArgumentException(msg.get("training.attachment.not.found"));
        }
        try {
            return new CommentFileStream(attachments.open(filename), attachments.sizeOf(filename),
                mimeTypeOf(attachment, filename), attachment.getOriginalName());
        } catch (java.io.IOException e) {
            throw new IllegalArgumentException(msg.get("training.attachment.not.found"));
        }
    }

    /** Older rows predate server-side type derivation, so fall back to the stored extension. */
    private static String mimeTypeOf(TrainingAttachment attachment, String filename) {
        String stored = attachment.getMimeType();
        if (stored != null && !stored.isBlank()) {
            return stored;
        }
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        return "image/jpeg";
    }
}
