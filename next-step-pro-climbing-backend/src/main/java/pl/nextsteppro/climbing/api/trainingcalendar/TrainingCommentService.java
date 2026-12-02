package pl.nextsteppro.climbing.api.trainingcalendar;

import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTraining;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingComment;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentFile;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentRepository;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.storage.FileUrls;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The private conversation between an athlete and the coach: under a plan entry, and under a
 * session the athlete booked in the public calendar (V97). Also the edit of one's own message and
 * the files attached to messages.
 *
 * <p>Every route ends in the same gates as the rest of the calendar ({@link AthleteAccess}); what
 * this class adds is resolving WHICH conversation a request is about. Unread counters for these
 * messages live with the calendar views in {@link TrainingCalendarService}, because they are read
 * together with the plan they decorate.
 */
@Service
@Transactional
public class TrainingCommentService {

    private final TrainingCommentRepository commentRepository;
    private final ReservationRepository reservationRepository;
    private final CommentFileSupport commentFiles;
    private final AthleteAccess access;
    private final MessageService msg;

    public TrainingCommentService(TrainingCommentRepository commentRepository,
                                  ReservationRepository reservationRepository,
                                  CommentFileSupport commentFiles,
                                  AthleteAccess access,
                                  MessageService msg) {
        this.commentRepository = commentRepository;
        this.reservationRepository = reservationRepository;
        this.commentFiles = commentFiles;
        this.access = access;
        this.msg = msg;
    }

    // ---------- athlete: thread under a plan entry ----------

    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getMyComments(UUID userId, UUID trainingId) {
        access.requireAthlete(userId);
        access.requireOwnTraining(trainingId, userId);
        return toCommentDtos(commentRepository.findThread(trainingId), userId, false);
    }

    public TrainingCommentDto addMyComment(UUID userId, UUID trainingId, String body) {
        User athlete = access.requireAthlete(userId);
        PersonalTraining training = access.requireOwnTraining(trainingId, userId);
        return addComment(CommentThread.of(training), athlete, false, body, userId, false);
    }

    public TrainingCommentDto addMyCommentWithFiles(UUID userId, UUID trainingId,
                                                    @Nullable String body, List<MultipartFile> files) {
        User athlete = access.requireAthlete(userId);
        PersonalTraining training = access.requireOwnTraining(trainingId, userId);
        return addCommentWithFiles(CommentThread.of(training), athlete, false, body, files, userId, false);
    }

    // ---------- athlete: thread under a session booked in the public calendar ----------

    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getMySessionComments(UUID userId, UUID reservationId) {
        CommentThread thread = requireSessionThread(reservationId, userId, false);
        return toCommentDtos(thread.read(commentRepository), userId, false);
    }

    public TrainingCommentDto addMySessionComment(UUID userId, UUID reservationId, String body) {
        CommentThread thread = requireSessionThread(reservationId, userId, false);
        return addComment(thread, thread.athlete(), false, body, userId, false);
    }

    public TrainingCommentDto addMySessionCommentWithFiles(UUID userId, UUID reservationId,
                                                           @Nullable String body, List<MultipartFile> files) {
        CommentThread thread = requireSessionThread(reservationId, userId, false);
        return addCommentWithFiles(thread, thread.athlete(), false, body, files, userId, false);
    }

    // ---------- coach; called via AdminTrainingCalendarService ----------

    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getCommentsAsAdmin(UUID adminId, UUID trainingId) {
        access.requireTrainingThreadAsCoach(trainingId);
        return toCommentDtos(commentRepository.findThread(trainingId), adminId, true);
    }

    public TrainingCommentDto addCommentAsAdmin(UUID adminId, UUID trainingId, String body) {
        PersonalTraining training = access.requireTrainingThreadAsCoach(trainingId);
        User admin = access.requireUser(adminId);
        return addComment(CommentThread.of(training), admin, true, body, adminId, true);
    }

    public TrainingCommentDto addCommentWithFilesAsAdmin(UUID adminId, UUID trainingId,
                                                         @Nullable String body, List<MultipartFile> files) {
        PersonalTraining training = access.requireTrainingThreadAsCoach(trainingId);
        User admin = access.requireUser(adminId);
        return addCommentWithFiles(CommentThread.of(training), admin, true, body, files, adminId, true);
    }

    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getSessionCommentsAsAdmin(UUID adminId, UUID reservationId) {
        CommentThread thread = requireSessionThread(reservationId, adminId, true);
        return toCommentDtos(thread.read(commentRepository), adminId, true);
    }

