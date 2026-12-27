package pl.nextsteppro.climbing.domain.teamseen;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * When somebody on the team last looked at one tab of the admin panel. Shared by all admins: what
 * one of them has read is not news to the others. The per-athlete counterpart is
 * {@code users.calendar_seen_by_team_at}.
 */
@Entity
@Table(name = "team_seen_markers")
public class TeamSeenMarker {

    @Id
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private TeamSeenTopic topic;

    @Column(name = "seen_at", nullable = false)
    private Instant seenAt;

    protected TeamSeenMarker() {}

    public Instant getSeenAt() {
        return seenAt;
    }
}
