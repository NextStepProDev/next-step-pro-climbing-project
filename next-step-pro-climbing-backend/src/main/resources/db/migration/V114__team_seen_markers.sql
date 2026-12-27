-- "Seen" markers of the admin panel become shared by the whole team (decision 2026-12-27).
-- They used to be per admin, so a second admin was greeted by everything the first had already
-- dealt with. Messages (contact_conversations.staff_read_at) have been shared from the start.
--
-- A marker of its own, not MAX() over the admins' rows: a newly created admin account would move
-- that maximum forward and swallow notifications nobody had read, and demoting or deleting the
-- admin who had read everything would bring them all back.
CREATE TABLE team_seen_markers (
    topic   VARCHAR(20) PRIMARY KEY,
    seen_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_team_seen_markers_topic CHECK (topic IN ('RESERVATIONS', 'USERS'))
);

-- Starts from the latest look any admin had, so the deploy lights nothing that was already read.
-- A marker equal to the account's creation is a default, not a look: that admin never opened the tab.
INSERT INTO team_seen_markers (topic, seen_at)
SELECT 'RESERVATIONS', COALESCE(MAX(admin_reservations_seen_at), now()) FROM users
WHERE role = 'ADMIN' AND admin_reservations_seen_at > created_at + INTERVAL '1 minute'
UNION ALL
SELECT 'USERS', COALESCE(MAX(admin_users_seen_at), now()) FROM users
WHERE role = 'ADMIN' AND admin_users_seen_at > created_at + INTERVAL '1 minute';

-- When anybody on the team last opened this athlete's training calendar. NULL = never.
ALTER TABLE users ADD COLUMN calendar_seen_by_team_at TIMESTAMPTZ;

UPDATE users a SET calendar_seen_by_team_at = (
    SELECT MAX(r.seen_at)
    FROM training_calendar_reads r
    JOIN users viewer ON viewer.id = r.user_id AND viewer.role = 'ADMIN'
    WHERE r.athlete_id = a.id
);

-- Left in place, unused from now on: users.admin_reservations_seen_at, users.admin_users_seen_at
-- and the coach rows of training_calendar_reads (user_id <> athlete_id). The previous version of
-- the application still needs them, so a rollback keeps working.
