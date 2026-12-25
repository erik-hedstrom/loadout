-- Sample source table for the simulation (SQLite stand-in for PostgreSQL).
-- The production PostgreSQL DDL is in DESIGN.md, Appendix A.
--
-- Stable primary key: orders.id (bigint identity; never reused).
-- Timestamp: updated_at, ISO-8601 UTC text here, timestamptz in PostgreSQL.
-- Deletion: HARD DELETE. A deleted row leaves no trace in this table.
CREATE TABLE orders (
  id           INTEGER PRIMARY KEY,
  customer_id  INTEGER NOT NULL,
  status       TEXT    NOT NULL,
  total_cents  INTEGER NOT NULL,
  updated_at   TEXT    NOT NULL
);

-- Day 0 state (before the initial load at 2026-12-20 02:00 UTC)
INSERT INTO orders VALUES (1, 101, 'open', 2500, '2026-12-19T23:00:00Z');
INSERT INTO orders VALUES (2, 102, 'open', 7200, '2026-12-19T23:30:00Z');
INSERT INTO orders VALUES (3, 101, 'open', 1800, '2026-12-19T23:45:00Z');
