package pl.nextsteppro.climbing.api.trainingcalendar;

import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTraining;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTrainingRepository;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingComment;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentFileRepository;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentRepository;
import pl.nextsteppro.climbing.domain.reservation.Reservation;
import pl.nextsteppro.climbing.domain.reservation.ReservationRepository;
import pl.nextsteppro.climbing.domain.reservation.ReservationStatus;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;
import pl.nextsteppro.climbing.infrastructure.storage.FileStorageService;

import java.lang.reflect.Field;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Unit tests for TrainingCommentService.
 * Verifies: escaping, the author-only edit, answering foreign ids as made-up ones, and where a
 * thread under a booked session is stored (slot or event, never the reservation).
 */
@ExtendWith(MockitoExtension.class)
class TrainingCommentServiceTest {

    @Mock private PersonalTrainingRepository trainingRepository;
    @Mock private TrainingCommentRepository commentRepository;
    @Mock private TrainingCommentFileRepository commentFileRepository;
    @Mock private ReservationRepository reservationRepository;
    @Mock private UserRepository userRepository;
    @Mock private FileStorageService fileStorageService;
    @Mock private MessageService msg;

    private TrainingCommentService service;

    private UUID athleteId;
    private User athlete;

    @BeforeEach
    void setUp() {
        CommentFileSupport commentFileSupport = new CommentFileSupport(
            commentFileRepository, commentRepository, fileStorageService, msg);
        AthleteAccess access = new AthleteAccess(userRepository, trainingRepository, msg);
        service = new TrainingCommentService(commentRepository, reservationRepository, commentFileSupport, access, msg);

        lenient().when(msg.get(anyString())).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(msg.get(anyString(), any())).thenAnswer(inv -> inv.getArgument(0));

        athleteId = UUID.randomUUID();
        athlete = buildAthlete(athleteId);
        lenient().when(userRepository.findById(athleteId)).thenReturn(Optional.of(athlete));
    }

    // ========== thread under a plan entry ==========

    @Test
    void shouldEscapeHtmlWhenAddingComment() {
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, false);
        when(trainingRepository.findById(trainingId)).thenReturn(Optional.of(training));
        when(commentRepository.save(any())).thenAnswer(inv -> {
            TrainingComment c = inv.getArgument(0);
            setField(c, "createdAt", Instant.now());
            return c;
        });

        TrainingCommentDto dto = service.addMyComment(athleteId, trainingId, "<script>alert(1)</script> zwisy");