    public TrainingCommentDto addSessionCommentAsAdmin(UUID adminId, UUID reservationId, String body) {
        CommentThread thread = requireSessionThread(reservationId, adminId, true);
        return addComment(thread, access.requireUser(adminId), true, body, adminId, true);
    }

    public TrainingCommentDto addSessionCommentWithFilesAsAdmin(UUID adminId, UUID reservationId,
                                                                @Nullable String body, List<MultipartFile> files) {
        CommentThread thread = requireSessionThread(reservationId, adminId, true);
        return addCommentWithFiles(thread, access.requireUser(adminId), true, body, files, adminId, true);
    }

    // ---------- comment attachments, addressed by file id (either role) ----------

    /**
     * One entry point for both roles rather than a mirrored pair. The pair is the failure mode
     * CLAUDE.md records for the slot/event twins — a fix lands in one copy — and here the two
     * copies would be guarding access to other people's health data.
     */
    @Transactional(readOnly = true)
    public CommentFileStream openCommentFile(UUID viewerId, boolean viewerIsAdmin, UUID fileId) {
        TrainingCommentFile file = requireReadableCommentFile(viewerId, viewerIsAdmin, fileId);
        if (!commentFiles.exists(file.getFilename())) {
            // The row outlived its file (a failed unlink, an interrupted sweep). Same answer as a
            // missing row: there is nothing to show either way.
            throw new IllegalArgumentException(msg.get("training.comment.file.not.found"));
        }
        try {
            return new CommentFileStream(commentFiles.open(file.getFilename()),
                commentFiles.sizeOf(file.getFilename()), file.getMimeType(), file.getOriginalName());
        } catch (java.io.IOException e) {
            throw new IllegalArgumentException(msg.get("training.comment.file.not.found"));
        }
    }

    public void deleteCommentFile(UUID viewerId, boolean viewerIsAdmin, UUID fileId) {
        TrainingCommentFile file = requireCommentFile(viewerId, viewerIsAdmin, fileId, true);
        if (!CommentFileSupport.canDelete(file.getComment(), viewerId, viewerIsAdmin)) {
            throw new IllegalStateException(msg.get("training.comment.file.not.yours"));
        }
        commentFiles.deleteFile(file);
    }

    /**
     * Corrects the text of a message its author already sent. One entry point for both roles, for the
     * same reason as the file routes above.
     *
     * <p>Author only — deliberately NOT {@link CommentFileSupport#canDelete}, which lets the coach
     * reach anything in the thread. Removing what someone sent is moderation; rewriting it puts words
     * in their mouth, and this codebase draws that line everywhere else too (the coach never records
     * an athlete's weight or their ascents).
     */
    public TrainingCommentDto editComment(UUID viewerId, boolean viewerIsAdmin, UUID commentId, String body) {
        TrainingComment comment = requireEditableComment(viewerId, viewerIsAdmin, commentId);
        if (comment.getBody() == null) {
            // A message that is nothing but a photo has no words to correct. Growing one a caption
            // would change the shape of the message; the next thought is a new message — and it
            // should be, because new words deserve the unread mark that an edit gives the old ones.
            throw new IllegalStateException(msg.get("training.calendar.comment.text.only"));
        }
        String sanitized = TrainingComment.sanitizeBody(body);
        if (sanitized == null) {
            throw new IllegalArgumentException(msg.get("training.calendar.comment.empty"));
        }
        // Opening the field and saving it untouched must stay a no-op. Stamping it anyway would ring
        // the other side's badge and label the bubble "edited" over text nobody changed — the exact
        // false signal this whole feature is built to avoid.
        if (!sanitized.equals(comment.getBody())) {
            comment.edit(sanitized);
            commentRepository.save(comment);
        }
        return toCommentDto(comment, viewerId, viewerIsAdmin,
            commentFiles.dtosForComments(List.of(comment.getId()), viewerId, viewerIsAdmin)
                .getOrDefault(comment.getId(), List.of()));
    }

    // ---------- guards ----------

