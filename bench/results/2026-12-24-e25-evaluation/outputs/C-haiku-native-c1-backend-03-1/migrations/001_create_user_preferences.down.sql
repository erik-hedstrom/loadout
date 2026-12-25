-- Reverses 001_create_user_preferences.sql. Deletes all saved preferences.
-- NOT APPLIED. Run only after review and approval.

BEGIN;

DROP TABLE IF EXISTS user_preferences;

COMMIT;
