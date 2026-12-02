package pl.nextsteppro.climbing.api.trainingcalendar;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;
import pl.nextsteppro.climbing.domain.personaltraining.PersonalTrainingRepository;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentFileRepository;
import pl.nextsteppro.climbing.domain.personaltraining.TrainingCommentRepository;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.storage.TestImages;
import pl.nextsteppro.climbing.integration.BaseIntegrationTest;

import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Attachments on messages in a training thread, over real PostgreSQL (V80).
 *
 * <p>Lives in this package rather than {@code integration/} because the DTO records are
 * package-private.
 */
class CommentAttachmentIntegrationTest extends BaseIntegrationTest {

    @Autowired private TrainingCalendarService trainingCalendarService;
    @Autowired private TrainingCommentService trainingCommentService;
    @Autowired private AdminTrainingCalendarService adminTrainingCalendarService;
    @Autowired private PersonalTrainingRepository personalTrainingRepository;
    @Autowired private TrainingCommentRepository trainingCommentRepository;
    @Autowired private TrainingCommentFileRepository commentFileRepository;
    @Autowired private pl.nextsteppro.climbing.infrastructure.storage.FileStorageService fileStorageService;
    // Deleting a slot/event is the only path that has to unlink a session thread's files
    @Autowired private pl.nextsteppro.climbing.api.admin.AdminService adminService;
    // Account erasure names its files through the same component both delete paths use
    @Autowired private CommentFileSupport commentFileSupport;

    private User athlete;
    private User otherAthlete;
    private User coach;
    private UUID trainingId;

    @BeforeEach
    void setUp() {
        commentFileRepository.deleteAll();
        trainingCommentRepository.deleteAll();
        personalTrainingRepository.deleteAll();
        reservationRepository.deleteAll();
        timeSlotRepository.deleteAll();
        eventRepository.deleteAll();
        authTokenRepository.deleteAll();
        userRepository.deleteAll();

        athlete = saveAthlete("athlete@example.com", "Anna", true);
        otherAthlete = saveAthlete("other@example.com", "Ola", true);

        coach = new User("coach@example.com", "Trener", "Główny", "+48111111111", "coach");
        coach.setRole(UserRole.ADMIN);
        coach.setEmailVerified(true);
        coach = userRepository.save(coach);

        trainingId = trainingCalendarService.createMy(athlete.getId(), new CreatePersonalTrainingRequest(
            LocalDate.now().plusDays(1), LocalTime.of(17, 0), LocalTime.of(19, 0),
            "Sesja bulderowa", null, null)).id();
    }

    private User saveAthlete(String email, String firstName, boolean consent) {
        User user = new User(email, firstName, "Wspinaczka", "+48123456789", "hash");
        user.setRole(UserRole.USER);
        user.setEmailVerified(true);
        user.setAthlete(true);
        if (consent) user.grantTrainingConsent();
        return userRepository.save(user);
    }

    private static MultipartFile jpeg(String name) {
        return new MockMultipartFile("files", name, "image/jpeg", TestImages.jpeg(400, 300));
    }

    private static MultipartFile pdf(String name) {
        return new MockMultipartFile("files", name, "application/pdf", TestImages.pdf());
    }

    // ---------- uploading ----------

    @Test
    void shouldAttachAPhotoAndRecordItsRealDimensionsAndExpiry() {
        TrainingCommentDto comment = trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, "Tak wyszła ta sekwencja", List.of(jpeg("droga.jpg")));

        assertEquals(1, comment.files().size());
        TrainingCommentFileDto file = comment.files().getFirst();
        assertEquals("image/jpeg", file.mimeType());
        // Read back from the stored bytes, not echoed from the request
        assertEquals(400, file.width());
        assertEquals(300, file.height());
        assertTrue(file.url().startsWith("/api/training-calendar/comment-files/"));
        assertTrue(file.canDelete());

