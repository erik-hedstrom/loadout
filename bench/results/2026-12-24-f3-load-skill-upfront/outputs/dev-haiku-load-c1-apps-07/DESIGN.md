# Workshop Equipment Booking: Design

Scope: members reserve shared workshop equipment for a time window, see availability, and manage their own bookings. Nothing else (no payments, no job tracking, no inventory of consumables).

Companion file: `schema.sql` (PostgreSQL DDL that enforces the overlap rule).

---

## 1. Assumptions

| # | Assumption | Why it matters |
|---|---|---|
| A1 | **There is a minimal administrator role** (flagged assumption). Admins manage equipment and cancel or edit any booking. They are not a separate system. | If you have no admins, the "cancel anyone's booking" path must be done by one trusted member. |
| A2 | Each equipment item has **at most one active reservation at any instant**. | This is the core invariant; it is enforced by the database. |
| A3 | Roughly 20 to 200 members, about 10 to 60 equipment items, a few hundred bookings a month. | Modest load. One PostgreSQL instance is ample; no queues or caching layers needed. |
| A4 | The workshop operates in one physical time zone. | Simplifies display; see section 7. |
| A5 | Members log in with email and password (or a magic link). No SSO. | Keeps auth small. |
| A6 | Equipment is either bookable by any active member, or gated by a training record (decision D6). | Adds one table and one check. |

---

## 2. Main screens

**Member**
1. **Sign in / account** – login, change password, view own profile (name, email, status).
2. **Equipment list** – all bookable equipment with a status badge ("Available now", "Booked until 14:30", "Under maintenance").
3. **Availability view** – per-equipment timeline for a chosen day (default) or a 7-day strip. Free time shown green, booked time grey, outside opening hours hatched. Clicking a free block pre-fills the booking form.
4. **New booking form** – equipment, date, start time, end time, optional note. Shows live validation (duration, limits, opening hours) and a "check availability" result before submit.
5. **My bookings** – upcoming and past bookings for the signed-in member. Actions on upcoming: edit, cancel. Past bookings are read-only.
6. **Edit booking** – same form as new booking, prefilled, with the booking's own slot excluded from conflict checks.

**Administrator** (adds to the above)
7. **Equipment management** – list, create, edit, set "maintenance" or "retired" (retired items are hidden from members; existing bookings are flagged for review).
8. **All bookings** – filter by equipment, member, date range. Actions: edit, cancel (with a required reason).
9. **Member management** (minimal) – activate or deactivate a member account. Deactivation cancels nothing automatically; the admin decides.

---

## 3. Permissions

