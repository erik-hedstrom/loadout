# Community Workshop Equipment Booking: Design

Status: draft for review. Decisions that need the workshop's input are in section 9.

## 1. Assumptions

- **Admin role (assumption, flagged):** a minimal admin role is used by 1–3 trusted staff. Admins manage equipment, suspend members, and can edit or cancel any booking. There is no finer-grained staff role.
- One workshop, one physical location, one time zone (set in configuration).
- Scale: under 500 members, under 100 pieces of equipment, under 200 bookings per day. One web app and one PostgreSQL database. No need for horizontal scaling.
- A reservation covers one piece of equipment and one continuous time block. No recurring bookings, no multi-item bookings, no waitlist in v1.
- Members sign up with email and password, or by invitation. The choice is in section 9.
- No payments, no consumables, no no-show penalties in v1.

## 2. Main screens

**Member**

| # | Screen | Purpose |
|---|---|---|
| M1 | Sign in / register | Account access. Suspended accounts see a clear message. |
| M2 | Equipment list | Browse equipment, filter by category, see "free now" or "booked until HH:MM" today. |
| M3 | Availability (per equipment) | Day view: a 15-minute timeline from opening to closing. Booked blocks are shaded, free blocks are selectable. Week view is a stretch goal. |
| M4 | New booking | Date, start, end, optional note. Shows an advisory conflict check before submit. Submit is the authoritative check. |
| M5 | My bookings | Upcoming and past bookings, with Edit and Cancel where allowed. |
| M6 | Booking detail / edit | Change start, end, or note. Same rules as creation, excluding the booking itself. |
| M7 | Account | Name, password change. |

**Administrator** (in addition to M1–M7)

| # | Screen | Purpose |
|---|---|---|
| A1 | Equipment admin | Add or edit equipment, set Available / Retired, set induction requirement and duration limits. |
| A2 | All reservations | Filter by equipment, date, or member. Edit or cancel any booking, with a reason. |
| A3 | Member admin | List members, suspend or reactivate, grant induction eligibility. |
| A4 | Audit log | Read-only list of admin actions and booking changes. |

## 3. Roles and permissions

Authorization is enforced on the server for every endpoint. Hiding a button in the UI is not a control.

| Action | Anonymous | Member | Admin |
|---|---|---|---|
| View equipment and availability (no names) | No | Yes | Yes |
| See who booked a slot | No | Own bookings only | All |
| Create booking for self | No | Yes, if rules pass | Yes |
| Edit own booking | No | Yes, only if it has not started | Yes, any booking |
| Cancel own booking | No | Yes, only if it has not started | Yes, any booking |
| Edit or cancel another member's booking | No | No (403) | Yes |
| Create booking for another member | No | No | Yes (optional, see section 9) |
| Manage equipment | No | No | Yes |
| Suspend members, grant eligibility | No | No | Yes |

Server rules:
- The client never sends `member_id` as authority. The server takes the member from the session.
- A suspended member is treated as having no booking rights, but can still read their own history.
- Every admin action and every booking change writes an audit row with actor, action, target, and time.

## 4. Data model

All timestamps are `timestamptz`, stored in UTC.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE members (
  id             bigserial PRIMARY KEY,
  email          text NOT NULL UNIQUE,
  display_name   text NOT NULL,
  password_hash  text NOT NULL,
  role           text NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE equipment (
  id                    bigserial PRIMARY KEY,
  name                  text NOT NULL,
  category              text NOT NULL,
  description           text,
  status                text NOT NULL DEFAULT 'available' CHECK (status IN ('available','retired')),
  requires_induction    boolean NOT NULL DEFAULT false,
  max_booking_minutes   int NOT NULL DEFAULT 240,
  created_at            timestamptz NOT NULL DEFAULT now()
);

-- Induction / eligibility, only needed where requires_induction = true
CREATE TABLE equipment_eligibility (
  member_id     bigint NOT NULL REFERENCES members(id),
  equipment_id  bigint NOT NULL REFERENCES equipment(id),
  granted_by    bigint NOT NULL REFERENCES members(id),
  granted_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, equipment_id)
);

CREATE TABLE reservations (
  id            bigserial PRIMARY KEY,
  equipment_id  bigint NOT NULL REFERENCES equipment(id),
  member_id     bigint NOT NULL REFERENCES members(id),
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  note          text,
  version       int NOT NULL DEFAULT 1,           -- optimistic concurrency for edits
  cancelled_by  bigint REFERENCES members(id),
  cancel_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- The core conflict guard: no two active reservations on one item may overlap.
  EXCLUDE USING gist (
    equipment_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status = 'active')
);

