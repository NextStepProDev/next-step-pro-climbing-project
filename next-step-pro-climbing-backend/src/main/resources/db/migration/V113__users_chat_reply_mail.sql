-- Opt-in (decision 2026-12-11): an account holder may ask for a mail as soon as the team answers in
-- the chat, instead of waiting for the 48 h unseen reminder (V110). Off for everybody, existing
-- accounts included: the privacy policy promised the chat is not mailed beyond that reminder, so
-- only the person themselves may switch this on. Like the reminder, the mail carries no content.
ALTER TABLE users ADD COLUMN chat_reply_mail BOOLEAN NOT NULL DEFAULT FALSE;
