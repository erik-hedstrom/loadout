-- Sample rows for workspace ws_1, for a fresh table (identity ids 1..12).
-- Explicit created_at values model shared timestamps and a soft-deleted row.
-- Production code never supplies created_at; the column default is now().

INSERT INTO activity_events
    (workspace_id, actor_id, type, object_type, object_id, created_at, deleted_at)
VALUES
    ('ws_1', 'u_ann', 'comment.created',  'task', 't_1', '2026-12-24 08:00:00+00', NULL),  -- id 1
    ('ws_1', 'u_bob', 'task.completed',   'task', 't_2', '2026-12-24 08:10:00+00', NULL),  -- id 2
    ('ws_1', 'u_ann', 'member.joined',    'user', 'u_cy','2026-12-24 08:20:00+00', NULL),  -- id 3
    ('ws_1', 'u_bob', 'comment.created',  'task', 't_3', '2026-12-24 08:30:00+00', NULL),  -- id 4  tie group at 08:30
    ('ws_1', 'u_cy',  'comment.created',  'task', 't_3', '2026-12-24 08:30:00+00', NULL),  -- id 5
    ('ws_1', 'u_ann', 'file.uploaded',    'doc',  'd_9', '2026-12-24 08:30:00+00', NULL),  -- id 6
    ('ws_1', 'u_cy',  'comment.created',  'task', 't_2', '2026-12-24 08:45:00+00', NULL),  -- id 7
    ('ws_1', 'u_ann', 'comment.created',  'task', 't_4', '2026-12-24 08:50:00+00', NULL),  -- id 8
    ('ws_1', 'u_bob', 'comment.created',  'task', 't_5', '2026-12-24 08:55:00+00', '2026-12-24 09:30:00+00'), -- id 9 soft-deleted
    ('ws_1', 'u_cy',  'task.completed',   'task', 't_5', '2026-12-24 09:00:00+00', NULL),  -- id 10 tie group at 09:00
    ('ws_1', 'u_ann', 'comment.created',  'task', 't_1', '2026-12-24 09:00:00+00', NULL),  -- id 11
    ('ws_1', 'u_bob', 'comment.created',  'task', 't_6', '2026-12-24 09:10:00+00', NULL);  -- id 12

-- Later write, simulating activity that arrives while a browse is open.
-- Run after the first page has been served with as_of = 2026-12-24 09:20:00.250000+00.
-- It is excluded from that snapshot and counted by new-count once settled.
INSERT INTO activity_events
    (workspace_id, actor_id, type, object_type, object_id, created_at)
VALUES
    ('ws_1', 'u_ann', 'comment.created', 'task', 't_7', '2026-12-24 09:21:00+00');  -- id 13
