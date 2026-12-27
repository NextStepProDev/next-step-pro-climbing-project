package pl.nextsteppro.climbing.domain.teamseen;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;

public interface TeamSeenMarkerRepository extends JpaRepository<TeamSeenMarker, TeamSeenTopic> {

    /** The migration creates a row for every topic, so the fallback only covers a hand-emptied table. */
    default Instant seenAt(TeamSeenTopic topic) {
        return findById(topic).map(TeamSeenMarker::getSeenAt).orElse(Instant.EPOCH);
    }

    /** {@code at} comes from the JVM clock, like the timestamps it is compared with. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TeamSeenMarker m SET m.seenAt = :at WHERE m.topic = :topic")
    void markSeen(TeamSeenTopic topic, Instant at);
}
