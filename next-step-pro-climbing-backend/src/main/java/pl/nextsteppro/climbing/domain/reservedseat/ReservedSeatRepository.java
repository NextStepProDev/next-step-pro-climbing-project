package pl.nextsteppro.climbing.domain.reservedseat;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Invitations (held seats). A "pending" invitation = one whose recipient does not yet have
 * a confirmed reservation on the given slot/event — only those reduce availability, because
 * once the invitee books, their seat is counted among confirmed (not twice).
 */
public interface ReservedSeatRepository extends JpaRepository<ReservedSeat, UUID> {

    /** For an account being deleted, ahead of the cascade: until then its invitations still hold seats. */
    @Modifying
    @Query("DELETE FROM ReservedSeat rs WHERE rs.user.id = :userId")
    void deleteByUserId(UUID userId);

    // ---- Slots ----

    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatCount(rs.timeSlot.id, COUNT(rs))
        FROM ReservedSeat rs
        WHERE rs.timeSlot.id IN :slotIds
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.id = rs.timeSlot.id AND r.status = 'CONFIRMED')
        GROUP BY rs.timeSlot.id
        """)
    List<ReservedSeatCount> countPendingBySlotIds(Collection<UUID> slotIds);

    @Query("""
        SELECT rs.timeSlot.id FROM ReservedSeat rs
        WHERE rs.user.id = :userId AND rs.timeSlot.id IN :slotIds
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.id = rs.timeSlot.id AND r.status = 'CONFIRMED')
        """)
    List<UUID> findUserPendingSlotInviteIds(UUID userId, Collection<UUID> slotIds);

    @Query("""
        SELECT COUNT(rs) FROM ReservedSeat rs
        WHERE rs.timeSlot.id = :slotId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.id = :slotId AND r.status = 'CONFIRMED')
        """)
    int countPendingBySlotId(UUID slotId);

    @Query("""
        SELECT COUNT(rs) FROM ReservedSeat rs
        WHERE rs.timeSlot.id = :slotId AND rs.user.id <> :userId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.id = :slotId AND r.status = 'CONFIRMED')
        """)
    int countPendingBySlotIdExcludingUser(UUID slotId, UUID userId);

    @Query("""
        SELECT COUNT(rs) > 0 FROM ReservedSeat rs
        WHERE rs.timeSlot.id = :slotId AND rs.user.id = :userId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.id = :slotId AND r.status = 'CONFIRMED')
        """)
    boolean existsPendingBySlotIdAndUserId(UUID slotId, UUID userId);

    @Query("SELECT rs FROM ReservedSeat rs JOIN FETCH rs.user WHERE rs.timeSlot.id = :slotId ORDER BY rs.createdAt")
    List<ReservedSeat> findBySlotIdWithUser(UUID slotId);

    // Invitations from the recipient's perspective ("Invitations" section + navbar badge).
    // Shown until the start time — invitees bypass the 12 h pre-slot window.
    @Query("""
        SELECT rs FROM ReservedSeat rs
        JOIN FETCH rs.timeSlot ts
        LEFT JOIN FETCH ts.event
        WHERE rs.user.id = :userId
          AND ts.blocked = false
          AND (ts.date > :today OR (ts.date = :today AND ts.startTime > :now))
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.id = ts.id AND r.status = 'CONFIRMED')
        ORDER BY ts.date, ts.startTime
        """)
    List<ReservedSeat> findUpcomingPendingSlotInvitesByUserId(UUID userId, LocalDate today, LocalTime now);

    // ---- Events ----

    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.reservedseat.ReservedSeatCount(rs.event.id, COUNT(rs))
        FROM ReservedSeat rs
        WHERE rs.event.id IN :eventIds
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.event.id = rs.event.id AND r.status = 'CONFIRMED')
        GROUP BY rs.event.id
        """)
    List<ReservedSeatCount> countPendingByEventIds(Collection<UUID> eventIds);

    @Query("""
        SELECT rs.event.id FROM ReservedSeat rs
        WHERE rs.user.id = :userId AND rs.event.id IN :eventIds
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.event.id = rs.event.id AND r.status = 'CONFIRMED')
        """)
    List<UUID> findUserPendingEventInviteIds(UUID userId, Collection<UUID> eventIds);

    @Query("""
        SELECT COUNT(rs) FROM ReservedSeat rs
        WHERE rs.event.id = :eventId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED')
        """)
    int countPendingByEventId(UUID eventId);

    @Query("""
        SELECT COUNT(rs) FROM ReservedSeat rs
        WHERE rs.event.id = :eventId AND rs.user.id <> :userId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = rs.user.id AND r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED')
        """)
    int countPendingByEventIdExcludingUser(UUID eventId, UUID userId);

    @Query("""
        SELECT COUNT(rs) > 0 FROM ReservedSeat rs
        WHERE rs.event.id = :eventId AND rs.user.id = :userId
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.event.id = :eventId AND r.status = 'CONFIRMED')
        """)
    boolean existsPendingByEventIdAndUserId(UUID eventId, UUID userId);

    @Query("SELECT rs FROM ReservedSeat rs JOIN FETCH rs.user WHERE rs.event.id = :eventId ORDER BY rs.createdAt")
    List<ReservedSeat> findByEventIdWithUser(UUID eventId);

    @Query("""
        SELECT rs FROM ReservedSeat rs
        JOIN FETCH rs.event e
        WHERE rs.user.id = :userId
          AND e.active = true
          AND e.endDate >= :today
          AND NOT EXISTS (SELECT 1 FROM Reservation r
                          WHERE r.user.id = :userId AND r.timeSlot.event.id = e.id AND r.status = 'CONFIRMED')
        ORDER BY e.startDate
        """)
    List<ReservedSeat> findUpcomingPendingEventInvitesByUserId(UUID userId, LocalDate today);

    /** Every seat held for the user, past and used ones included — the personal-data export. */
    @Query("""
        SELECT rs FROM ReservedSeat rs
        LEFT JOIN FETCH rs.timeSlot ts
        LEFT JOIN FETCH ts.event
        LEFT JOIN FETCH rs.event
        WHERE rs.user.id = :userId
        ORDER BY rs.createdAt
        """)
    List<ReservedSeat> findAllByUserIdWithTarget(UUID userId);
}
