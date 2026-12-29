package pl.nextsteppro.climbing.domain.reservation;

import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import pl.nextsteppro.climbing.domain.personaltraining.AthleteActivityCount;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ReservationRepository extends JpaRepository<Reservation, UUID> {

    /* The two ids below say which row to lock BEFORE the reservation is loaded. Loaded first, it
     * would keep the state it had before the wait: a lock query does not refresh an entity the
     * session already holds. */
    @Query("SELECT r.timeSlot.id FROM Reservation r WHERE r.id = :id")
    Optional<UUID> findSlotIdById(UUID id);

    /** Empty for a booking on a standalone slot. */
    @Query("SELECT e.id FROM Reservation r JOIN r.timeSlot ts JOIN ts.event e WHERE r.id = :id")
    Optional<UUID> findEventIdById(UUID id);

    @Query("SELECT r FROM Reservation r JOIN FETCH r.timeSlot WHERE r.user.id = :userId")
    List<Reservation> findByUserId(UUID userId);

    /** Every booking the user ever made, any status — the personal-data export. Event fetched for
     * the title, so the rows map without a query each. */
    @Query("""
        SELECT r FROM Reservation r
        JOIN FETCH r.timeSlot ts
        LEFT JOIN FETCH ts.event
        WHERE r.user.id = :userId
        ORDER BY ts.date, ts.startTime, r.createdAt
        """)
    List<Reservation> findAllByUserIdWithTarget(UUID userId);

    /** Personal training calendar: read-only overlay of the user's booked sessions in a date range.
     * Event fetched for the display title (slot title -> event title). */
    @Query("""
        SELECT r FROM Reservation r
        JOIN FETCH r.timeSlot ts
        LEFT JOIN FETCH ts.event
        WHERE r.user.id = :userId AND r.status = 'CONFIRMED' AND ts.date BETWEEN :from AND :to
        ORDER BY ts.date, ts.startTime
        """)
    List<Reservation> findConfirmedByUserIdInRange(UUID userId, LocalDate from, LocalDate to);

    /** Coach's per-athlete badge: athletes' own confirmed bookings nobody on the team has seen yet.
     * Manual admin bookings are excluded — no alerts for the coach's own actions. Same shared
     * marker as the PersonalTraining counters; null = never seen = count all. */
    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.personaltraining.AthleteActivityCount(r.user.id, COUNT(r))
        FROM Reservation r
        WHERE r.status = 'CONFIRMED' AND r.createdByAdmin = false AND r.user.athlete = true
          AND (r.user.calendarSeenByTeamAt IS NULL OR r.createdAt > r.user.calendarSeenByTeamAt)
        GROUP BY r.user.id
        """)
    List<AthleteActivityCount> countNewReservationsPerAthlete();

    @Query("SELECT r FROM Reservation r WHERE r.timeSlot.id = :timeSlotId AND r.status = 'CONFIRMED'")
    List<Reservation> findConfirmedByTimeSlotId(UUID timeSlotId);

    @Query("SELECT COALESCE(SUM(r.participants), 0) FROM Reservation r WHERE r.timeSlot.id = :timeSlotId AND r.status = 'CONFIRMED'")
    int countConfirmedByTimeSlotId(UUID timeSlotId);

    @Query("SELECT new pl.nextsteppro.climbing.domain.reservation.SlotParticipantCount(r.timeSlot.id, COALESCE(SUM(r.participants), 0)) FROM Reservation r WHERE r.timeSlot.id IN :slotIds AND r.status = 'CONFIRMED' GROUP BY r.timeSlot.id")
    List<SlotParticipantCount> countConfirmedByTimeSlotIds(Collection<UUID> slotIds);

    @Query("SELECT r FROM Reservation r JOIN FETCH r.user WHERE r.timeSlot.id IN :slotIds AND r.status = 'CONFIRMED' ORDER BY r.timeSlot.date, r.timeSlot.startTime")
    List<Reservation> findConfirmedByTimeSlotIds(Collection<UUID> slotIds);

    @Nullable
    Reservation findByUserIdAndTimeSlotId(UUID userId, UUID timeSlotId);

    /** Every row (any status) the user has on these slots — one query for all days of an event. */
    List<Reservation> findByUserIdAndTimeSlotIdIn(UUID userId, Collection<UUID> timeSlotIds);

    // JOIN FETCH on the slot and its event: every caller of these two immediately dereferences both
    // (a reservation list is nothing but slot data), and both associations are LAZY. Without the
    // fetch the cost is N/16 extra round trips — batch_fetch_size hides it as a gentle slope rather
    // than a classic N+1, which is why it survived unnoticed. To-one joins, so the row set is
    // unchanged and neither method takes a Pageable.
    @Query("SELECT r FROM Reservation r JOIN FETCH r.timeSlot ts LEFT JOIN FETCH ts.event WHERE r.user.id = :userId AND (ts.date > :today OR (ts.date = :today AND ts.endTime > :now)) AND r.status IN ('CONFIRMED', 'CANCELLED_BY_ADMIN') ORDER BY ts.date, ts.startTime")
    List<Reservation> findUpcomingByUserIdIncludingAdminCancelled(UUID userId, LocalDate today, LocalTime now);

    /**
     * Past bookings, newest first. Takes a {@link Pageable} because this is the one per-user list
     * that grows without a ceiling — one row per attended session, and one per DAY of a multi-day
     * event. Pass {@code Pageable.unpaged()} to keep the whole list.
     *
     * <p>Paging is safe here despite the fetch joins: both are to-one, so Hibernate puts the LIMIT
     * in SQL. The in-memory-pagination warning applies to collection fetches.
     */
    @Query("SELECT r FROM Reservation r JOIN FETCH r.timeSlot ts LEFT JOIN FETCH ts.event WHERE r.user.id = :userId AND (ts.date < :today OR (ts.date = :today AND ts.endTime <= :now)) AND r.status IN ('CONFIRMED', 'CANCELLED', 'CANCELLED_BY_ADMIN') ORDER BY ts.date DESC, ts.startTime DESC")
    List<Reservation> findPastByUserId(UUID userId, LocalDate today, LocalTime now, Pageable pageable);

    @Query("SELECT COUNT(r) FROM Reservation r WHERE r.user.id = :userId AND (r.timeSlot.date < :today OR (r.timeSlot.date = :today AND r.timeSlot.endTime <= :now)) AND r.status IN ('CONFIRMED', 'CANCELLED', 'CANCELLED_BY_ADMIN')")
    long countPastByUserId(UUID userId, LocalDate today, LocalTime now);

    /** Athlete statistics: attended reservations (confirmed + slot already over) reduced to
     * (date, eventType, rpe). Same past-predicate as {@link #findPastByUserId}. */
    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.reservation.ReservationStatsRow(ts.date, e.eventType, rr.rpe)
        FROM Reservation r
        JOIN r.timeSlot ts
        LEFT JOIN ts.event e
        LEFT JOIN ReservationRpe rr ON rr.reservation.id = r.id
        WHERE r.user.id = :userId AND r.status = 'CONFIRMED'
          AND (ts.date < :today OR (ts.date = :today AND ts.endTime <= :now))
        """)
    List<ReservationStatsRow> findPastConfirmedStatsRows(UUID userId, LocalDate today, LocalTime now);

    boolean existsByUserIdAndTimeSlotIdAndStatus(UUID userId, UUID timeSlotId, ReservationStatus status);

    @Query("SELECT r.timeSlot.id FROM Reservation r WHERE r.user.id = :userId AND r.timeSlot.id IN :slotIds AND r.status = 'CONFIRMED'")
    List<UUID> findUserConfirmedSlotIds(UUID userId, Collection<UUID> slotIds);

    @Query("SELECT r FROM Reservation r WHERE r.user.id = :userId AND r.timeSlot.id IN :slotIds AND r.status = 'CONFIRMED'")
    List<Reservation> findConfirmedByUserIdAndSlotIds(UUID userId, Collection<UUID> slotIds);

    @Query("SELECT r.participants FROM Reservation r WHERE r.user.id = :userId AND r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED'")
    List<Integer> findUserParticipantsForEvent(UUID userId, UUID eventId);

    /** Any booking row on the event, whatever its status — My Reservations lists cancelled ones too. */
    @Query("SELECT COUNT(r) > 0 FROM Reservation r WHERE r.user.id = :userId AND r.timeSlot.event.id = :eventId")
    boolean existsAnyByUserIdAndEventId(UUID userId, UUID eventId);

    /** A confirmed booking on any day of the event — every day is booked together, so one is enough. */
    @Query("SELECT COUNT(r) > 0 FROM Reservation r WHERE r.user.id = :userId AND r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED'")
    boolean existsConfirmedByUserIdAndEventId(UUID userId, UUID eventId);

    // Invitees who already booked are counted among confirmed — the invitation limit guard
    // must filter them out of the invitation list to avoid double-counting.
    @Query("SELECT r.user.id FROM Reservation r WHERE r.timeSlot.id = :timeSlotId AND r.status = 'CONFIRMED'")
    List<UUID> findConfirmedUserIdsByTimeSlotId(UUID timeSlotId);

    @Query("SELECT DISTINCT r.user.id FROM Reservation r WHERE r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED'")
    List<UUID> findConfirmedUserIdsByEventId(UUID eventId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Reservation r WHERE r.timeSlot.id IN :slotIds")
    void deleteByTimeSlotIds(Collection<UUID> slotIds);

    @Modifying
    @Query("UPDATE Reservation r SET r.status = 'CANCELLED' WHERE r.user.id = :userId AND r.status = 'CONFIRMED'")
    void cancelConfirmedByUserId(UUID userId);

    // Projections (do not load Reservation entities into the session) — used during account
    // deletion to collect affected slots/events BEFORE reservations are cancelled/cascade-deleted.
    @Query("SELECT r.timeSlot.id FROM Reservation r WHERE r.user.id = :userId AND r.status = 'CONFIRMED'")
    List<UUID> findConfirmedSlotIdsByUserId(UUID userId);

    @Query("SELECT DISTINCT r.timeSlot.event.id FROM Reservation r WHERE r.user.id = :userId AND r.status = 'CONFIRMED' AND r.timeSlot.event IS NOT NULL")
    List<UUID> findConfirmedEventIdsByUserId(UUID userId);

    // Admin user card: headline counts. Kept as COUNT queries rather than sizing the lists the
    // history tab loads — the overview is its own endpoint and must not pull entities to count them.
    @Query("SELECT COUNT(r) FROM Reservation r WHERE r.user.id = :userId AND r.status = 'CONFIRMED'")
    long countConfirmedByUserId(UUID userId);

    @Query("SELECT COUNT(r) FROM Reservation r WHERE r.user.id = :userId AND r.status IN ('CANCELLED', 'CANCELLED_BY_ADMIN')")
    long countCancelledByUserId(UUID userId);

    // Admin notifications: new reservations since last "read" (panel badge).
    // Skips reservations added manually by the admin — the dot lights up only for client actions.
    @Query("SELECT COUNT(r) FROM Reservation r WHERE r.status = 'CONFIRMED' AND r.createdAt > :since AND r.createdByAdmin = false")
    int countConfirmedCreatedAfter(Instant since);

    /**
     * Admin statistics: everyone who has ever held a confirmed booking, as one row each.
     *
     * <p>Grouped in SQL rather than counted per user in a loop — the screen needs this for the
     * whole base at once, and the per-user {@code countConfirmedByUserId} above is the shape that
     * turns into one query per account.
     *
     * <p>{@code today}/{@code now} are Warsaw wall-clock and passed in for the same reason every
     * other booking query takes them: slot times in the database are Warsaw local, so "already
     * happened" cannot be asked of the database's own clock. The past test matches
     * {@code findPastByUserId} exactly — the last minute of the slot, not its start.
     */
    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.reservation.UserBookingAggregate(
            r.user.id,
            COUNT(r),
            SUM(CASE WHEN ts.date < :today OR (ts.date = :today AND ts.endTime <= :now) THEN 1 ELSE 0 END),
            MAX(ts.date))
        FROM Reservation r
        JOIN r.timeSlot ts
        WHERE r.status = 'CONFIRMED'
        GROUP BY r.user.id
        """)
    List<UserBookingAggregate> aggregateConfirmedPerUser(LocalDate today, LocalTime now);
}
