package pl.nextsteppro.climbing.integration;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlotRepository;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.TimeZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * An hour of the day lands in the TIME column exactly as entered, whatever zone the JVM runs in.
 * <p>
 * With {@code hibernate.jdbc.time_zone: UTC} Hibernate binds a plain {@code LocalTime} through
 * {@code Time.valueOf} (the JVM's zone, on 1970-01-01) and a UTC calendar. Production is safe only
 * because its container runs on UTC; a JVM on Europe/Warsaw stores 18:00 as 17:00 and undoes it on
 * read, so the screen agrees while every plain SQL read is an hour early. That already happens on a
 * developer's machine, and it hit a twin app in production the day its container got a Warsaw zone.
 * The test sets the default zone itself, so it fails in CI (UTC) as well as on a laptop.
 */
class HourStorageIntegrationTest extends BaseIntegrationTest {

    @Autowired private TimeSlotRepository timeSlots;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private EntityManager entityManager;

    private TimeZone original;

    @BeforeEach
    void runOnWarsaw() {
        original = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Warsaw"));
    }

    @AfterEach
    void restoreZone() {
        TimeZone.setDefault(original);
    }

    @Test
    void shouldStoreASlotHourAsEnteredOnAWarsawJvm() {
        TimeSlot slot = timeSlots.saveAndFlush(
            new TimeSlot(LocalDate.of(2027, 3, 10), LocalTime.of(18, 0), LocalTime.of(19, 30), 6));

        assertEquals(LocalTime.of(18, 0), jdbc.queryForObject(
            "SELECT start_time FROM time_slots WHERE id = ?", LocalTime.class, slot.getId()));
        assertEquals(LocalTime.of(19, 30), jdbc.queryForObject(
            "SELECT end_time FROM time_slots WHERE id = ?", LocalTime.class, slot.getId()));
    }

    @Test
    void shouldReadBackAnHourWrittenWithPlainSql() {
        TimeSlot slot = timeSlots.saveAndFlush(
            new TimeSlot(LocalDate.of(2027, 3, 10), LocalTime.of(18, 0), LocalTime.of(19, 30), 6));
        jdbc.update("UPDATE time_slots SET start_time = '07:15' WHERE id = ?", slot.getId());
        entityManager.clear();

        assertEquals(LocalTime.of(7, 15), timeSlots.findById(slot.getId()).orElseThrow().getStartTime());
    }

    /**
     * A query parameter must be bound the same way as the column. Annotating the entity fields alone
     * fixed the column and left `ts.endTime <= :now` binding `:now` through the UTC calendar, so on a
     * Warsaw JVM a session that ended at 10:00 was not "past" until 11:00. Hence one registration for
     * every TIME value instead of one annotation per field.
     */
    @Test
    void shouldCompareAnHourParameterWithTheColumnAsEntered() {
        LocalDate day = LocalDate.of(2027, 3, 10);
        TimeSlot slot = timeSlots.saveAndFlush(new TimeSlot(day, LocalTime.of(9, 0), LocalTime.of(10, 0), 6));

        assertTrue(timeSlots.findPastOrdered(day, LocalTime.of(10, 30)).stream()
            .anyMatch(s -> s.getId().equals(slot.getId())), "ended at 10:00, it is past at 10:30");
        assertFalse(timeSlots.findPastOrdered(day, LocalTime.of(9, 30)).stream()
            .anyMatch(s -> s.getId().equals(slot.getId())), "still running at 9:30");
    }
}