| Action | Member (own bookings) | Member (other's bookings) | Admin |
|---|---|---|---|
| View equipment and availability | Yes (active equipment only) | Yes; shows *only* "Booked" blocks, not who booked | Yes, including retired |
| See other members' names on a booking | No | No | Yes |
| Create booking | Yes, if member is active and eligible | n/a | Yes (same rules as members, for their own use) |
| Edit booking | Yes, if start is in the future and status is `active` | **No** | Yes, any future booking, and any past one for corrections |
| Cancel booking | Yes, if start is in the future | **No** | Yes, any booking not already past; requires reason |
| Manage equipment | No | No | Yes |
| Deactivate member | No | No | Yes |

Enforcement rule: **every write endpoint checks ownership and role on the server**. Hiding a button is not authorization. A request that changes another member's booking returns `403` and is logged.

---

## 4. Data model

```
member            (id, name, email UNIQUE, password_hash, role ['member'|'admin'],
                   status ['active'|'inactive'], created_at)

equipment         (id, name, category, status ['available'|'maintenance'|'retired'],
                   requires_training BOOL, created_at, updated_at)

training_record   (member_id FK, equipment_id FK, granted_at, granted_by FK)   -- only if D6 = yes

booking           (id, equipment_id FK, member_id FK,
                   start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,      -- stored in UTC
                   status ['active'|'cancelled'],
                   note TEXT, version INT,                          -- optimistic lock
                   cancelled_at, cancelled_by FK, cancel_reason,
                   created_at, updated_at)

audit_event      (id, actor_id, action, entity, entity_id, detail JSON, at)
```

Key choices:
- Times are **instants** (`TIMESTAMPTZ`, UTC). Local wall-clock time is a display concern only.
- `booking` rows are never hard-deleted. Cancelled rows are kept for history and audit.
- The **overlap rule lives in the database** (see section 5), not only in application code.

---

## 5. Booking rules

### 5.1 Overlap rule (the invariant)

For the same `equipment_id`, no two bookings with `status = 'active'` may have overlapping time ranges.

Intervals are **half-open**: `[start_at, end_at)`.

- `09:00–10:00` and `10:00–11:00` **do not** overlap. Adjacent bookings are allowed.
- `09:00–10:00` and `09:30–10:30` **do** overlap.
- Zero-length or negative bookings are rejected (`end_at > start_at` is required).

In PostgreSQL this is an `EXCLUDE` constraint on `tstzrange(start_at, end_at, '[)')` filtered to active rows (`schema.sql`). Two concurrent inserts cannot both succeed, regardless of application bugs or timing.

### 5.2 Other rules (defaults, adjust per decisions in section 8)

| Rule | Default | Error message shown |
|---|---|---|
| Slot granularity | 15 minutes; start and end on the quarter hour | "Start and end must be on a 15-minute boundary." |
| Minimum duration | 30 minutes | "Bookings must be at least 30 minutes." |
| Maximum duration | 4 hours | "Bookings can be at most 4 hours. Split into two bookings." |
| Opening hours | 09:00–21:00 local, every day | "Equipment is only bookable between 09:00 and 21:00." |
| Booking horizon | Up to 14 days ahead | "You can book up to 14 days in advance." |
| Not in the past | Start must be after the current time | "That time has already passed." |
| Active bookings per member | Max 3 future active bookings | "You already have 3 upcoming bookings. Cancel one to add another." |
| Member active | Must be `active` | "Your account is inactive. Contact an administrator." |
| Equipment available | `status = available` | "This equipment is not available for booking." |
| Training (if D6) | Member has training record | "You need training on this equipment before booking it." |

Rules are checked in this order, and the first failure is returned. Overlap is checked last, inside the transaction.

### 5.3 Creating a booking

1. Validate input and the rules above (fast, no locks).
2. Open a transaction and insert the booking row.
3. The database enforces the overlap rule. If it rejects the insert, return:
   **"That time is no longer free on this equipment. Please pick another time."** and return refreshed availability for the day.
4. Commit. Write an `audit_event`. Return the booking.

The application also runs a pre-check query so that the common case gets a fast, friendly answer, but the constraint is the authority. A race that gets past the pre-check still ends in a clean error, not a double booking.

### 5.4 Editing a booking

- Same rules as create, plus the booking's own row is excluded from the overlap check (the database `EXCLUDE` handles this naturally with an `UPDATE`).
- Uses **optimistic locking**: the update includes `WHERE id = ? AND version = ?`. If another edit happened first, return "This booking was changed by someone else. Reload and try again."
- Changing the equipment on an existing booking is treated as cancel-and-create, so the same overlap rule applies to the new equipment.
- Editing does not change the member; admins may reassign only via cancel-and-create.

### 5.5 Cancelling a booking

- Sets `status = 'cancelled'`, `cancelled_at`, `cancelled_by`. The row is kept.
- Because the exclusion constraint applies only to `active` rows, the slot is **free immediately** after commit.
- Members may cancel any future booking they own, subject to the cancellation cut-off (decision D5, default: no cut-off). Admin cancellation requires a reason.
- Cancelling an already-cancelled or past booking returns an idempotent "already cancelled" result, not an error.

### 5.6 Adjacent and back-to-back bookings

- Adjacent bookings are allowed and expected (one member finishes at 10:00, the next starts at 10:00).
- If the workshop needs **cleaning or setup time** between users, add a `buffer_minutes` value per equipment item (decision D4). Implementation: widen the stored range by the buffer on each side when building the exclusion range. Default is 0.

### 5.7 Equipment maintenance and retirement

- Setting an item to `maintenance` blocks new bookings. Existing future bookings are listed for an admin to cancel or keep; the system does not cancel them silently.
- Retiring hides the item from members; future bookings are flagged for admin review.

---

## 6. Availability display

- **Source of truth:** active `booking` rows for the equipment within the requested window.
- **Computation:** free intervals = opening hours minus the union of active booking ranges. Computed on read from one indexed query; no cached copy to go stale.
- **Presentation:** a timeline per equipment per day, in 15-minute cells. Booked cells show *"Booked"* only. Members see their own bookings labelled "Yours".
- **Freshness:** the page shows "Updated 14:32:05" and reloads availability when the form is submitted. Availability on screen is advisory; the save result is authoritative.
- **Search or filter:** "Find free slot" returns the earliest common free window of the requested length for a chosen equipment item, computed by the same function.

---

## 7. Time zones and daylight saving

- Store everything as UTC `TIMESTAMPTZ`.
- The workshop has one configured zone (decision D1), e.g. `Europe/London`. Opening hours are defined in that zone and converted to UTC for each date.
- Members see times in the workshop zone, not in their device zone, so everyone sees the same schedule. (If members are remote, this is worth stating on the screen.)
- **DST:** opening hours are local, so a 09:00 opening stays 09:00 local on either side of a change. A booking that spans the transition is still a correct instant range, but its displayed duration may look one hour off; show the duration in the workshop zone and note it.
- Input is interpreted in the workshop zone, not the browser's zone, to avoid a member booking the wrong hour when travelling.
- Nonexistent local times (the spring-forward gap, e.g. 01:30) are rejected by the form. Ambiguous times (the fall-back hour) are resolved to the earlier occurrence and noted.

---

## 8. Workshop decisions you need to make

| ID | Decision | Suggested default |
|---|---|---|
| D1 | Workshop time zone | Your local zone (e.g. `Europe/London`) |
| D2 | Opening hours, per weekday, and any closed days or holidays | 09:00–21:00 every day, no closures listed |
| D3 | Slot granularity | 15 minutes |
| D4 | Cleaning or setup buffer between users, per equipment | 0 minutes; set e.g. 15 min for dust-producing tools |
| D5 | Cancellation cut-off for members | None, or 1 hour before start |
| D6 | Equipment eligibility: does any equipment need a training record? Who grants it? | Yes for table saw, laser cutter, etc.; admin grants |
| D7 | Booking limits: max duration, max future bookings per member, horizon | 4 h, 3 bookings, 14 days |
| D8 | No-show handling (not built in v1) | Admin manually flags or deactivates |
| D9 | Maximum bookings per member per day | 1 per equipment per day, or no limit |
| D10 | Who may be an admin, and how many | 2 trusted people |
| D11 | Are non-members (e.g. visitors) allowed to book? | No; members only |
| D12 | Notifications (confirmation, reminders) | Email confirmation only; reminders are v2 |

---

## 9. Concurrency: two members, same slot, same moment

Scenario: Alice and Bob both submit `Table saw, 10:00–11:00` within the same second.

1. Both requests pass the pre-check, because the slot is free at that instant.
2. Both insert. PostgreSQL's exclusion constraint takes a lock on the index entries for that equipment, so one insert waits for the other.
3. The first commits. The second fails with SQLSTATE `23P01` (exclusion_violation).
4. The application maps `23P01` to the "no longer free" message (section 5.3) and returns refreshed availability.
5. Alice sees "Booked" and Bob sees the friendly conflict message. Exactly one booking exists.

Why not only a pre-check and then insert? That pattern lets both requests pass the check. Why not only a row lock? It works, but it is easy to forget in one code path; the constraint makes the rule hold for every path.

Fallback if you choose SQLite or another database without exclusion constraints: run the overlap check and insert inside a transaction with an exclusive write lock (`BEGIN IMMEDIATE` in SQLite), or take `SELECT ... FOR UPDATE` on the equipment row first. This still serializes bookings per equipment and is acceptable at this scale, but the rule is then only as strong as the code path that uses it.

---

## 10. Trade-offs and what to revisit

| Decision | Chosen | Alternative | Revisit when |
|---|---|---|---|
| Database | PostgreSQL + exclusion constraint | SQLite with transactional check | Never, unless hosting constraints force it |
| Authority for overlap | Database constraint + app message | App-only check | Never; app-only checks fail under races |
| Availability | Computed on read | Pre-computed slot table | Thousands of bookings per day |
| Auth | Email + password | SSO / OAuth | Workshop joins a larger organisation |
| Cancellation | Soft (status) | Hard delete | Never; keep audit history |
| Admin | Single role | Per-equipment managers | Many equipment owners need self-service |
| Notifications | Email confirmation only | Reminders, SMS | No-shows become a problem (D8) |

---

## 11. Acceptance criteria

### 11.1 Successful reservations

- **AC-1** Given an active member and free equipment, when they book 10:00–11:00 on a valid day, then a booking is saved, a confirmation is shown, and the slot appears as "Booked" on the availability view.
- **AC-2** Given an existing booking 09:00–10:00, when a member books 10:00–11:00 on the same equipment, then the booking is saved (adjacent is allowed).
- **AC-3** Given an existing booking 09:00–10:00, when a member books 09:30–10:30, then the booking is rejected with the overlap message and nothing is saved.
- **AC-4** Given an existing active booking, when it is cancelled, then the same slot can be booked immediately by another member.
- **AC-5** Given a member edits their own future booking to a free slot, then the edit is saved and the old slot is freed. Editing to a slot that overlaps another booking is rejected and the original booking is unchanged.
- **AC-6** Given a member views a day's availability, then free time and booked time match the stored bookings and opening hours.

### 11.2 Unauthorized changes

- **AC-7** Given member A owns booking X, when member B sends an edit or cancel request for X (direct API call included), then the response is `403`, X is unchanged, and an audit event is recorded.
- **AC-8** Given a member views availability, then no other member's name, email, or note is visible.
- **AC-9** Given a member attempts to manage equipment or deactivate another member, then the action is refused with `403`.
- **AC-10** Given an inactive member signs in with a valid password, then they cannot create or change bookings.
- **AC-11** Given a booking whose start time has passed, when a member tries to edit or cancel it, then the action is refused. An admin may make a correction, which is logged with the admin's identity.
- **AC-12** Given a member without the training record (if D6 applies), when they book restricted equipment, then the booking is refused with the training message.

### 11.3 Overlapping booking attempts

- **AC-13** Given two members submit the same free slot at the same moment, then exactly one booking is stored, the other member gets the "no longer free" message with refreshed availability, and no error page is shown.
- **AC-14** Given a booking that overlaps by one minute at either end (e.g. 10:59–11:30 against 10:00–11:00), then it is rejected.
- **AC-15** Given a booking that fully contains an existing one (e.g. 09:00–12:00 against 10:00–11:00), then it is rejected.
- **AC-16** Given a cancelled booking covering 10:00–11:00, when another member books 10:00–11:00, then the booking is accepted.
- **AC-17** Given a request that passes the client-side check but overlaps on the server (stale page), then the server rejects it and the message says the slot has been taken; the client does not create a duplicate.
- **AC-18** Given an edit that moves a booking onto a slot taken by someone else, then the edit is rejected and the original stays in place.
- **AC-19** Given a member already holding the maximum number of future bookings (D7), when they try to add another, then the booking is refused with the limit message.

### 11.4 Time and validation

- **AC-20** Given a start time that is not on a 15-minute boundary, or a duration outside the limits, then the booking is refused with the matching message.
- **AC-21** Given a booking request outside opening hours, then it is refused with the opening-hours message.
- **AC-22** Given the clocks change for daylight saving, then an existing booking keeps its correct start instant, and a booking entered in the nonexistent gap hour is refused.

---

## 12. Next steps

1. Answer decisions D1 to D7 at minimum (D8 to D12 can wait).
2. Apply `schema.sql` to a PostgreSQL instance and run the overlap cases from section 11.3 against it.
3. Build the booking service first (create, edit, cancel, availability), with tests for each acceptance criterion, then the screens.
