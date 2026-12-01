-- One account per mailbox, whatever case the address was typed in (decision 2026-12-01, see
-- domain/user/Emails). The application now stores and looks up every address lowercased and
-- trimmed; this brings any older row into the same form and lets the database hold the rule.
--
-- Checked on production before writing this (2026-12-01): 22 accounts, none differing from
-- another only by case, none with an upper-case letter or surrounding spaces - so the UPDATE
-- changes nothing there today and the unique index cannot collide. On a database where two
-- accounts did differ only by case the index would fail and stop the migration, which is the
-- right outcome: choosing which account survives is a decision about people, not a migration.

UPDATE users SET email = lower(btrim(email)) WHERE email <> lower(btrim(email));

-- The plain UNIQUE (email) stays; this one also refuses an address that differs only by case,
-- should any future path write one without going through Emails.normalize.
CREATE UNIQUE INDEX uk_users_email_lower ON users (lower(email));