        long days = ChronoUnit.DAYS.between(Instant.now(), file.expiresAt());
        assertTrue(days > 360 && days <= 365, "Expected roughly a year of retention, got " + days + " days");
    }

    @Test
    void shouldAcceptAMessageThatIsNothingButAFile() {
        // A photo of a route is a whole message; body became nullable in V80 for exactly this.
        TrainingCommentDto comment = trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(jpeg("droga.jpg")));

        assertNull(comment.body());
        assertEquals(1, comment.files().size());
    }

    @Test
    void shouldRefuseAMessageWithNeitherTextNorFile() {
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, "   ", List.of()));
    }

    @Test
    void shouldRefuseAFourthFileOnOneMessage() {
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null,
            List.of(jpeg("a.jpg"), jpeg("b.jpg"), jpeg("c.jpg"), jpeg("d.jpg"))));
    }

    @Test
    void shouldStorePdfAsIsAndLeaveItWithoutDimensions() {
        TrainingCommentDto comment = trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(pdf("rozpiska.pdf")));

        TrainingCommentFileDto file = comment.files().getFirst();
        assertEquals("application/pdf", file.mimeType());
        assertNull(file.width());
        assertNull(file.height());
    }

    // ---------- what the bytes actually are ----------

    @Test
    void shouldStripExifFromAnUploadedPhoto() throws Exception {
        // A phone photo carries the GPS coordinates of wherever it was taken. Nobody attaching a
        // picture of a route means to publish that, so the re-encode has to remove it.
        byte[] withExif = jpegWithExifMarker();
        assertTrue(containsAscii(withExif, "Exif"), "fixture should carry an EXIF segment to begin with");

        trainingCommentService.addMyCommentWithFiles(athlete.getId(), trainingId, null,
            List.of(new MockMultipartFile("files", "photo.jpg", "image/jpeg", withExif)));

        var file = commentFileRepository.findAll().getFirst();
        byte[] stored;
        try (var in = fileStorageService.getInputStream(file.getFilename(), CommentFileSupport.FOLDER)) {
            stored = in.readAllBytes();
        }
        assertFalse(containsAscii(stored, "Exif"), "Stored photo still carries an EXIF segment");
    }

    @Test
    void shouldRefuseAPayloadThatIsNotWhatItClaims() {
        // The declared type and the extension are both written by the client; the bytes are not.
        MultipartFile disguisedScript = new MockMultipartFile(
            "files", "shell.jpg", "image/jpeg", "<?php system($_GET['c']); ?>".getBytes());
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(disguisedScript)));

        MultipartFile pngNamedJpg = new MockMultipartFile(
            "files", "photo.jpg", "image/jpeg", TestImages.png());
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(pngNamedJpg)));

        MultipartFile fakePdf = new MockMultipartFile(
            "files", "plan.pdf", "application/pdf", "not really a pdf".getBytes());
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(fakePdf)));
    }

    @Test
    void shouldRefuseWebpBecauseItCannotBeStrippedOrMeasured() {
        // This JVM ships no WebP reader, so accepting one would mean storing a photo exactly as it
        // arrived — metadata included — and with no dimensions for the UI to reserve space with.
        MultipartFile webp = new MockMultipartFile("files", "photo.webp", "image/webp", TestImages.webp());
        assertThrows(IllegalArgumentException.class, () -> trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(webp)));
    }

    // ---------- who may see and remove ----------

    @Test
    void shouldHideAnAttachmentFromEveryoneOutsideTheThread() {
        UUID fileId = attachAsAthlete();

        assertThrows(IllegalArgumentException.class,
            () -> trainingCommentService.openCommentFile(otherAthlete.getId(), false, fileId));
        assertThrows(IllegalArgumentException.class,
            () -> trainingCommentService.deleteCommentFile(otherAthlete.getId(), false, fileId));
    }

    @Test
    void shouldAnswerAStrangerExactlyAsItAnswersAMadeUpId() {
        UUID realButForeign = attachAsAthlete();

        String forForeign = assertThrows(IllegalArgumentException.class,
            () -> trainingCommentService.openCommentFile(otherAthlete.getId(), false, realButForeign))
            .getMessage();
        String forNonsense = assertThrows(IllegalArgumentException.class,
            () -> trainingCommentService.openCommentFile(otherAthlete.getId(), false, UUID.randomUUID()))
            .getMessage();

        // Two different replies is all it takes to enumerate: a stranger could tell a real file id
        // from a guessed one without ever seeing a byte. The guards' own messages talk about the
        // TRAINING, which is exactly the tell.
        assertEquals(forNonsense, forForeign);
    }

    @Test
    void shouldRefuseAnAthleteWhoHasNotGivenConsent() {
        User unconsented = saveAthlete("noconsent@example.com", "Bez", false);
        UUID theirTraining = trainingCalendarService.createMy(athlete.getId(), new CreatePersonalTrainingRequest(
            LocalDate.now().plusDays(2), null, null, "Plan", null, null)).id();

        assertThrows(IllegalStateException.class, () -> trainingCommentService.addMyCommentWithFiles(
            unconsented.getId(), theirTraining, null, List.of(jpeg("a.jpg"))));
    }

    @Test
    void shouldLetTheCoachReadWhatTheAthleteAttached() {
        UUID fileId = attachAsAthlete();

        CommentFileStream stream = trainingCommentService.openCommentFile(coach.getId(), true, fileId);
        assertEquals("image/jpeg", stream.mimeType());
        assertTrue(stream.size() > 0);
    }

    @Test
    void shouldStopAnAthleteFromRemovingWhatTheCoachSent() {
        TrainingCommentDto coachComment = adminTrainingCalendarService.addCommentWithFiles(
            coach.getId(), trainingId, "Zobacz rozpiskę", List.of(pdf("plan.pdf")));
        UUID fileId = coachComment.files().getFirst().id();

        // Visible to the athlete, but not theirs to withdraw.
        assertThrows(IllegalStateException.class,
            () -> trainingCommentService.deleteCommentFile(athlete.getId(), false, fileId));

        assertDoesNotThrow(() -> trainingCommentService.deleteCommentFile(coach.getId(), true, fileId));
    }

    @Test
    void shouldMarkCoachFilesAsUndeletableForTheAthlete() {
        adminTrainingCalendarService.addCommentWithFiles(
            coach.getId(), trainingId, null, List.of(pdf("plan.pdf")));

        var asSeenByAthlete = trainingCommentService.getMyComments(athlete.getId(), trainingId);
        assertFalse(asSeenByAthlete.getFirst().files().getFirst().canDelete());
    }

    // ---------- deleting ----------

    @Test
    void shouldKeepTheWordsWhenOnlyTheFileIsRemoved() {
        TrainingCommentDto comment = trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, "Nogi dziś martwe", List.of(jpeg("a.jpg")));

        trainingCommentService.deleteCommentFile(athlete.getId(), false, comment.files().getFirst().id());

        var thread = trainingCommentService.getMyComments(athlete.getId(), trainingId);
        assertEquals(1, thread.size());
        assertEquals("Nogi dziś martwe", thread.getFirst().body());
        assertTrue(thread.getFirst().files().isEmpty());
    }

    @Test
    void shouldRemoveTheWholeMessageWhenTheFileWasAllOfIt() {
        TrainingCommentDto comment = trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(jpeg("a.jpg")));

        trainingCommentService.deleteCommentFile(athlete.getId(), false, comment.files().getFirst().id());

        // An empty bubble would sit in the thread forever; body is nullable, so nothing else stops it.
        assertTrue(trainingCommentService.getMyComments(athlete.getId(), trainingId).isEmpty());
    }

    // ---------- the same, under a session booked in the public calendar (V97) ----------

    /**
     * The attachment path for a session thread runs through queries no training-side test can
     * reach: the per-thread cap counts by (slot, athlete) instead of by training, and the file
     * lookup had to stop walking {@code comment.training} — an inner fetch join there would have
     * dropped every session-thread file out of its own lookup, i.e. a 404 on a file that exists.
     */
    @Test
    void shouldAttachAndServeAPhotoUnderABookedSession() {
        var slot = timeSlotRepository.save(new pl.nextsteppro.climbing.domain.timeslot.TimeSlot(
            LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(12, 0), 4));
        var booking = reservationRepository.save(
            new pl.nextsteppro.climbing.domain.reservation.Reservation(athlete, slot));

        TrainingCommentDto comment = trainingCommentService.addMySessionCommentWithFiles(
            athlete.getId(), booking.getId(), "Tak to wyglądało", List.of(jpeg("droga.jpg")));

        assertEquals(1, comment.files().size());
        UUID fileId = comment.files().getFirst().id();

        // Read back through the private-file route, for both roles
        assertNotNull(trainingCommentService.openCommentFile(athlete.getId(), false, fileId));
        assertNotNull(trainingCommentService.openCommentFile(coach.getId(), true, fileId));
        // ...and not for someone else's account
        UUID intruderId = otherAthlete.getId();
        assertThrows(IllegalArgumentException.class,
            () -> trainingCommentService.openCommentFile(intruderId, false, fileId));
    }

    /**
     * ⚠️ Deleting a slot destroys conversations, which it did not do before V97. The comment rows
     * go through the DB cascade without Hibernate ever loading them, so the files are reachable
     * only from an explicit purge wired into the delete — this asserts the wiring, not just the
     * query, because "did anyone remember to call it" is the half that rots silently.
     */
    @Test
    void shouldUnlinkSessionThreadFilesWhenTheSlotIsDeleted() {
        var slot = timeSlotRepository.save(new pl.nextsteppro.climbing.domain.timeslot.TimeSlot(
            LocalDate.now().plusDays(2), LocalTime.of(10, 0), LocalTime.of(12, 0), 4));
        var booking = reservationRepository.save(
            new pl.nextsteppro.climbing.domain.reservation.Reservation(athlete, slot));
        TrainingCommentDto comment = trainingCommentService.addMySessionCommentWithFiles(
            athlete.getId(), booking.getId(), null, List.of(jpeg("a.jpg")));
        UUID fileId = comment.files().getFirst().id();
        String filename = commentFileRepository.findAll().getFirst().getFilename();
        assertTrue(fileStorageService.exists(filename, CommentFileSupport.FOLDER));

        adminService.deleteTimeSlot(coach.getId(), slot.getId());
        unlinkDeletedFiles(); // storage unlinks on COMMIT, and this test rolls back

        // Asserted row by row rather than on a table count: this suite shares one database, so a
        // global count answers a question about every other test as well as this one.
        assertFalse(timeSlotRepository.existsById(slot.getId()));
        assertFalse(trainingCommentRepository.existsById(comment.id()), "the thread went with the slot");
        assertFalse(commentFileRepository.existsById(fileId));
        assertFalse(fileStorageService.exists(filename, CommentFileSupport.FOLDER));
    }

    /** Twin of the above: an event's conversation hangs on the event, not on its per-day slots. */
    @Test
    void shouldUnlinkSessionThreadFilesWhenTheEventIsDeleted() {
        LocalDate start = LocalDate.now().plusDays(3);
        var event = eventRepository.save(new pl.nextsteppro.climbing.domain.event.Event(
            "Kurs skalny", pl.nextsteppro.climbing.domain.event.EventType.COURSE, start, start.plusDays(1), 8));
        var day = timeSlotRepository.save(new pl.nextsteppro.climbing.domain.timeslot.TimeSlot(
            event, start, LocalTime.of(10, 0), LocalTime.of(16, 0), 8));
        var booking = reservationRepository.save(
            new pl.nextsteppro.climbing.domain.reservation.Reservation(athlete, day));
        TrainingCommentDto comment = trainingCommentService.addMySessionCommentWithFiles(
            athlete.getId(), booking.getId(), null, List.of(jpeg("a.jpg")));
        UUID fileId = comment.files().getFirst().id();
        String filename = commentFileRepository.findAll().getFirst().getFilename();
        assertTrue(fileStorageService.exists(filename, CommentFileSupport.FOLDER));
        // The thread hangs on the EVENT, so the per-day slot carries nothing to purge
        assertNotNull(trainingCommentRepository.findAll().getFirst().eventId());

        adminService.deleteEvent(coach.getId(), event.getId());
        unlinkDeletedFiles(); // storage unlinks on COMMIT, and this test rolls back

        assertFalse(eventRepository.existsById(event.getId()));
        assertFalse(trainingCommentRepository.existsById(comment.id()), "the thread went with the event");
        assertFalse(commentFileRepository.existsById(fileId));
        assertFalse(fileStorageService.exists(filename, CommentFileSupport.FOLDER));
    }

    /**
     * Erasure has to reach a session thread too. The filename lookup used to walk
     * {@code comment.training.athlete}, a road a session-attached message does not have — so
     * without the switch to {@code comment.athlete} this person's photos would have survived the
     * deletion of their account, and "eventually" (the orphan sweep) is the wrong answer to an
     * erasure request.
     */
    @Test
    void shouldUnlinkSessionThreadFilesWhenTheAccountIsErased() {
        var slot = timeSlotRepository.save(new pl.nextsteppro.climbing.domain.timeslot.TimeSlot(
            LocalDate.now().minusDays(1), LocalTime.of(10, 0), LocalTime.of(12, 0), 4));
        var booking = reservationRepository.save(
            new pl.nextsteppro.climbing.domain.reservation.Reservation(athlete, slot));
        // One file from each side of the thread: erasure covers the calendar owner's own uploads
        // AND what somebody else attached inside it.
        trainingCommentService.addMySessionCommentWithFiles(
            athlete.getId(), booking.getId(), null, List.of(jpeg("mine.jpg")));
        adminTrainingCalendarService.addSessionCommentWithFiles(
            coach.getId(), booking.getId(), null, List.of(jpeg("coach.jpg")));
        List<String> filenames = commentFileRepository.findAll().stream()
            .map(f -> f.getFilename()).toList();
        assertEquals(2, filenames.size());

        commentFileSupport.purgeForUser(athlete.getId());
        unlinkDeletedFiles(); // storage unlinks on COMMIT, and this test rolls back

        for (String filename : filenames) {
            assertFalse(fileStorageService.exists(filename, CommentFileSupport.FOLDER), filename);
        }
    }

    @Test
    void shouldUnlinkFilesFromDiskWhenTheTrainingIsDeleted() {
        trainingCommentService.addMyCommentWithFiles(athlete.getId(), trainingId, null, List.of(jpeg("a.jpg")));
        String filename = commentFileRepository.findAll().getFirst().getFilename();
        assertTrue(fileStorageService.exists(filename, CommentFileSupport.FOLDER));

        // Comment rows vanish through the DB cascade without Hibernate loading them, so nothing
        // but an explicit purge can reach the files.
        trainingCalendarService.deleteMy(athlete.getId(), trainingId);
        unlinkDeletedFiles(); // storage unlinks on COMMIT, and this test rolls back

        assertFalse(fileStorageService.exists(filename, CommentFileSupport.FOLDER));
    }

    private UUID attachAsAthlete() {
        return trainingCommentService.addMyCommentWithFiles(
            athlete.getId(), trainingId, null, List.of(jpeg("a.jpg"))).files().getFirst().id();
    }

    /** A real JPEG with an APP1 "Exif" segment spliced in right after the SOI marker. */
    private static byte[] jpegWithExifMarker() throws Exception {
        byte[] base = TestImages.jpeg(120, 90);
        byte[] payload = "Exif\0\0GPSLatitude 50.123 GPSLongitude 19.456".getBytes();
        int length = payload.length + 2;

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(base, 0, 2); // SOI
        out.write(0xFF);
        out.write(0xE1); // APP1
        out.write((length >> 8) & 0xFF);
        out.write(length & 0xFF);
        out.write(payload);
        out.write(base, 2, base.length - 2);
        return out.toByteArray();
    }

    private static boolean containsAscii(byte[] haystack, String needle) {
        byte[] pattern = needle.getBytes();
        outer:
        for (int i = 0; i <= haystack.length - pattern.length; i++) {
            for (int j = 0; j < pattern.length; j++) {
                if (haystack[i + j] != pattern[j]) continue outer;
            }
            return true;
        }
        return false;
    }
}
