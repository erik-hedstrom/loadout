-- Pre-existing "dirty" data, loaded BEFORE any migration runs.
-- Expected under the proposed rule (exact match, NULL excluded, blank counted as a value):
--   exact conflict groups: 'dup@example.com' (2 accounts), '' (2 accounts), 'old@example.com' (1 soft-deleted + 1 live)  => 3
-- Case/whitespace variants (informational, NOT conflicts under the exact rule):
--   'Ana@Example.com' / 'ana@example.com'; ' bob@example.com' / 'bob@example.com'  => 2 variant groups

INSERT INTO customers (account_id, name, email, deleted_at) VALUES
  (1, 'dup-a',    'dup@example.com',  NULL),
  (2, 'dup-b',    'dup@example.com',  NULL),
  (1, 'ana-up',   'Ana@Example.com',  NULL),
  (1, 'ana-low',  'ana@example.com',  NULL),
  (1, 'bob-sp',   ' bob@example.com', NULL),
  (1, 'bob',      'bob@example.com',  NULL),
  (1, 'blank-a',  '',                 NULL),
  (2, 'blank-b',  '',                 NULL),
  (1, 'null-a',   NULL,               NULL),
  (1, 'null-b',   NULL,               NULL),
  (1, 'old-del',  'old@example.com',  now()),
  (1, 'old-live', 'old@example.com',  NULL);

-- Dependent records
INSERT INTO orders (customer_id, total_cents) SELECT id, 1000 FROM customers WHERE name = 'dup-a';
INSERT INTO orders (customer_id, total_cents) SELECT id, 2500 FROM customers WHERE name = 'dup-a';
INSERT INTO orders (customer_id, total_cents) SELECT id,  999 FROM customers WHERE name = 'dup-b';
INSERT INTO orders (customer_id, total_cents) SELECT id, 4200 FROM customers WHERE name = 'old-live';
INSERT INTO support_tickets (customer_id, subject) SELECT id, 'cannot log in' FROM customers WHERE name = 'dup-b';
INSERT INTO customer_identities (customer_id, provider, subject) SELECT id, 'google', 'g-123' FROM customers WHERE name = 'dup-b';
