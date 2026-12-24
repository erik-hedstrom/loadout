-- Overdue invoice reminders: delivery ledger.
--
-- NOT APPLIED. Review, then apply to real data only with explicit approval.
--
-- Assumes existing tables (names/columns to confirm against the real schema):
--   invoices(id bigint pk, customer_id bigint, number text, status text,
--            amount_due_cents bigint, due_date date)
--   customers(id bigint pk, email text)
--
-- One row per invoice per reminder kind. The UNIQUE constraint is what makes
-- "one overdue reminder per invoice" hold even when several runners race.

CREATE TABLE IF NOT EXISTS invoice_reminders (
  id                  bigserial PRIMARY KEY,
  invoice_id          bigint      NOT NULL REFERENCES invoices (id),
  kind                text        NOT NULL CHECK (kind = 'overdue'),
  status              text        NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts            integer     NOT NULL DEFAULT 0,
  next_attempt_at     timestamptz NOT NULL DEFAULT now(),
  lease_owner         text,
  lease_expires_at    timestamptz,
  provider_message_id text,
  last_error          text,
  sent_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoice_reminders_one_per_kind UNIQUE (invoice_id, kind)
);

-- Keeps the claim query cheap: only pending/sending rows are ever scanned.
CREATE INDEX IF NOT EXISTS invoice_reminders_claimable_idx
  ON invoice_reminders (next_attempt_at)
  WHERE status IN ('pending', 'sending');
