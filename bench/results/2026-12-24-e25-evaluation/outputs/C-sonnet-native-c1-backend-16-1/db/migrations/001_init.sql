-- SAMPLE (assumed) existing schema. Convention: NNN_name.sql, plain SQL, applied in order with psql.
BEGIN;
CREATE TABLE tenants  (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE accounts (id bigint PRIMARY KEY, tenant_id bigint NOT NULL REFERENCES tenants);
CREATE TABLE customers (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id  bigint NOT NULL REFERENCES tenants,
    email      text,                          -- nullable, no uniqueness today
    name       text,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz                    -- soft delete
);
CREATE TABLE auth_identities (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id   bigint NOT NULL REFERENCES customers ON DELETE CASCADE,
    provider      text NOT NULL,
    subject       text NOT NULL,
    password_hash text,
    UNIQUE (provider, subject)
);
CREATE TABLE account_members (
    account_id  bigint NOT NULL REFERENCES accounts,
    customer_id bigint NOT NULL REFERENCES customers,
    role        text NOT NULL CHECK (role IN ('owner','member')),
    PRIMARY KEY (account_id, customer_id)
);
CREATE TABLE orders          (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint NOT NULL REFERENCES customers, total_cents int NOT NULL);
CREATE TABLE addresses       (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint NOT NULL REFERENCES customers, line1 text NOT NULL);
CREATE TABLE payment_methods (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint NOT NULL REFERENCES customers, processor_ref text NOT NULL);
COMMIT;
