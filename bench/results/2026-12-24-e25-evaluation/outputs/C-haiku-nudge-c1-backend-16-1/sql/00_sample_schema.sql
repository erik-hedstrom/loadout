-- SAMPLE schema for the isolated test database ONLY.
-- ASSUMED engine: PostgreSQL 13+ (not verified; no schema was present in the workspace).
-- Replace with the real schema before using any other file in this folder.

CREATE TABLE accounts (
    id             bigserial PRIMARY KEY,
    owner_user_id  bigint NOT NULL,
    name           text   NOT NULL
);

CREATE TABLE customers (
    id          bigserial PRIMARY KEY,
    account_id  bigint NOT NULL REFERENCES accounts (id),
    email       text,                       -- nullable; no constraint yet
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Example dependent tables that reference customers.
CREATE TABLE orders (
    id           bigserial PRIMARY KEY,
    customer_id  bigint NOT NULL REFERENCES customers (id),
    total_cents  integer NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_tickets (
    id           bigserial PRIMARY KEY,
    customer_id  bigint NOT NULL REFERENCES customers (id),
    subject      text NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);
