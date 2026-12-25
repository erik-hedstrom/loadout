-- SAMPLE data. All addresses are fictitious (example.com).
BEGIN;
INSERT INTO tenants VALUES (1, 'Acme'), (2, 'Globex');

INSERT INTO customers (id, tenant_id, email, name) OVERRIDING SYSTEM VALUE VALUES
 ( 1, 1, 'ana@example.com',     'Ana'),
 ( 2, 1, 'ana@example.com',     'Ana R'),        -- exact duplicate of 1
 ( 3, 1, 'Ben@Example.com',     'Ben'),
 ( 4, 1, 'Ben@example.com',     'Ben K'),        -- domain-case variant of 3
 ( 5, 1, 'Cara@example.com',    'Cara'),
 ( 6, 1, 'cara@example.com',    'Cara M'),       -- local-part-case variant of 5
 ( 7, 1, 'dev@example.com',     'Dev'),
 ( 8, 1, '  dev@example.com ',  'Dev P'),        -- whitespace variant of 7
 ( 9, 1, NULL,                  'Walk-in A'),
 (10, 1, NULL,                  'Walk-in B'),
 (11, 1, '',                    'Blank A'),
 (12, 1, '   ',                 'Blank B'),
 (13, 2, 'ana@example.com',     'Ana (Globex)'); -- same address, other tenant
SELECT setval(pg_get_serial_sequence('customers', 'id'), 13);

INSERT INTO customer_logins VALUES (1, 'pw-ana'), (3, 'pw-ben'), (5, 'pw-cara'), (6, 'pw-cara-m');
INSERT INTO orders (customer_id, total_cents) VALUES (1, 1200), (2, 800), (4, 4500), (6, 300);
INSERT INTO addresses (customer_id, line1) VALUES (1, '1 Main St'), (2, '9 Side St');
INSERT INTO support_tickets (customer_id, subject) VALUES (4, 'Refund'), (8, 'Login help');
COMMIT;
