package pl.nextsteppro.climbing.api.trainingcalendar;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTraining;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTrainingRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.util.UUID;

/**
 * Every gate of the personal training calendar, in one place: who counts as an athlete, whose
 * consent is needed, and which training a viewer may reach.
 *
 * <p>One class, so that every service of the calendar — plan, threads, materials, goals, weight,
 * stats — asks the SAME question. A second copy of a guard is how one route ends up skipping it,
 * and here the routes guard other people's health data.
 *
 * <p>Two families of guards, and the difference between them is load-bearing:
 * <ul>
 *   <li>athlete side ({@link #requireAthlete}): flag AND the athlete's own consent;</li>
 *   <li>coach side ({@link #requireFlaggedAthlete}): flag only for the PLAN, plus
 *       {@link #requireCoachMayReadHealthData} for anything the athlete said about their body.</li>
 * </ul>
 */
@Service
@Transactional
public class AthleteAccess {

    private final UserRepository userRepository;
    private final PersonalTrainingRepository trainingRepository;
    private final MessageService msg;

    public AthleteAccess(UserRepository userRepository,
                         PersonalTrainingRepository trainingRepository,
                         MessageService msg) {
        this.userRepository = userRepository;
        this.trainingRepository = trainingRepository;
        this.msg = msg;
    }

    // ---------- athlete side ----------

    /**
     * The athlete-side gate: coach-set flag AND the athlete's own explicit consent to
     * training-calendar data processing (GDPR art. 9(2)(a) — see V76). Consent is checked here
     * rather than per endpoint so that anything added later is gated by default; the two
     * notification methods deliberately opt out via {@link #requireAthleteIgnoringConsent}.
     *
     * <p>Package-private on purpose: anything added next to the training calendar is behind
     * GDPR consent by default, and nothing outside this package can reach for a weaker check.
     */
    User requireAthlete(UUID userId) {
        User user = requireAthleteIgnoringConsent(userId);
        if (!user.hasTrainingConsent()) {
            throw new IllegalStateException(msg.get("training.calendar.consent.required"));
        }
        return user;
    }

    /**
     * Flag only, no consent check. For the unread-badge endpoints: they return a bare counter
     * (no calendar content), and they are polled from every page — gating them would spam the
     * athlete's browser with 409s while the consent screen is still on their table.
     */
    User requireAthleteIgnoringConsent(UUID userId) {
        User user = requireUser(userId);
        if (!user.isAthlete()) {
            throw new IllegalStateException(msg.get("training.calendar.not.athlete"));
        }
        return user;
    }

    /** An athlete reaching one of their own entries; somebody else's answers like a made-up id. */
    PersonalTraining requireOwnTraining(UUID trainingId, UUID userId) {
        PersonalTraining training = requireTraining(trainingId);
        if (!training.getAthlete().getId().equals(userId)) {
            // Same message as not-found: don't reveal other users' training ids
            throw new IllegalArgumentException(msg.get("training.calendar.not.found"));
        }
        return training;
    }

    // ---------- coach side ----------

    /**
     * The coach-side gate: the target must be a designated athlete.
     *
     * <p>Public, unlike {@link #requireAthlete}, because callers outside this package need it:
     * the private admin notes check it before a note lands on a training. Publishing this one does
     * not weaken the consent gate — {@code requireAthlete} stays package-private precisely so that
     * anything added next to the training calendar is behind GDPR consent by default.
     */
    public User requireFlaggedAthlete(UUID athleteId) {
        return userRepository.findById(athleteId)
            .filter(User::isAthlete)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("training.calendar.athlete.not.found")));
    }

    /**
     * The coach-side gate for HEALTH data: weight, RPE, feedback, the stats built from them, and the
     * conversation — on top of the flag, the athlete's own consent.
     *
     * <p>⚠️ The flag alone was the whole coach gate. Un-flagging clears consent ({@link User#setAthlete})
     * and the privacy policy promises that the calendar "stops being available" until it is given
     * again — but re-flagging opened everything to the coach at once, history included, before the
     * athlete had clicked anything. Owner's decision (2026-10-18): the PLAN stays workable before
     * consent (a new athlete's first weeks can be laid out), the health data does not.
     */
    public User requireConsentedAthleteForCoach(UUID athleteId) {
        User athlete = requireFlaggedAthlete(athleteId);
        requireCoachMayReadHealthData(athlete);
        return athlete;
    }

    /** Same check on an athlete already loaded through an association (no second findById). */
    void requireCoachMayReadHealthData(User athlete) {
        if (!athlete.hasTrainingConsent()) {
            throw new IllegalStateException(msg.get("training.calendar.coach.consent.pending"));
        }
    }

    /**
     * Coach path, addressing a training by ITS id rather than by athlete: the athlete flag must
     * still be checked here, or the guard is only as good as the route taken. Un-flagging clears
     * the athlete's consent ({@link User#setAthlete}), so without this an ex-athlete's calendar —
     * feedback and RPE included — stayed writable through the by-id routes while the by-athlete
     * ones correctly refused.
     *
     * <p>Reads the flag off the already-loaded association instead of a second findById.
     */
    PersonalTraining requireTrainingOfFlaggedAthlete(UUID trainingId) {
        PersonalTraining training = requireTraining(trainingId);
        if (!training.getAthlete().isAthlete()) {
            throw new IllegalArgumentException(msg.get("training.calendar.athlete.not.found"));
        }
        return training;
    }

    /** Coach reading or writing the conversation under one plan entry: flag + consent. */
    PersonalTraining requireTrainingThreadAsCoach(UUID trainingId) {
        PersonalTraining training = requireTrainingOfFlaggedAthlete(trainingId);
        requireCoachMayReadHealthData(training.getAthlete());
        return training;
    }

    // ---------- plain lookups ----------

    /**
     * No gate at all — for AdminTrainingCalendarService, which reads a title and a date for the
     * activity log after (or before) the gated call has done the checking.
     */
    PersonalTraining requireTraining(UUID trainingId) {
        return trainingRepository.findById(trainingId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("training.calendar.not.found")));
    }

    User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new IllegalArgumentException(msg.get("error.not.found.user")));
    }
}