        assertEquals("&lt;script&gt;alert(1)&lt;/script&gt; zwisy", dto.body());
        assertFalse(dto.authorIsAdmin());
        assertTrue(dto.mine());
    }

    @Test
    void shouldRejectBlankComment() {
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, false);
        when(trainingRepository.findById(trainingId)).thenReturn(Optional.of(training));

        assertThrows(IllegalArgumentException.class, () -> service.addMyComment(athleteId, trainingId, "   "));
        verify(commentRepository, never()).save(any());
    }

    @Test
    void shouldRejectCommentAccessToForeignTraining() {
        UUID trainingId = UUID.randomUUID();
        PersonalTraining foreign = buildTraining(buildAthlete(UUID.randomUUID()), false);
        when(trainingRepository.findById(trainingId)).thenReturn(Optional.of(foreign));

        assertThrows(IllegalArgumentException.class, () -> service.getMyComments(athleteId, trainingId));
        assertThrows(IllegalArgumentException.class, () -> service.addMyComment(athleteId, trainingId, "hej"));
    }

    @Test
    void shouldRefuseCoachCommentWhenAthleteIsNoLongerFlagged() {
        UUID trainingId = UUID.randomUUID();
        athlete.setAthlete(false);
        when(trainingRepository.findById(trainingId)).thenReturn(Optional.of(buildTraining(athlete, true)));

        assertThrows(IllegalArgumentException.class,
            () -> service.addCommentAsAdmin(UUID.randomUUID(), trainingId, "Cześć"));
        verify(commentRepository, never()).save(any());
    }

    // ========== editing a message ==========

    @Test
    void shouldEscapeHtmlWhenEditingComment() {
        UUID commentId = UUID.randomUUID();
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, false);
        setField(training, "id", trainingId);
        TrainingComment comment = buildComment(commentId, training, athlete, false, "Zrób 3x10");
        when(commentRepository.findById(commentId)).thenReturn(Optional.of(comment));
        when(commentRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        TrainingCommentDto dto = service.editComment(athleteId, false, commentId, "<b>4x8</b>");

        assertEquals("&lt;b&gt;4x8&lt;/b&gt;", dto.body());
        // Without the stamp the correction is invisible: no badge and no "(edited)" in the bubble
        assertNotNull(dto.editedAt());
        assertNotNull(comment.getEditedAt());
        assertEquals(comment.getCreatedAt(), dto.createdAt());
    }

    @Test
    void shouldRefuseEditingSomebodyElsesMessage() {
        UUID commentId = UUID.randomUUID();
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, true);
        setField(training, "id", trainingId);
        // The coach wrote it. The athlete may read it and could ask for it to go, but never rewrites it.
        TrainingComment fromCoach = buildComment(commentId, training, buildCoach(), true, "Zrób 3x10");
        when(commentRepository.findById(commentId)).thenReturn(Optional.of(fromCoach));

        assertThrows(IllegalStateException.class,
            () -> service.editComment(athleteId, false, commentId, "Zrób 4x8"));
        verify(commentRepository, never()).save(any());
    }

    @Test
    void shouldRefuseEditingAMessageThatIsOnlyAFile() {
        UUID commentId = UUID.randomUUID();
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, false);
        setField(training, "id", trainingId);
        TrainingComment photoOnly = buildComment(commentId, training, athlete, false, null);
        when(commentRepository.findById(commentId)).thenReturn(Optional.of(photoOnly));

        // Growing a caption changes the shape of the message; the next thought is a new message.
        assertThrows(IllegalStateException.class,
            () -> service.editComment(athleteId, false, commentId, "tak to wyszło"));
        verify(commentRepository, never()).save(any());
    }

    @Test
    void shouldRefuseBlankEdit() {
        UUID commentId = UUID.randomUUID();
        UUID trainingId = UUID.randomUUID();
        PersonalTraining training = buildTraining(athlete, false);
        setField(training, "id", trainingId);
        TrainingComment comment = buildComment(commentId, training, athlete, false, "Zrób 3x10");
        when(commentRepository.findById(commentId)).thenReturn(Optional.of(comment));

        assertThrows(IllegalArgumentException.class,
            () -> service.editComment(athleteId, false, commentId, "   "));
        assertEquals("Zrób 3x10", comment.getBody());
        assertNull(comment.getEditedAt());
        verify(commentRepository, never()).save(any());
    }

    @Test
    void shouldAnswerAnEditOfAForeignMessageAsIfTheIdWereMadeUp() {
        UUID commentId = UUID.randomUUID();
        UUID trainingId = UUID.randomUUID();
        PersonalTraining foreign = buildTraining(buildAthlete(UUID.randomUUID()), false);
        setField(foreign, "id", trainingId);
        TrainingComment comment = buildComment(commentId, foreign, athlete, false, "Zrób 3x10");
        when(commentRepository.findById(commentId)).thenReturn(Optional.of(comment));

        // The calendar guard's own message would confirm that a guessed comment id is real.
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
            () -> service.editComment(athleteId, false, commentId, "Zrób 4x8"));
        assertEquals("training.calendar.comment.not.found", e.getMessage());
        verify(commentRepository, never()).save(any());
    }

    // ========== conversation under a session booked in the public calendar ==========

    @Test
    void shouldHangTheThreadOfAPlainBookingOnItsSlot() {
        UUID reservationId = UUID.randomUUID();
        TimeSlot slot = new TimeSlot(LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(11, 0), 4);
        setField(slot, "id", UUID.randomUUID());
        Reservation r = reservationWithCreatedAt(slot, Instant.now());
        setField(r, "id", reservationId);
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(r));
        when(commentRepository.save(any())).thenAnswer(inv -> {
            TrainingComment c = inv.getArgument(0);
            setField(c, "id", UUID.randomUUID());
            setField(c, "createdAt", Instant.now());
            return c;
        });

        service.addMySessionComment(athleteId, reservationId, "Nogi dziś martwe");

        ArgumentCaptor<TrainingComment> saved = ArgumentCaptor.forClass(TrainingComment.class);
        verify(commentRepository).save(saved.capture());
        assertEquals(slot.getId(), saved.getValue().timeSlotId());
        assertNull(saved.getValue().eventId());
        // The owner is spelled out even though nothing here implies it — every unread query reads it
        assertEquals(athleteId, saved.getValue().athleteId());
        assertNull(saved.getValue().trainingId());
    }

    /**
     * A booking on an event resolves to the EVENT, never to the per-day slot behind it.
     *
     * <p>Booking a multi-day course lays down one reservation row per day, so a thread addressed by
     * the day would split one conversation into three — and each of those days is a slot the admin
     * never sees, since they are bookkeeping the first booking creates.
     */
    @Test
    void shouldHangTheThreadOfAnEventBookingOnTheEventSoEveryDayShareOne() {
        UUID reservationId = UUID.randomUUID();
        var event = new pl.nextsteppro.climbing.domain.event.Event(
            "Kurs skalny", pl.nextsteppro.climbing.domain.event.EventType.COURSE,
            LocalDate.now().minusDays(3), LocalDate.now().minusDays(1), 8);
        setField(event, "id", UUID.randomUUID());
        TimeSlot dayTwo = new TimeSlot(event, LocalDate.now().minusDays(2),
            LocalTime.of(10, 0), LocalTime.of(16, 0), 8);
        setField(dayTwo, "id", UUID.randomUUID());
        Reservation r = reservationWithCreatedAt(dayTwo, Instant.now());
        setField(r, "id", reservationId);
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(r));
        when(commentRepository.save(any())).thenAnswer(inv -> {
            TrainingComment c = inv.getArgument(0);
            setField(c, "id", UUID.randomUUID());
            setField(c, "createdAt", Instant.now());
            return c;
        });

        service.addMySessionComment(athleteId, reservationId, "Drugi dzień był mokry");

        ArgumentCaptor<TrainingComment> saved = ArgumentCaptor.forClass(TrainingComment.class);
        verify(commentRepository).save(saved.capture());
        assertEquals(event.getId(), saved.getValue().eventId());
        assertNull(saved.getValue().timeSlotId());
    }

    @Test
    void shouldAnswerSomebodyElsesBookingAsIfTheIdWereMadeUp() {
        UUID reservationId = UUID.randomUUID();
        TimeSlot slot = new TimeSlot(LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(11, 0), 4);
        Reservation foreign = new Reservation(buildAthlete(UUID.randomUUID()), slot);
        setField(foreign, "id", reservationId);
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(foreign));

        // A different reply is all it takes to confirm that a guessed booking id is real
        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
            () -> service.addMySessionComment(athleteId, reservationId, "cześć"));
        assertEquals("training.calendar.reservation.not.found", e.getMessage());
        verify(commentRepository, never()).save(any());
    }

    /**
     * Cancelling ends the conversation's entry point, exactly as it ends the right to rate the
     * session. The thread itself survives on the slot, so booking again brings it back.
     */
    @Test
    void shouldRefuseWritingUnderACancelledBooking() {
        UUID reservationId = UUID.randomUUID();
        TimeSlot slot = new TimeSlot(LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(11, 0), 4);
        Reservation r = reservationWithCreatedAt(slot, Instant.now());
        setField(r, "id", reservationId);
        setField(r, "status", ReservationStatus.CANCELLED);
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(r));

        IllegalStateException e = assertThrows(IllegalStateException.class,
            () -> service.addMySessionComment(athleteId, reservationId, "cześć"));
        assertEquals("training.calendar.reservation.not.confirmed", e.getMessage());
        verify(commentRepository, never()).save(any());
    }

    /**
     * Un-flagging an athlete clears their consent, so the coach must lose the thread with it —
     * the hole CLAUDE.md describes for every route addressed by an id other than the athlete's.
     */
    @Test
    void shouldRefuseTheCoachAThreadOfSomebodyWhoIsNoLongerAnAthlete() {
        UUID reservationId = UUID.randomUUID();
        User formerAthlete = buildAthlete(UUID.randomUUID());
        formerAthlete.setAthlete(false);
        TimeSlot slot = new TimeSlot(LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(11, 0), 4);
        Reservation r = new Reservation(formerAthlete, slot);
        setField(r, "id", reservationId);
        when(reservationRepository.findById(reservationId)).thenReturn(Optional.of(r));

        IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
            () -> service.getSessionCommentsAsAdmin(UUID.randomUUID(), reservationId));
        assertEquals("training.calendar.athlete.not.found", e.getMessage());
    }

    // ========== helpers ==========

    private static User buildAthlete(UUID id) {
        User user = new User("athlete@example.com", "Anna", "Wspinaczka", "+48123456789", "anna");
        user.setAthlete(true);
        // Athlete-side endpoints sit behind the GDPR art. 9 consent gate (V76)
        user.grantTrainingConsent();
        setField(user, "id", id);
        return user;
    }

    private static User buildCoach() {
        User user = new User("coach@example.com", "Marek", "Trener", "+48987654321", "marek");
        setField(user, "id", UUID.randomUUID());
        return user;
    }

    private static TrainingComment buildComment(UUID id, PersonalTraining training, User author,
                                                boolean authorIsAdmin, @Nullable String body) {
        TrainingComment comment = TrainingComment.onTraining(training, author, authorIsAdmin, body);
        setField(comment, "id", id);
        setField(comment, "createdAt", Instant.now());
        return comment;
    }

    // Yesterday: a plan entry that has already happened, as most threads are about
    private static PersonalTraining buildTraining(User athlete, boolean byAdmin) {
        PersonalTraining training = new PersonalTraining(
            athlete, LocalDate.now().minusDays(1), LocalTime.of(18, 0), LocalTime.of(19, 30),
            "Trening", null, byAdmin);
        setField(training, "createdAt", Instant.now());
        setField(training, "updatedAt", Instant.now());
        return training;
    }

    private Reservation reservationWithCreatedAt(TimeSlot slot, Instant createdAt) {
        Reservation reservation = new Reservation(athlete, slot);
        setField(reservation, "createdAt", createdAt);
        return reservation;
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
