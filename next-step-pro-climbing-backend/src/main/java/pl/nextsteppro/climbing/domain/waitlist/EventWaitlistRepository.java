package pl.nextsteppro.climbing.domain.waitlist;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EventWaitlistRepository extends JpaRepository<EventWaitlist, UUID> {

    /** Event twin of {@link WaitlistRepository#findSlotIdById}. */
    @Query("SELECT w.event.id FROM EventWaitlist w WHERE w.id = :id")
    Optional<UUID> findEventIdById(UUID id);

    @Query("SELECT w FROM EventWaitlist w WHERE w.user.id = :userId AND w.event.id = :eventId")
    Optional<EventWaitlist> findByUserIdAndEventId(UUID userId, UUID eventId);

    @Query("SELECT w FROM EventWaitlist w JOIN FETCH w.user WHERE w.event.id = :eventId AND w.status = 'WAITING' ORDER BY w.position ASC")
    List<EventWaitlist> findWaitingByEventIdOrdered(UUID eventId);

    @Query("SELECT w FROM EventWaitlist w JOIN FETCH w.user JOIN FETCH w.event WHERE w.event.id = :eventId AND w.status = :status ORDER BY w.position ASC")
    List<EventWaitlist> findByEventIdAndStatusWithUser(UUID eventId, WaitlistStatus status);

    @Query("SELECT COALESCE(COUNT(w), 0) FROM EventWaitlist w WHERE w.event.id = :eventId AND w.status = 'PENDING_CONFIRMATION'")
    int countPendingConfirmationByEventId(UUID eventId);

    /** Event twin of {@link WaitlistRepository#countOpenOffersBySlotIds}. */
    @Query("""
        SELECT new pl.nextsteppro.climbing.domain.waitlist.OpenOfferCount(w.event.id, COUNT(w))
        FROM EventWaitlist w
        WHERE w.event.id IN :eventIds AND w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline > :now
        GROUP BY w.event.id
        """)
    List<OpenOfferCount> countOpenOffersByEventIds(Collection<UUID> eventIds, Instant now);

    /** Event twin of {@link WaitlistRepository#findSlotIdsWithOpenOfferFor}. */
    @Query("""
        SELECT w.event.id FROM EventWaitlist w
        WHERE w.user.id = :userId AND w.event.id IN :eventIds
          AND w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline > :now
        """)
    List<UUID> findEventIdsWithOpenOfferFor(UUID userId, Collection<UUID> eventIds, Instant now);

    @Query("SELECT w FROM EventWaitlist w JOIN FETCH w.user JOIN FETCH w.event WHERE w.status = 'PENDING_CONFIRMATION' AND w.confirmationDeadline < :now")
    List<EventWaitlist> findExpiredPendingConfirmations(Instant now);

    @Query("SELECT COALESCE(COUNT(w), 0) FROM EventWaitlist w WHERE w.event.id = :eventId AND w.status = 'WAITING' AND w.position <= :position")
    int countWaitingAtOrBeforePosition(UUID eventId, int position);

    @Query("SELECT COALESCE(MAX(w.position), 0) FROM EventWaitlist w WHERE w.event.id = :eventId")
    int findMaxPositionForEvent(UUID eventId);

    @Query("SELECT w FROM EventWaitlist w JOIN FETCH w.event WHERE w.user.id = :userId AND w.status IN ('WAITING', 'PENDING_CONFIRMATION') ORDER BY w.event.startDate ASC")
    List<EventWaitlist> findActiveByUserId(UUID userId);

    /** Every queue entry, any status — the personal-data export. */
    @Query("SELECT w FROM EventWaitlist w JOIN FETCH w.event WHERE w.user.id = :userId ORDER BY w.createdAt ASC")
    List<EventWaitlist> findAllByUserIdWithEvent(UUID userId);

    @Query("SELECT COUNT(w) > 0 FROM EventWaitlist w WHERE w.user.id = :userId AND w.event.id = :eventId AND w.status IN :statuses")
    boolean existsByUserAndEventAndStatuses(UUID userId, UUID eventId, List<WaitlistStatus> statuses);

    // Admin "Waitlists" view: active entries for upcoming/ongoing events
    @Query("""
        SELECT w FROM EventWaitlist w JOIN FETCH w.user JOIN FETCH w.event e
        WHERE w.status IN ('WAITING', 'PENDING_CONFIRMATION') AND e.endDate >= :fromDate
        ORDER BY e.startDate ASC, w.position ASC
        """)
    List<EventWaitlist> findActiveForUpcomingEvents(java.time.LocalDate fromDate);

    // Admin badge: waitlist joins since last "read" (EXPIRED not counted)
    @Query("SELECT COUNT(w) FROM EventWaitlist w WHERE w.createdAt > :since AND w.status <> 'EXPIRED'")
    int countActiveCreatedAfter(Instant since);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM EventWaitlist w WHERE w.event.id = :eventId")
    void deleteByEventId(UUID eventId);
}
