-- STAGE 4 (contract). DO NOT RUN without separate, explicit authorization.
-- Run only after: the unique index is valid (002, 3e), the app has soaked on the unique
-- index for the agreed period, and no code path depends on the trigger.
--
-- Once this runs, the database no longer checks for duplicate or blank emails on
-- writers that rely on the trigger alone. The unique index still enforces exact uniqueness,
-- so the trigger is redundant. The blank check is kept.
--
-- Rollback: re-run migrations/001_stage1_email_guard.sql (trigger part only).

SET lock_timeout = '3s';

BEGIN;
DROP TRIGGER IF EXISTS customers_email_guard ON customers;
DROP FUNCTION IF EXISTS customers_email_guard();
COMMIT;
