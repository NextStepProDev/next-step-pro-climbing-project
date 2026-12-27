package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every booking endpoint that adds or changes something goes through {@code AccountLimits}: each of
 * them mails the team or the queue. A forgotten one looks exactly like the others and nothing fails.
 */
class BookingWritesAreLimitedTest {

    private static final Path API = Path.of("src/main/java/pl/nextsteppro/climbing/api");
    private static final List<Path> CONTROLLERS = List.of(
        API.resolve("reservation/ReservationController.java"),
        API.resolve("reschedule/RescheduleController.java"),
        API.resolve("trainingrequest/TrainingRequestController.java"));

    /** Taking an offered seat: possible once per offer, and the offer runs out, so it cannot loop. */
    private static final List<String> UNLIMITED = List.of(
        "/waitlist/{waitlistId}/confirm", "/event-waitlist/{waitlistId}/confirm");

    private static final Pattern WRITE = Pattern.compile("@(?:Post|Put|Patch)Mapping(?:\\(\"([^\"]*)\"\\))?");

    @Test
    void shouldLimitEveryBookingWrite() {
        int checked = 0;
        for (Path file : CONTROLLERS) {
            String source = SourceFiles.readWithoutComments(file);
            Matcher write = WRITE.matcher(source);
            while (write.find()) {
                String path = write.group(1) == null ? "" : write.group(1);
                String body = source.substring(write.end(), source.indexOf("\n    }\n", write.end()));
                assertEquals(!UNLIMITED.contains(path), body.contains("limits.bookingChanges().within("),
                    file.getFileName() + " " + write.group());
                checked++;
            }
        }
        assertTrue(checked >= 10, "Found only " + checked + " writes; the pattern is probably stale");
    }
}
