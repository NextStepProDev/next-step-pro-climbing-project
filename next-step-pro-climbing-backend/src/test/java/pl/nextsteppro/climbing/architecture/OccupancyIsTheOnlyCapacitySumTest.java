package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * "Seats taken on a slot" is spelled exactly once: {@code Occupancy.ofSlot}.
 *
 * <p>Twelve capacity checks used to add the confirmed count and the guest count by hand, and that
 * shape is how guests went missing six times before — the calendar said "full" while the endpoint
 * kept accepting people. This catches the copy-paste shape (one count plus the other in a single
 * expression). It does not see the two counts read into separate variables and added later; a
 * read that genuinely needs them apart (registered seats only, for "is there anyone to mail")
 * looks exactly like that, so it stays legal.
 */
class OccupancyIsTheOnlyCapacitySumTest {

    private static final Pattern HAND_SUM = Pattern.compile(
        "countConfirmedByTimeSlotId\\([^;]*?\\)\\s*\\+\\s*\\w+\\.sumParticipantsByTimeSlotId\\(");

    @Test
    void shouldReadSlotCapacityThroughOccupancy() {
        List<String> offenders = new ArrayList<>();

        for (Path file : SourceFiles.mainJavaFiles()) {
            if (file.getFileName().toString().equals("Occupancy.java")) continue;
            String source = SourceFiles.readWithoutComments(file);
            Matcher matcher = HAND_SUM.matcher(source);
            while (matcher.find()) {
                int line = (int) source.substring(0, matcher.start()).lines().count();
                offenders.add("%s:%d".formatted(file, line));
            }
        }

        assertTrue(offenders.isEmpty(), """
            Slot capacity summed by hand — use occupancy.ofSlot(slotId), the one definition that \
            counts guests:
            %s""".formatted(String.join("\n", offenders)));
    }

    @Test
    void shouldRecogniseTheShapeItForbids() {
        assertTrue(HAND_SUM.matcher(
            "int c = reservationRepository.countConfirmedByTimeSlotId(slotId)\n"
                + "    + guestReservationRepository.sumParticipantsByTimeSlotId(slotId);").find());
        assertTrue(HAND_SUM.matcher(
            "repo.countConfirmedByTimeSlotId(slot.getId()) + guests.sumParticipantsByTimeSlotId(slot.getId())").find());
        assertFalse(HAND_SUM.matcher("int c = occupancy.ofSlot(slotId);").find());
    }
}
