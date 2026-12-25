-- Community workshop booking: PostgreSQL schema (v1)
-- Requires PostgreSQL 13+ and the btree_gist extension (for '=' on uuid inside a GiST exclusion constraint).

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- Members (accounts). Role is 'member' or 'admin' (admin is an assumption; see design doc).
CREATE TABLE members (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email           text NOT NULL UNIQUE,
    display_name    text NOT NULL,
    password_hash   text NOT NULL,
    role            text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- Bookable equipment.
CREATE TABLE equipment (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name                text NOT NULL UNIQUE,
    description         text,
    is_bookable         boolean NOT NULL DEFAULT true,   -- false = out of service
    min_minutes         integer NOT NULL DEFAULT 30  CHECK (min_minutes > 0),
    max_minutes         integer NOT NULL DEFAULT 240 CHECK (max_minutes >= min_minutes),
    requires_induction  boolean NOT NULL DEFAULT false,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Which members are qualified for equipment that requires induction.
CREATE TABLE member_qualifications (
    member_id       uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    equipment_id    uuid NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
    granted_at      timestamptz NOT NULL DEFAULT now(),
    granted_by      uuid REFERENCES members(id),
    PRIMARY KEY (member_id, equipment_id)
);

-- Reservations.
-- period is a half-open range [start, end) in UTC.
--   * Adjacent bookings (10:00-12:00 and 12:00-14:00) do not overlap.
--   * Only 'active' rows take part in the exclusion constraint, so cancelled rows free the slot.
CREATE TABLE reservations (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id    uuid NOT NULL REFERENCES equipment(id),
    member_id       uuid NOT NULL REFERENCES members(id),
    period          tstzrange NOT NULL,
    status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    cancelled_at    timestamptz,
    cancelled_by    uuid REFERENCES members(id),
    cancel_reason   text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT period_nonempty CHECK (NOT isempty(period) AND lower_inc(period) AND NOT upper_inc(period)),
    CONSTRAINT cancelled_fields CHECK (
        (status = 'active' AND cancelled_at IS NULL)
        OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
    ),

    -- The core rule: no two ACTIVE reservations may overlap on the same equipment.
    CONSTRAINT no_overlapping_active_reservations
        EXCLUDE USING gist (equipment_id WITH =, period WITH &&)
        WHERE (status = 'active')
);

-- Speeds up "my bookings" and admin lists.
CREATE INDEX reservations_member_idx ON reservations (member_id, lower(period));
CREATE INDEX reservations_equipment_idx ON reservations (equipment_id, status);

-- Example: build a reservation period from local-zone input.
-- The app converts workshop-local time to UTC, then:
--   INSERT INTO reservations (equipment_id, member_id, period)
--   VALUES ($1, $2, tstzrange($3::timestamptz, $4::timestamptz, '[)'));
--
-- Example: cancel (frees the slot immediately).
--   UPDATE reservations
--      SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2, updated_at = now()
--    WHERE id = $1 AND status = 'active';
--
-- Example: conflict lookup for the friendly message (pre-check only; the constraint is authoritative).
--   SELECT lower(period) AS starts_at, upper(period) AS ends_at
--     FROM reservations
--    WHERE equipment_id = $1 AND status = 'active' AND period && tstzrange($2, $3, '[)')
--    ORDER BY lower(period);
--
-- Concurrency note for the create transaction: take a per-member advisory lock before counting
-- that member's future bookings, so two parallel requests cannot both pass the "max 3" limit:
--   SELECT pg_advisory_xact_lock(hashtext($member_id::text));
