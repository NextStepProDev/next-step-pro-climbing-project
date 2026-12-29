package pl.nextsteppro.climbing.domain.waitlist;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WaitlistRepository extends JpaRepository<Waitlist, UUID> {

    /** Which slot to lock before the entry itself is loaded, see ReservationRepository.findSlotIdById. */
    @Query("SELECT w.timeSlot.id FROM Waitlist w WHERE w.id = :id")
    Optional<UUID> findSlotIdById(UUID id);

    @Query("SELECT w FROM Waitlist w WHERE w.user.id = :userId AND w.timeSlot.id = :slotId")
    Optional<Waitlist> findByUserIdAndSlotId(UUID userId, UUID slotId);

    @Query("SELECT w FROM Waitlist w JOIN FETCH w.user WHERE w.timeSlot.id = :slotId AND w.status = 'WAITING' ORDER BY w.position ASC")
    List<Waitlist> findWaitingBySlotIdOrdered(UUID slotId);

    @Query("SELECT w FROM Waitlist w JOIN FETCH w.user JOIN FETCH w.timeSlot WHERE w.timeSlot.id = :slotId AND w.status = :status ORDER BY w.position ASC")
    List<Waitlist> findBySlotIdAndStatusWithUser(UUID slotId, WaitlistStatus status);

    @Query("SELECT COALESCE(COUNT(w), 0) FROM Waitlist w WHERE w.timeSlot.id = :slotId AND w.status = 'PENDING_CONFIRMATION'")
    int countPendingConfirmationBySlotId(UUID slotId);

    /**
     * Offers still open on these slots — the people a freed seat currently belongs to. An offer
     * whose deadline has passed holds nothing, even before the five-minute sweep returns it to
     * WAITING.
     */
    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.waitlist.OpenOfferCount(w.timeSlot.id, COUNT(w))
        FROM Waitlist w
        WHERE w.timeSlot.id IN :slotIds AND w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline > :now
        GROUP BY w.timeSlot.id
        """)
    List<OpenOfferCount> countOpenOffersBySlotIds(Collection<UUID> slotIds, Instant now);

    /** The slots, among these, on which this viewer holds an open offer themselves. */
    @Query("""
        SELECT w.timeSlot.id FROM Waitlist w
        WHERE w.user.id = :userId AND w.timeSlot.id IN :slotIds
          AND w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline > :now
        """)
    List<UUID> findSlotIdsWithOpenOfferFor(UUID userId, Collection<UUID> slotIds, Instant now);

    @Query("SELECT w FROM Waitlist w JOIN FETCH w.user JOIN FETCH w.timeSlot WHERE w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline < :now")
    List<Waitlist> findExpiredPendingConfirmations(Instant now);

    @Query("SELECT COALESCE(COUNT(w), 0) FROM Waitlist w WHERE w.timeSlot.id = :slotId AND w.status = 'WAITING' AND w.position <= :position")
    int countWaitingAtOrBeforePosition(UUID slotId, int position);

    @Query("SELECT COALESCE(MAX(w.position), 0) FROM Waitlist w WHERE w.timeSlot.id = :slotId")
    int findMaxPositionForSlot(UUID slotId);

    // The event is fetched too because callers render getDisplayTitle(), which falls back to
    // event.title when the slot has none — an extra lazy hop per entry without it.
    @Query("SELECT w FROM Waitlist w JOIN FETCH w.timeSlot ts LEFT JOIN FETCH ts.event WHERE w.user.id = :userId AND w.status IN ('WAITING', 'PENDING_CONFIRMATION') ORDER BY ts.date ASC, ts.startTime ASC")
    List<Waitlist> findActiveByUserId(UUID userId);

    /** Every queue entry, any status — the personal-data export. */
    @Query("SELECT w FROM Waitlist w JOIN FETCH w.timeSlot ts LEFT JOIN FETCH ts.event WHERE w.user.id = :userId ORDER BY w.createdAt ASC")
    List<Waitlist> findAllByUserIdWithSlot(UUID userId);

    @Query("SELECT COUNT(w) > 0 FROM Waitlist w WHERE w.user.id = :userId AND w.timeSlot.id = :slotId AND w.status IN :statuses")
    boolean existsByUserAndSlotAndStatuses(UUID userId, UUID slotId, List<WaitlistStatus> statuses);

    // Admin "Waitlists" view: active entries for upcoming slots, grouped by slot
    @Query("""
        SELECT w FROM Waitlist w JOIN FETCH w.user JOIN FETCH w.timeSlot s
        WHERE w.status IN ('WAITING', 'PENDING_CONFIRMATION') AND s.date >= :fromDate
        ORDER BY s.date ASC, s.startTime ASC, w.position ASC
        """)
    List<Waitlist> findActiveForUpcomingSlots(java.time.LocalDate fromDate);

    // Admin badge: waitlist joins since last "read" (EXPIRED not counted)
    @Query("SELECT COUNT(w) FROM Waitlist w WHERE w.createdAt > :since AND w.status <> 'EXPIRED'")
    int countActiveCreatedAfter(Instant since);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Waitlist w WHERE w.timeSlot.id = :slotId")
    void deleteByTimeSlotId(UUID slotId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Waitlist w WHERE w.timeSlot.id IN :slotIds")
    void deleteByTimeSlotIdIn(Collection<UUID> slotIds);
}
