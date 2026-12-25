-- Representative data. Save/read as UTF-8.
SET client_encoding = 'UTF8';
INSERT INTO tenants VALUES (1,'acme'), (2,'globex');
INSERT INTO accounts VALUES (10,1);
INSERT INTO customers (id, tenant_id, email, deleted_at) OVERRIDING SYSTEM VALUE VALUES
 (1,1,'ana@example.com',NULL), (2,1,'Ana@Example.com',NULL),          -- case variant
 (3,1,' bo@example.com ',NULL), (4,1,'bo@example.com',NULL),          -- padding
 (5,1,'cy@example.com',NULL),  (6,1,'cy@example.com',NULL),           -- exact
 (7,2,'ana@example.com',NULL),                                        -- other tenant
 (8,1,NULL,NULL), (9,1,NULL,NULL), (10,1,'',NULL), (11,1,'   ',NULL), -- null / blank
 (12,1,'d.ee@example.com',NULL), (13,1,'dee@example.com',NULL), (14,1,'dee+shop@example.com',NULL),
 (15,1,'Émil@example.com',NULL), (16,1,'émil@example.com',NULL),
 (17,1,'fay@example.com',now()), (18,1,'fay@example.com',NULL);       -- archived + active
SELECT setval(pg_get_serial_sequence('customers','id'), 100);

INSERT INTO auth_identities (customer_id, provider, subject, password_hash) VALUES
 (1,'password','1','h1'), (2,'google','g-2',NULL), (4,'password','4','h4'), (5,'password','5','h5');
INSERT INTO account_members VALUES (10,1,'owner');
INSERT INTO orders (customer_id, total_cents) VALUES (1,500), (1,700), (1,900), (2,100), (4,250);
INSERT INTO addresses (customer_id, line1) VALUES (3,'1 Sample St');
INSERT INTO payment_methods (customer_id, processor_ref) VALUES (1,'pm_sample');