    /**
     * Same guard sequence as {@link #requireReadableCommentFile}, plus authorship.
     *
     * <p>The author comparison lives here and nowhere else, so there is no branch left in which one
     * could forget it — the reason the ascent log addresses rows as {@code findByIdAndAthleteId}.
     */
    private TrainingComment requireEditableComment(UUID viewerId, boolean viewerIsAdmin, UUID commentId) {
        TrainingComment comment = commentRepository.findById(commentId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("training.calendar.comment.not.found")));
        requireThreadAccess(comment.getAthlete(), viewerId, viewerIsAdmin,
            "training.calendar.comment.not.found", false);
        if (!comment.getAuthor().getId().equals(viewerId)) {
            throw new IllegalStateException(msg.get("training.calendar.comment.not.yours"));
        }
        requireSessionStillBooked(comment);
        return comment;
    }

    /**
     * The by-id twin of the confirmed check in {@link #requireSessionThread}. The thread routes are
     * addressed by reservation and close the moment it is cancelled — the thread is then neither
     * readable nor writable — but an edit is addressed by comment id and skipped that check, so a
     * cancelled athlete could still rewrite words under a session they no longer attend, and ring
     * the coach's badge from a thread neither side can open. Same predicate both ways: rebooking
     * reopens the thread, and with it the edit.
     */
    private void requireSessionStillBooked(TrainingComment comment) {
        if (comment.trainingId() != null) {
            return;
        }
        UUID athleteId = comment.athleteId();
        UUID slotId = comment.timeSlotId();
        UUID eventId = comment.eventId();
        boolean booked = slotId != null
            ? reservationRepository.existsByUserIdAndTimeSlotIdAndStatus(athleteId, slotId, ReservationStatus.CONFIRMED)
            : eventId != null && reservationRepository.existsConfirmedByUserIdAndEventId(athleteId, eventId);
        if (!booked) {
            throw new IllegalStateException(msg.get("training.calendar.reservation.not.confirmed"));
        }
    }

    /**
     * Reuses the very guards the rest of the calendar uses, rather than reading the athlete id off
     * the row and comparing it here. A bare {@code findById} would leave a former athlete's files
     * readable after un-flagging cleared their consent — the hole CLAUDE.md describes for the
     * by-id routes.
     */
    private TrainingCommentFile requireReadableCommentFile(UUID viewerId, boolean viewerIsAdmin, UUID fileId) {
        return requireCommentFile(viewerId, viewerIsAdmin, fileId, false);
    }

    private TrainingCommentFile requireCommentFile(UUID viewerId, boolean viewerIsAdmin, UUID fileId,
                                                   boolean forRemoval) {
        TrainingCommentFile file = commentFiles.requireFile(fileId);
        requireThreadAccess(file.getComment().getAthlete(), viewerId, viewerIsAdmin,
            "training.comment.file.not.found", forRemoval);
        return file;
    }

    /**
     * The by-id gate: may this viewer see into the conversation this row belongs to?
     *
     * <p>Asks the calendar OWNER, not the target, so one gate covers a plan entry and a booked
     * session alike — the alternative is a branch per target shape in every by-id route, and a
     * branch is how one of them ends up missing.
     *
     * <p>The flag is read off the already-loaded association rather than through a second findById,
     * for the reason {@link AthleteAccess#requireTrainingOfFlaggedAthlete} spells out: un-flagging
     * clears the athlete's consent, and a lookup that forgets the flag leaves an ex-athlete's thread
     * readable.
     *
     * <p>{@code requireAthlete}'s IllegalStateException (missing flag or consent) passes through:
     * that is about the caller's own account and says nothing about anyone else's data. Everything
     * else answers exactly as a made-up id would — a different reply is all it takes to enumerate.
     */
    private void requireThreadAccess(User athlete, UUID viewerId, boolean viewerIsAdmin, String notFoundKey,
                                     boolean forRemoval) {
        if (viewerIsAdmin) {
            if (!athlete.isAthlete()) {
                throw new IllegalArgumentException(msg.get(notFoundKey));
            }
            // Removal stays open without consent: deleting cannot disclose anything, and a gate
            // here would leave the coach's own uploads with no path out while consent is pending.
            if (!forRemoval) {
                access.requireCoachMayReadHealthData(athlete);
            }
            return;
        }
        access.requireAthlete(viewerId);
        if (!athlete.getId().equals(viewerId)) {
            throw new IllegalArgumentException(msg.get(notFoundKey));
        }
    }

    /**
     * Resolves a booking into the conversation that belongs to it, and authorises the caller.
     *
     * <p>The reservation is the address ON THE WIRE only. It is the one id carrying both halves of
     * the pair — who booked, and what they booked — while the thread itself is stored against the
     * slot or the event, exactly as money is. Storing it against the reservation would split a
     * multi-day course into one conversation per day (a booking lays down one row per day) and
     * would drop the whole history the moment somebody cancelled and booked again.
     *
     * <p>A booking on an event resolves to the EVENT, never to the per-day slot the first booking
     * lays down for it: those slots are bookkeeping nobody is shown, so a thread there would be a
     * second, invisible conversation about the same course. Same boundary the private note and the
     * settlement draw.
     *
     * <p>The confirmed check is not hygiene: without it a slot id plus a cancelled booking would be
     * enough to keep writing under a session the athlete no longer attends. Same predicate as
     * {@link TrainingCalendarService#rateReservation}, so both halves of what an athlete can say
     * about an attended session open and close together.
     */
    private CommentThread requireSessionThread(UUID reservationId, UUID viewerId, boolean viewerIsAdmin) {
        Reservation reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("training.calendar.reservation.not.found")));
        User athlete = reservation.getUser();

        if (viewerIsAdmin) {
            // Flag read off the loaded association, like requireTrainingOfFlaggedAthlete: un-flagging
            // clears consent, and a bare findById would leave an ex-athlete's threads writable.
            if (!athlete.isAthlete()) {
                throw new IllegalArgumentException(msg.get("training.calendar.athlete.not.found"));
            }
            access.requireCoachMayReadHealthData(athlete);
        } else {
            access.requireAthlete(viewerId);
            if (!athlete.getId().equals(viewerId)) {
                // Same reply as a made-up id — otherwise a guessed reservation id can be confirmed.
                throw new IllegalArgumentException(msg.get("training.calendar.reservation.not.found"));
            }
        }
        if (reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new IllegalStateException(msg.get("training.calendar.reservation.not.confirmed"));
        }

        TimeSlot slot = reservation.getTimeSlot();
        Event event = slot.getEvent();
        return event != null ? CommentThread.of(athlete, event) : CommentThread.of(athlete, slot);
    }

    // ---------- writing and mapping ----------

    private TrainingCommentDto addComment(CommentThread thread, User author, boolean authorIsAdmin,
                                          String body, UUID viewerId, boolean viewerIsAdmin) {
        String sanitized = TrainingComment.sanitizeBody(body);
        if (sanitized == null) {
            throw new IllegalArgumentException(msg.get("training.calendar.comment.empty"));
        }
        TrainingComment comment = commentRepository.save(
            thread.newMessage(author, authorIsAdmin, sanitized));
        return toCommentDto(comment, viewerId, viewerIsAdmin, List.of());
    }

    /**
     * Text is optional here and that is the point: a photo of a route is a whole message on its own.
     * "Neither text nor file" is still refused — the condition spans two tables, so it cannot be a
     * CHECK and has to be stated here.
     */
    private TrainingCommentDto addCommentWithFiles(CommentThread thread, User author, boolean authorIsAdmin,
                                                   @Nullable String body, List<MultipartFile> files,
                                                   UUID viewerId, boolean viewerIsAdmin) {
        String sanitized = TrainingComment.sanitizeBody(body);
        if (sanitized == null && files.isEmpty()) {
            throw new IllegalArgumentException(msg.get("training.calendar.comment.empty"));
        }
        TrainingComment comment = commentRepository.save(
            thread.newMessage(author, authorIsAdmin, sanitized));
        commentFiles.attach(comment, files);
        return toCommentDto(comment, viewerId, viewerIsAdmin,
            commentFiles.dtosForComments(List.of(comment.getId()), viewerId, viewerIsAdmin)
                .getOrDefault(comment.getId(), List.of()));
    }

    private List<TrainingCommentDto> toCommentDtos(List<TrainingComment> comments, UUID viewerId,
                                                   boolean viewerIsAdmin) {
        // One query for the whole thread's files, not one per bubble.
        Map<UUID, List<TrainingCommentFileDto>> filesByComment = commentFiles.dtosForComments(
            comments.stream().map(TrainingComment::getId).toList(), viewerId, viewerIsAdmin);
        return comments.stream()
            .map(c -> toCommentDto(c, viewerId, viewerIsAdmin,
                filesByComment.getOrDefault(c.getId(), List.of())))
            .toList();
    }

    private static TrainingCommentDto toCommentDto(TrainingComment c, UUID viewerId, boolean viewerIsAdmin,
                                                   List<TrainingCommentFileDto> files) {
        return new TrainingCommentDto(
            c.getId(),
            c.getBody(),
            c.isAuthorIsAdmin(),
            c.getAuthor().getFullName(),
            FileUrls.avatar(c.getAuthor().getAvatarFilename()),
            c.getCreatedAt(),
            c.getEditedAt(),
            c.getAuthor().getId().equals(viewerId),
            files
        );
    }
}