CREATE TABLE booking_requests (          -- idempotency for create (double-clicks, retries)
  idempotency_key uuid PRIMARY KEY,
  member_id       bigint NOT NULL REFERENCES members(id),
  reservation_id  bigint REFERENCES reservations(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id           bigserial PRIMARY KEY,
  actor_id     bigint REFERENCES members(id),
  action       text NOT NULL,              -- e.g. reservation.created, reservation.cancelled
  target_type  text NOT NULL,
  target_id    bigint,
  details      jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
```

Retired equipment is not deleted. Its history is kept.

## 5. Booking rules

Defaults are proposals. Each one is a decision in section 9.

1. **Intervals are half-open `[start, end)`.** 10:00–11:00 and 11:00–12:00 do not overlap, so adjacent bookings are allowed.
2. **Granularity:** start and end fall on 15-minute boundaries. Minimum 30 minutes. Maximum per equipment (`max_booking_minutes`, default 240).
3. **Opening hours:** the booking must sit entirely inside opening hours for that local day. Bookings that cross closing time, or span midnight, are rejected in v1.
4. **Lead time:** must start at least 30 minutes from now. Nothing can be booked in the past.
5. **Horizon:** can be booked up to 14 days ahead.
6. **Member limits:** at most 3 upcoming active bookings, and at most 8 booked hours in any rolling 7 days.
7. **Equipment status:** must be `available`. Retired equipment cannot be booked.
8. **Eligibility:** member must be `active`. If the equipment requires induction, an `equipment_eligibility` row must exist.
9. **Buffer:** none in v1. If cleaning time is needed, see section 9. A buffer is implemented by widening the stored range, not by a separate check.

Rules 2–8 are checked in the application for good error messages. Rule 1 (overlap) is also enforced by the database.

## 6. Availability display

- The day view is built from active reservations for one equipment item in one local day. It is a single indexed query over `(equipment_id, tstzrange)`.
- Each 15-minute slot is marked Free or Booked. Booked blocks show the time range, and show the booker's name only to the booker and admins.
- Times are shown in the workshop's configured zone, not the viewer's browser zone.
- The page shows "Last updated HH:MM" and refreshes when the tab regains focus.
- Availability on screen can be stale. That is acceptable because the save path is the real check (section 7).

## 7. Conflict prevention

Three layers. The database is authoritative.

1. **Database exclusion constraint** (in the schema above). Two active rows for the same equipment cannot overlap, whatever app instance or request wrote them. A violation raises SQLSTATE `23P01`.
2. **Application pre-check** inside the save transaction. It runs the same overlap query and produces a readable reason. It also covers rules 2–8. This is for user messages, not for correctness.
3. **Edits** run in one transaction. `UPDATE ... WHERE id = $1 AND version = $2`, then `version = version + 1`. The exclusion constraint covers the new range. A stale edit fails with "This booking was changed by someone else. Reload and try again."

**Race example:** Member A and Member B both submit Bench Saw 10:00–11:00 at the same moment. Both pass the pre-check because neither row is committed yet. The second insert waits for the first transaction, then fails with `23P01`. The app returns **409 Conflict**:

> Couldn't save. Bench Saw is already reserved 10:00–11:00 today. Here are the current bookings. Pick another time.

The app does not retry automatically. It returns the conflict and refreshes availability.

**Idempotency:** the create form sends a UUID. A repeated key returns the original booking, so a double-click or network retry does not create two bookings.

**Messages for other rejections** (each one names the rule):
- "Outside opening hours (08:00–22:00)."
- "Bookings can be up to 4 hours on Bench Saw."
- "You already have 3 upcoming bookings. Cancel one to book another."
- "Bench Saw requires induction. Ask an admin to grant access."
- "Your account is suspended. Contact an admin."
- "This booking has already started and can't be changed. Ask an admin if needed."

**Alternative if PostgreSQL is not used:** SQLite has no exclusion constraint. Use `BEGIN IMMEDIATE` so writes are serialized, and run the overlap query inside the transaction. This works at this scale, but the guarantee is in application code, not the database. PostgreSQL is recommended.

## 8. Adjacency, edits, cancellations, time zones

**Adjacency:** adjacent bookings are valid. A booking ending at 11:00 frees the slot for a booking starting at 11:00 in the same transaction. Any buffer would turn this into a conflict.

**Edits:**
- Only the owner (or admin) can edit, and only before `starts_at`.
- Changing times re-runs every rule, excluding the booking's own row from the overlap check.
- A rejected edit leaves the original booking unchanged.
- Edits increment `version`. Each edit is written to the audit log with old and new times.

**Cancellations:**
- Set `status = 'cancelled'`, `cancelled_by`, and `cancel_reason` (required for admins). The row is kept.
- The slot is free as soon as the transaction commits, because the exclusion constraint only applies to active rows.
- Cancelling after the start time is not allowed for members. Late-cancel policy is a decision (section 9).

**Time zones:**
- Store UTC. Display in the workshop zone (IANA name in config, e.g. `Europe/London`, placeholder).
- Opening hours are defined as local clock times, converted to UTC for each day. Bookings are stored as instants.
- DST: a booking keeps its UTC instant. The local display may shift by an hour, and opening-hour checks are done in local time for that date.
- Non-existent local times (spring-forward gap) cannot be picked in the UI, and the server rejects them.
- Ambiguous local times (fall-back repeat hour) use the earlier occurrence. This is rare and documented.

**Retiring equipment:** blocked while it has future active bookings. The admin must cancel them first, and the admin list shows the count.

**Suspending a member:** an admin chooses whether future bookings are cancelled (default) or kept.

## 9. Decisions the workshop needs to make

| # | Decision | Recommended default |
|---|---|---|
| 1 | Workshop time zone | Set it in config |
| 2 | Opening hours by weekday, and closure dates | Weekdays 08:00–22:00, weekends 09:00–18:00 (placeholder) |
| 3 | Slot size | 15 minutes |
| 4 | Minimum and maximum booking length | 30 min and 4 h, per equipment |
| 5 | Lead time and advance horizon | 30 min and 14 days |
| 6 | Member limits | 3 upcoming bookings, 8 hours per rolling 7 days |
| 7 | Which equipment needs induction, and who grants it | Admins grant, after induction |
| 8 | Show booker names to other members? | No, show "Booked" only |
| 9 | Cleaning or setup buffer between bookings? | None in v1 |
| 10 | Late cancellation (after start) | Not allowed for members |
| 11 | Admin booking for another member | Yes, for setup help |
| 12 | Registration: open sign-up or invitation? | Invitation |
| 13 | Suspension: cancel or keep future bookings | Cancel |
| 14 | Non-members (guests) | Not supported |
| 15 | Who is admin | 1–3 named staff |

## 10. Acceptance criteria

**Successful reservations**
- AC1: An eligible member books an available free slot within all rules. The booking is saved as active, appears in My bookings, and the slot shows as Booked on the availability view.
- AC2: A booking that starts exactly when another ends (e.g. 11:00–12:00 after 10:00–11:00) is saved.
- AC3: A member edits their own future booking to a free time. It is saved, and the old time becomes free.
- AC4: A member cancels their own future booking. Status becomes cancelled, the slot is free immediately, and the booking stays in history.
- AC5: An admin creates, edits, and cancels any booking. Each action appears in the audit log.

**Overlapping attempts**
- AC6: A booking that partly overlaps an existing one (10:30–11:30 against 10:00–11:00) is rejected with a message naming the equipment and the existing time. No row is written.
- AC7: A booking that fully contains, or is fully contained by, an existing one is rejected.
- AC8: Two members submit the same slot at the same time. Exactly one booking is saved. The other receives 409 and the readable conflict message. The database holds one active row for that slot.
- AC9: An edit that would overlap is rejected, and the original booking is unchanged.
- AC10: A cancelled booking does not block its slot. The freed slot can be booked by someone else.
- AC11: The same idempotency key submitted twice creates one booking.

**Unauthorized changes**
- AC12: A member calling the API to edit or cancel another member's booking gets 403, and the booking is unchanged.
- AC13: A member calling admin endpoints gets 403.
- AC14: An anonymous user cannot view availability or create bookings. They are sent to sign-in (or get 401 from the API).
- AC15: A suspended member cannot create or edit bookings and sees the suspension message. They can still see their history.
- AC16: A member cannot edit or cancel a booking that has started. The API returns 403 or 409 with a message.
- AC17: A `member_id` sent in a create or edit payload is ignored. The booking is owned by the session user.
- AC18: A member cannot see another member's name on a booked slot.

**Rule enforcement**
- AC19: A booking outside opening hours, or crossing closing time, is rejected with the hours message.
- AC20: A booking longer than the equipment maximum is rejected.
- AC21: A fourth upcoming booking, or a booking that exceeds the weekly hours, is rejected.
- AC22: A member without induction eligibility cannot book induction-required equipment.
- AC23: Retired equipment cannot be booked. Retiring equipment with future bookings is blocked.
- AC24: Times stored in UTC display in the workshop zone. A booking across a DST change keeps its local start time.

## 11. What to revisit as the workshop grows

- Week view and mobile layout, if members book often from phones.
- Reminders by email before a booking starts.
- No-show tracking, if equipment is frequently booked and not used.
- Buffers and recurring bookings, if demand grows.
- Moving to a dedicated scheduling service only if the single database becomes a bottleneck, which is unlikely at this scale.
