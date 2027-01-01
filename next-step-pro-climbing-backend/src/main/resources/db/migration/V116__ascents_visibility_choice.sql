-- The public "Recent ascents" list shows a person's full name, and until now everybody was on it
-- unless they switched it off (V83). From now on each climber decides once, when saving their
-- first ascent, and publishing requires the statement that they are at least 16.

-- FALSE = never asked: nothing of theirs is public and the next new ascent asks them.
ALTER TABLE users ADD COLUMN ascents_visibility_chosen BOOLEAN NOT NULL DEFAULT false;
-- When they stated they are at least 16. NULL for everybody listed before this migration.
ALTER TABLE users ADD COLUMN ascents_age_confirmed_at TIMESTAMPTZ;

-- People with a logbook keep their current setting and are not asked (the owner knows them all to
-- be over 16). Whoever had switched the list off has already answered too.
UPDATE users u
SET ascents_visibility_chosen = true
WHERE u.ascents_public = false
   OR EXISTS (SELECT 1 FROM climbing_ascents a WHERE a.athlete_id = u.id);

-- Everybody else has nothing published yet, so this only takes away the old default.
UPDATE users SET ascents_public = false WHERE ascents_visibility_chosen = false;
ALTER TABLE users ALTER COLUMN ascents_public SET DEFAULT false;

-- Deliberately no CHECK tying the two flags together: the previous release writes
-- ascents_public = true for every new account, so after a rollback it would refuse registration.
-- The application treats "public but never chosen" as private instead.

COMMENT ON COLUMN users.ascents_public IS
    'Whether this climber''s ascents appear on the public list, by name. Off until they choose it.';
