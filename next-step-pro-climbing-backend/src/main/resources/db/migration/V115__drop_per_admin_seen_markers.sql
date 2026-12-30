-- Leftovers of the per-admin "seen" markers, replaced by the shared ones in V114 (4.90.22) and kept
-- until now only so that release could be rolled back. Nothing reads or writes them any more.
ALTER TABLE users DROP COLUMN admin_reservations_seen_at;
ALTER TABLE users DROP COLUMN admin_users_seen_at;

-- The coach's side of a training calendar lives in users.calendar_seen_by_team_at. What stays here
-- is an athlete opening their own calendar.
DELETE FROM training_calendar_reads WHERE user_id <> athlete_id;
