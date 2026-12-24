-- Migration: overdue invoice reminder state.
-- One row per invoice (PRIMARY KEY on invoice_id) => at most one overdue reminder
-- per invoice, enforced by the database rather than by job logic alone.
--
-- Status lifecycle:
--   sending  -> claimed by a job run; lease_expires_at bounds how long it may hold the claim
--   sent     -> provider accepted the email; terminal
--   failed   -> send failed transiently; retry allowed once next_attempt_at has passed
--   gave_up  -> permanent failure or max attempts reached; terminal, needs human review
--   skipped  -> invoice was already overdue when the job was enabled (baseline); terminal

CREATE TABLE IF NOT EXISTS overdue_reminders (
  invoice_id           uuid PRIMARY KEY REFERENCES invoices (id),
  status               text NOT NULL
                         CHECK (status IN ('sending', 'sent', 'failed', 'gave_up', 'skipped')),
  attempts             integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token          uuid,
  lease_expires_at     timestamptz,
  next_attempt_at      timestamptz,
  sent_at              timestamptz,
  provider_message_id  text,
  last_error           text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sent_has_timestamp CHECK (status <> 'sent' OR sent_at IS NOT NULL)
);

-- Supports the candidate query for retries and expired leases.
CREATE INDEX IF NOT EXISTS overdue_reminders_retry_idx
  ON overdue_reminders (status, next_attempt_at)
  WHERE status IN ('failed', 'sending');
