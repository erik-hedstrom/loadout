-- TEST FIXTURES. Isolated test database only. Never run against real data.
-- Covers: exact duplicates across accounts, case variants, whitespace variants,
-- NULLs, blank and whitespace-only values, unique values, and dependent rows.

INSERT INTO accounts (id, owner_user_id, name) VALUES
    (1, 100, 'Acme'),
    (2, 200, 'Globex'),
    (3, 300, 'Initech');
SELECT setval('accounts_id_seq', 3);

INSERT INTO customers (id, account_id, email, created_at) VALUES
    ( 1, 1, 'ann@example.com',   '2026-01-01'),  -- exact dup group A (with 2)
    ( 2, 2, 'ann@example.com',   '2026-02-01'),  -- same address, different account
    ( 3, 1, 'Bob@Example.com',   '2026-01-02'),  -- case variant of 4 (NOT exact dup)
    ( 4, 1, 'bob@example.com',   '2026-01-03'),
    ( 5, 2, ' carl@example.com', '2026-01-04'),  -- leading-space variant of 6
    ( 6, 2, 'carl@example.com',  '2026-01-05'),
    ( 7, 3, NULL,                '2026-01-06'),  -- NULLs never conflict
    ( 8, 3, NULL,                '2026-01-07'),
    ( 9, 3, '',                  '2026-01-08'),  -- blank
    (10, 3, '   ',              '2026-01-09'),  -- whitespace-only blank
    (11, 1, 'dee@example.com',   '2026-01-10');  -- unique
SELECT setval('customers_id_seq', 11);

INSERT INTO orders (customer_id, total_cents) VALUES
    (1, 1500), (1, 2500),   -- customer 1 has 2 orders
    (2, 900),
    (5, 4000);
INSERT INTO support_tickets (customer_id, subject) VALUES
    (2, 'Refund request');
