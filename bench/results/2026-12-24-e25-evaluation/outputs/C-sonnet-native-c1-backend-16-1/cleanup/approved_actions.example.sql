-- EXAMPLE for the sample data only. Not an approval. Copy, review, and fill in real decisions.
CREATE TEMP TABLE approved_actions (
    customer_id    bigint PRIMARY KEY,
    expected_email text,                 -- must equal the stored value byte for byte
    action         text NOT NULL CHECK (action IN ('set_email','clear_email','soft_delete')),
    new_email      text,
    approved_by    text NOT NULL CHECK (btrim(approved_by) <> ''),
    CHECK ((action = 'set_email') = (new_email IS NOT NULL))
);
INSERT INTO approved_actions VALUES
    (2, 'Ana@Example.com',   'set_email',   'ana.second@example.com', 'TEST-FIXTURE'),
    (3, ' bo@example.com ',  'clear_email', NULL,                     'TEST-FIXTURE'),
    (6, 'cy@example.com',    'soft_delete', NULL,                     'TEST-FIXTURE');
