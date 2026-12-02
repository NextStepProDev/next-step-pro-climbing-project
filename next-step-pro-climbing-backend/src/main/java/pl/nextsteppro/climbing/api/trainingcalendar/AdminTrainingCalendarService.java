package pl.nextsteppro.climbing.api.trainingcalendar;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.api.NotFound;
import pl.nextsteppro.climbing.api.activitylog.ActivityLogService;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTraining;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Coach (admin) side of the personal training calendar: thin wrapper over
 * {@link TrainingCalendarService}, {@link TrainingCommentService} and {@link TrainingMaterialService}
 * adding activity logging for coach mutations.
 * Lives in this package (not api/admin/*) to share the package-private DTOs.
 */
@Service
@Transactional
public class AdminTrainingCalendarService {

    private final TrainingCalendarService core;
    private final TrainingCommentService comments;
    private final TrainingMaterialService materials;
    private final AthleteAccess access;
    private final TrainingStatsService statsService;
    private final AthleteGoalService goalService;
    private final AttachmentSupport attachments;
    private final ActivityLogService activityLogService;
    private final UserRepository userRepository;

    public AdminTrainingCalendarService(TrainingCalendarService core,
                                        TrainingCommentService comments,
                                        TrainingMaterialService materials,
                                        AthleteAccess access,
                                        TrainingStatsService statsService,
                                        AthleteGoalService goalService,
                                        AttachmentSupport attachments,
                                        ActivityLogService activityLogService,
                                        UserRepository userRepository) {
        this.core = core;
        this.comments = comments;
        this.materials = materials;
        this.access = access;
        this.statsService = statsService;
        this.goalService = goalService;
        this.attachments = attachments;
        this.activityLogService = activityLogService;
        this.userRepository = userRepository;
    }

    // ---------- materials management (central cleanup view) ----------

    @Transactional(readOnly = true)
    public List<MaterialDto> listMaterials() {
        return attachments.listMaterials();
    }

    public void deleteMaterial(UUID attachmentId) {
        attachments.deleteMaterial(attachmentId);
    }

    @Transactional(readOnly = true)
    public List<AthleteSummaryDto> getAthleteSummaries(UUID adminId) {
        return core.getAthleteSummaries(adminId);
    }

    @Transactional(readOnly = true)
    public CalendarRangeDto getRangeForAthlete(UUID adminId, UUID athleteId, LocalDate from, LocalDate to) {
        return core.getRangeForAthlete(adminId, athleteId, from, to);
    }

    @Transactional(readOnly = true)
    public AthleteStatsDto getStatsForAthlete(UUID athleteId) {
        return statsService.getStatsForAthlete(athleteId);
    }

    public PersonalTrainingDto createForAthlete(UUID adminId, UUID athleteId, CreatePersonalTrainingRequest request) {
        PersonalTrainingDto dto = core.createForAthlete(athleteId, request);
        activityLogService.logAdminTrainingCreated(admin(adminId), athlete(athleteId), describe(dto.title(), dto.date()));
        return dto;
    }

    public PersonalTrainingDto update(UUID adminId, UUID trainingId, CreatePersonalTrainingRequest request) {
        PersonalTrainingDto dto = core.updateAsAdmin(trainingId, request);
        UUID athleteId = access.requireTraining(trainingId).getAthlete().getId();
        activityLogService.logAdminTrainingUpdated(admin(adminId), athlete(athleteId), describe(dto.title(), dto.date()));
        return dto;
    }

    public void delete(UUID adminId, UUID trainingId) {
        PersonalTraining training = access.requireTraining(trainingId);
        UUID athleteId = training.getAthlete().getId();
        String description = describe(training.getTitle(), training.getTrainingDate());
        core.deleteAsAdmin(trainingId);
        activityLogService.logAdminTrainingDeleted(admin(adminId), athlete(athleteId), description);
    }

    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getComments(UUID adminId, UUID trainingId) {
        return comments.getCommentsAsAdmin(adminId, trainingId);
    }

    public TrainingCommentDto addComment(UUID adminId, UUID trainingId, String body) {
        // Comments are their own record (the thread) — not activity-logged
        return comments.addCommentAsAdmin(adminId, trainingId, body);
    }

    public TrainingCommentDto addCommentWithFiles(UUID adminId, UUID trainingId,
                                                  @org.jspecify.annotations.Nullable String body,
                                                  List<org.springframework.web.multipart.MultipartFile> files) {
        return comments.addCommentWithFilesAsAdmin(adminId, trainingId, body, files);
    }

    /**
     * The same three, for a session the athlete booked in the public calendar. Addressed by the
     * booking, which is the only id naming both the person and the session — see the guard in
     * {@code TrainingCommentService#requireSessionThread}.
     */
    @Transactional(readOnly = true)
    public List<TrainingCommentDto> getSessionComments(UUID adminId, UUID reservationId) {
        return comments.getSessionCommentsAsAdmin(adminId, reservationId);
    }

    public TrainingCommentDto addSessionComment(UUID adminId, UUID reservationId, String body) {
        return comments.addSessionCommentAsAdmin(adminId, reservationId, body);
    }

    public TrainingCommentDto addSessionCommentWithFiles(UUID adminId, UUID reservationId,
                                                         @org.jspecify.annotations.Nullable String body,
                                                         List<org.springframework.web.multipart.MultipartFile> files) {
        return comments.addSessionCommentWithFilesAsAdmin(adminId, reservationId, body, files);
    }

    public void markSeen(UUID adminId, UUID athleteId) {
        core.markCoachSeen(adminId, athleteId);
    }

    public AttachmentUploadResponse uploadAttachment(org.springframework.web.multipart.MultipartFile file) {
        return materials.uploadAttachmentAsAdmin(file);
    }

    // ---------- athlete goals ----------

    @Transactional(readOnly = true)
    public GoalsDto getGoals(UUID athleteId) {
        return goalService.getGoalsForAthlete(athleteId);
    }

    public AthleteGoalDto createGoal(UUID adminId, UUID athleteId, SaveGoalRequest request) {
        AthleteGoalDto dto = goalService.createGoal(athleteId, request);
        activityLogService.logAdminGoalCreated(admin(adminId), athlete(athleteId), describeGoal(dto));
        return dto;
    }

    public AthleteGoalDto updateGoal(UUID adminId, UUID goalId, SaveGoalRequest request) {
        UUID athleteId = goalService.requireGoal(goalId).getAthlete().getId();
        AthleteGoalDto dto = goalService.updateGoal(goalId, request);
        activityLogService.logAdminGoalUpdated(admin(adminId), athlete(athleteId), describeGoal(dto));
        return dto;
    }

    public void deleteGoal(UUID adminId, UUID goalId) {
        var goal = goalService.requireGoal(goalId);
        UUID athleteId = goal.getAthlete().getId();
        String description = describe(goal.getContent(), goal.getTargetDate());
        goalService.deleteGoal(goalId);
        activityLogService.logAdminGoalDeleted(admin(adminId), athlete(athleteId), description);
    }

    public AthleteGoalDto achieveGoal(UUID adminId, UUID goalId, AchieveGoalRequest request) {
        UUID athleteId = goalService.requireGoal(goalId).getAthlete().getId();
        AthleteGoalDto dto = goalService.achieveGoal(goalId, request.achievedDate());
        activityLogService.logAdminGoalAchieved(admin(adminId), athlete(athleteId), describeGoal(dto));
        return dto;
    }

    /**
     * Undo of an AUTOMATIC weight-goal closure. Only this one is logged — the closures
     * themselves have no human actor, so the audit trail for those is the goal's own
     * achievedAutomatically flag rather than an activity entry.
     */
    public AthleteGoalDto reopenGoal(UUID adminId, UUID goalId) {
        // Read the athlete BEFORE the mutation — the goal is detached from nothing, but the
        // description must reflect the same athlete either way
        UUID athleteId = goalService.requireGoal(goalId).getAthlete().getId();
        AthleteGoalDto dto = goalService.reopenGoal(goalId);
        activityLogService.logAdminGoalReopened(admin(adminId), athlete(athleteId), describeGoal(dto));
        return dto;
    }

    private String describeGoal(AthleteGoalDto dto) {
        return describe(dto.content(), dto.targetDate());
    }

    private User admin(UUID adminId) {
        return userRepository.findById(adminId).orElseThrow(NotFound.user());
    }

    // A reference, not a load: the athlete was just validated by the operation itself, and the log
    // only needs the FK.
    private User athlete(UUID athleteId) {
        return userRepository.getReferenceById(athleteId);
    }

    // Context only — the athlete travels as the entry's subject, so deleting their account erases
    // who this was about (ActivityLog.subject). Never put their name or e-mail back in here.
    private String describe(String title, LocalDate date) {
        return date + " " + title;
    }
}
