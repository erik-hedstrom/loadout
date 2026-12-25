-- Workshop equipment booking schema (PostgreSQL 14+)
-- The overlap rule is enforced here, so it holds regardless of application path.

CREATE EXTENSION IF NOT EXISTS btree_gist;  -- lets EXCLUDE combine equality (equipment_id) with range overlap

CREATE TABLE member (
    id             BIGSERIAL PRIMARY KEY,
    name           TEXT        NOT NULL,
    email          TEXT        NOT NULL UNIQUE,
    password_hash  TEXT        NOT NULL,
    role           TEXT        NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
    status         TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE equipment (
    id                BIGSERIAL PRIMARY KEY,
    name              TEXT        NOT NULL,
    category          TEXT,
    status            TEXT        NOT NULL DEFAULT 'available'
                      CHECK (status IN ('available', 'maintenance', 'retired')),
    requires_training BOOLEAN     NOT NULL DEFAULT false,   -- decision D6
    buffer_minutes    INT         NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0),  -- decision D4
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE training_record (
    member_id    BIGINT NOT NULL REFERENCES member(id),
    equipment_id BIGINT NOT NULL REFERENCES equipment(id),
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    granted_by   BIGINT REFERENCES member(id),
    PRIMARY KEY (member_id, equipment_id)
);

CREATE TABLE booking (
    id            BIGSERIAL PRIMARY KEY,
    equipment_id  BIGINT      NOT NULL REFERENCES equipment(id),
    member_id     BIGINT      NOT NULL REFERENCES member(id),
    start_at      TIMESTAMPTZ NOT NULL,              -- UTC instant
    end_at        TIMESTAMPTZ NOT NULL,              -- UTC instant
    status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    note          TEXT,
    version       INT         NOT NULL DEFAULT 1,    -- optimistic lock for edits
    cancelled_at  TIMESTAMPTZ,
    cancelled_by  BIGINT REFERENCES member(id),
    cancel_reason TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT booking_positive_range CHECK (end_at > start_at),
    CONSTRAINT booking_cancel_fields  CHECK (
        (status = 'active' AND cancelled_at IS NULL)
     OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
    ),

    -- Core invariant: no two ACTIVE bookings on the same equipment may overlap.
    -- Half-open range [start, end): back-to-back bookings do not conflict.
    -- Cancelled rows are excluded, so a cancelled slot is free immediately.
    -- To add a per-equipment buffer (D4), widen the range by buffer_minutes here
    -- or in a trigger; default is 0.
    CONSTRAINT booking_no_overlap EXCLUDE USING gist (
        equipment_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (status = 'active')
);

CREATE INDEX booking_member_start_idx ON booking (member_id, start_at);
CREATE INDEX booking_equipment_start_idx ON booking (equipment_id, start_at);

CREATE TABLE audit_event (
    id        BIGSERIAL PRIMARY KEY,
    actor_id  BIGINT REFERENCES member(id),
    action    TEXT        NOT NULL,        -- e.g. 'booking.create', 'booking.cancel', 'access.denied'
    entity    TEXT        NOT NULL,
    entity_id BIGINT,
    detail    JSONB,
    at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Example usage: a member books 10:00-11:00 local (Europe/London, BST in summer) = 09:00Z.
-- The application converts local input to UTC before inserting.
--
-- INSERT INTO booking (equipment_id, member_id, start_at, end_at)
-- VALUES (1, 42, '2026-07-01 09:00:00+00', '2026-07-01 10:00:00+00');
--
-- A conflicting insert raises SQLSTATE 23P01 (exclusion_violation). The application
-- maps that to: "That time is no longer free on this equipment. Please pick another time."
--
-- Optimistic-lock edit (fails with 0 rows updated if someone else changed it first):
-- UPDATE booking SET start_at = $1, end_at = $2, version = version + 1, updated_at = now()
--  WHERE id = $3 AND version = $4 AND status = 'active' AND member_id = $5;
