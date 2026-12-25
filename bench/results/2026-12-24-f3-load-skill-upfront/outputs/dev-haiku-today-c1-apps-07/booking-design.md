# Community Workshop Booking App: Design

Scope: equipment reservations only. Not covered: payments, workshop events or classes, inventory, billing, or membership fees.

## 1. Assumptions

- **Admin role (assumption, please confirm):** a minimal `admin` role manages equipment and reservations, and can deactivate members. Everyone else is a `member`. There is no staff or super-admin tier.
- Each piece of equipment has at most one *active* reservation covering any given moment.
- The workshop has one physical location, so one time zone applies.
- Members self-register with email and password. The workshop is small enough that self-registration is acceptable (see decision D-9).
- Expected scale: under 500 members, under 50 equipment items. A single web app and a single PostgreSQL database are enough.

## 2. Architecture (brief)

```
Browser (member/admin UI)
   |  HTTPS, session cookie
Web app (server-rendered or SPA + JSON API)
   |  - auth + role checks on every request
   |  - booking service (validation, transaction)
PostgreSQL
   - reservations with EXCLUDE constraint (no overlaps, enforced by the DB)
```

Recommended stack: any mainstream web framework with PostgreSQL. The design relies on PostgreSQL's `tstzrange` type and the `btree_gist` extension, so SQLite or MySQL are not suitable without rework.

## 3. Screens

| # | Screen | Who | Purpose |
|---|---|---|---|
| S1 | Sign in / register | Anyone | Account access. Register creates a `member`. |
| S2 | Equipment list | Member, admin | Browse bookable equipment; shows today's status per item. |
| S3 | Equipment availability | Member, admin | Day timeline (default) or week view per item. Free and booked blocks; the user's own bookings are marked differently. |
| S4 | New booking | Member, admin | Pick equipment, date, start, end (or duration). Submit shows success or the conflict message. |
| S5 | My bookings | Member | Upcoming and past bookings. Edit or cancel upcoming ones. |
| S6 | Edit booking | Owner member, admin | Change start/end; same validation as S4. |
| S7 | Admin: equipment | Admin | Create/edit equipment, set bookable flag, limits, induction requirement. |
| S8 | Admin: all reservations | Admin | Filter by equipment/date/member; cancel any reservation with a reason. |
| S9 | Admin: members | Admin | Activate/deactivate members; grant equipment qualifications. |

### Availability display (S3)

- Each equipment has a row (or column in week view) on a timeline from **opening time to closing time** in the workshop's local zone.
- Blocks: **free** (white/green), **booked** (grey, labelled "Booked" with no member name), **mine** (blue, "Your booking"), **outside opening hours** (hatched).
- Granularity: 15-minute grid. Selecting a free range pre-fills S4.
- Availability is a read; it is not locked. Showing a free block does not reserve it. The conflict check on save is the only real guarantee.

## 4. Permissions

| Action | Member (own) | Member (other's) | Admin |
|---|---|---|---|
| Register / sign in | yes | - | yes |
| View equipment & availability | yes | yes (booked blocks show no names) | yes |
| Create reservation | yes, if qualified and within limits | - | yes (may book for a member) |
| View booking details | yes | no | yes |
| Edit reservation time | yes, if upcoming and before edit cutoff | no | yes |
| Cancel reservation | yes, if upcoming and before cancel cutoff | no | yes, any time |
| Manage equipment | no | no | yes |
| Manage members / qualifications | no | no | yes |
| See all reservations | no | no | yes |

Rules enforced **server-side on every request**. Hiding a button in the UI is not an access control. Each mutating endpoint loads the reservation and checks `reservation.member_id == session.member_id OR session.role == 'admin'`. Failures return 403 and are logged.

## 5. Data model

Full DDL is in `schema.sql`. Summary:

| Table | Key fields | Notes |
|---|---|---|
| `members` | id, email (unique), display_name, password_hash, role (`member`/`admin`), is_active | Inactive members cannot sign in or hold active bookings. |
| `equipment` | id, name (unique), description, is_bookable, min_minutes, max_minutes, requires_induction | `is_bookable=false` takes equipment out of service without deleting history. |
| `member_qualifications` | member_id, equipment_id, granted_at, granted_by | Needed only when `requires_induction` is true. |
| `reservations` | id, equipment_id, member_id, period `tstzrange`, status (`active`/`cancelled`), cancelled_at, cancelled_by, created_at, updated_at | The core table. `period` stores start and end as UTC timestamps. |

Key points:

- `period` is a half-open range `[start, end)`. This is what makes adjacent bookings legal (section 7).
- The `reservations` table has an **EXCLUDE constraint**: no two *active* rows for the same equipment may have overlapping periods. The database enforces this under concurrent writes, so the app cannot accidentally break it.
- Cancelled rows are kept for audit and are excluded from the constraint by the `WHERE (status = 'active')` predicate.

## 6. Booking rules

Recommended defaults; the workshop must confirm each (section 9).

| Rule | Default | Enforced where |
|---|---|---|
| Opening hours | Mon–Fri 09:00–21:00, Sat 10:00–17:00, closed Sun (local zone) | App validation (S4, S6) |
| Start/end alignment | 15-minute increments | App validation |
| Minimum duration | 30 min | App validation |
| Maximum duration per booking | 4 h (equipment can override) | App validation |
| Advance booking window | Up to 14 days ahead | App validation |
| Active bookings per member | 3 future bookings at a time | App, in the booking transaction |
| Bookings per member per equipment per day | 1 | App |
| Equipment qualification | Required if `requires_induction` | App (S4) |
| Past start times | Cannot book in the past | App |
| Inactive member or non-bookable equipment | Cannot book | App |
| Overlap with an active booking on the same equipment | Forbidden | **DB constraint** + app pre-check for a clear message |
| Edit cutoff | Edits allowed until start time | App |
| Cancel cutoff | Self-cancel until start time; admins any time | App |

## 7. Edge cases

**Adjacent bookings.** Periods are half-open. A booking 10:00–12:00 and one 12:00–14:00 do **not** overlap, so both are allowed. Expressed as `[10:00, 12:00)` and `[12:00, 14:00)`. Equally, a booking ending at 12:00 leaves 12:00 free for the next member.

**Overlapping attempts.** Any range sharing at least one moment with an active booking on the same equipment is rejected. A 10:30–11:00 request against the 10:00–12:00 booking is rejected.

**Edits.** An edit is an update of `period` on the same row, in a transaction, with the same validation as a new booking. The constraint compares the new period against the *other* active rows, so a member can shift a booking to overlap its own previous time (e.g. 10:00–12:00 to 11:00–13:00) without a false conflict. The edit is rejected with the conflict message if it overlaps another booking. The original booking stays unchanged on failure.

**Cancellations.** Setting `status='cancelled'` removes the reservation from the constraint and frees the slot immediately. Cancelled rows are never reused or deleted. Members see a "Cancelled" entry in their history.

**Deactivated members.** Their future active bookings are cancelled by admin action (S9) with a reason; the app does not do this silently.

**Equipment taken out of service.** Admin sets `is_bookable=false`. Existing future bookings remain; admin decides whether to cancel them (the app lists affected bookings before the change is saved).

**Time zones.**
- Store all timestamps in UTC (`timestamptz`).
- Workshop has one configured zone (e.g. `Europe/London` as an example; the workshop sets this). All opening hours and display use this zone.
- Users see times in the workshop zone, not their device zone, because the workshop is the authority on availability.
- Booking inputs are interpreted in the workshop zone and converted to UTC before saving.
- DST: when clocks go forward, a local time that does not exist (e.g. 01:30) is rejected by validation; when clocks go back, an ambiguous local time is resolved to the earlier instant. Both are rare on a 15-minute grid, but the app must not crash on them.
- Cross-midnight bookings are not allowed; a booking must end on the same local date it starts. Simplifies the calendar and the opening-hours check.

## 8. Conflict prevention and concurrency

Two layers:

1. **Database constraint (authoritative).** The `EXCLUDE USING gist (equipment_id WITH =, period WITH &&) WHERE (status='active')` constraint means that even if two requests race, one commit wins and the other fails with error `23P01`. No application logic can bypass it.

2. **Application pre-check (for a good message).** Before insert or update, the service queries for overlapping active rows and, if any, returns a clear conflict. This is for UX only; the constraint is the real guard, so the pre-check can be racy without harm.

**Booking transaction (create):**

```
BEGIN;
  -- serialise per-member limit checks (prevents 2 bookings each beating the 3-booking cap)
  SELECT pg_advisory_xact_lock(hashtext(member_id::text));
  -- validate: member active, qualified, equipment bookable, opening hours, duration, window, member limits
  -- pre-check overlap (for message only)
  INSERT INTO reservations (...) VALUES (...);   -- constraint enforces no overlap
COMMIT;
-- on 23P01: rollback; return conflict message
```

**Conflict message (shown in S4 and S6, and returned by the API):**

> "Not saved. The Laser Cutter is already reserved from 10:00 to 12:00 on Thu 3 Jan. Choose another time or see the availability view."

Rules for the message:
- States the equipment, the **nearest** blocking window(s), and the action to take.
- Does **not** reveal the other member's name. Revealing the other member is a privacy decision (D-7).
- Input is preserved so the member can adjust the times.
- The same message is returned whether the conflict came from the pre-check or the constraint.

Other save failures get their own messages, e.g. "Not saved. The Laser Cutter needs induction. Ask an admin to add you."

## 9. Decisions needed from the workshop

| ID | Decision | Options | Suggested default |
|---|---|---|---|
| D-1 | Opening hours per day | Fixed hours; closed days; holidays | Mon–Fri 09–21, Sat 10–17, closed Sun and listed holidays |
| D-2 | Min/max booking length | Global or per equipment | 30 min min; 4 h max, per-equipment override |
| D-3 | Advance window | 7 / 14 / 28 days | 14 days |
| D-4 | Active bookings per member | 1 / 3 / unlimited | 3 future |
| D-5 | Equipment eligibility | Open to all; induction required per item | Induction required for lathes, laser, and similar |
| D-6 | Who grants induction | Admins only; trained members | Admins only |
| D-7 | Visibility of who booked | Show name; show "Booked"; show name to qualified members | "Booked" only |
| D-8 | Self-cancel / self-edit cutoff | Until start; until X hours before | Until start (short notice is fine for a small workshop) |
| D-9 | Member sign-up | Open self-register; admin-invites only | Admin-invites or open with admin approval (recommended for a small community) |
| D-10 | Workshop time zone | Site zone | Confirm the actual zone |
| D-11 | Penalties for no-shows | None; manual admin action | None in v1 (out of scope) |
| D-12 | Admin count and who | 1–3 admins | At least 2 admins, so the workshop is not blocked by one person |

## 10. Trade-offs

- **DB exclusion constraint vs. app-level locking.** The constraint is simpler and cannot be bypassed; app-level locks need care and still allow mistakes. Cost: a PostgreSQL dependency. Accepted.
- **Half-open intervals vs. closed.** Half-open lets back-to-back bookings work without special cases. Cost: developers must remember the convention; the doc and tests cover it.
- **Hiding other members' names.** Protects privacy but makes it harder to coordinate a double-booking by a no-show. Revisit if members ask.
- **Single admin role.** Simple to explain; no audit separation. Acceptable at this scale.
- **Server-rendered vs. SPA.** Not decided here. Either works if the permission and constraint rules are enforced on the server.

**What to revisit as the workshop grows:** multiple locations (per-site time zones and equipment), recurring bookings, waitlists, equipment usage logs, and reporting.

## 11. Acceptance criteria

Each criterion is testable. "Member" means an active member with qualifications where needed.

### A. Successful reservations

- **A1.** Given equipment E is free 10:00–14:00 on a day, when a qualified member books 10:00–12:00, then the reservation is saved as `active`, the availability view shows 10:00–12:00 as "Booked" and "Your booking" for that member, and the member sees it in S5.
- **A2.** Given the same setup, when the member books 12:00–13:00 (adjacent), then the reservation is saved. Adjacent bookings are allowed.
- **A3.** Given a booking ends at 12:00, when another member books from 12:00, then it succeeds.
- **A4.** When a booking is requested with a start and end in the workshop's local zone, then the stored UTC values match the local times (checked across a DST change).
- **A5.** When a member edits their own upcoming booking to a free time, then the edit saves and the old slot becomes free.
- **A6.** When a member cancels their own upcoming booking, then its status becomes `cancelled`, the slot is immediately bookable by another member, and the booking remains visible in history as cancelled.

### B. Unauthorised changes

- **B1.** Given member M1 owns reservation R, when M2 calls edit or cancel for R (via UI or API), then the response is 403, R is unchanged, and the attempt is logged.
- **B2.** When a member requests another member's booking details, then the response is 403 or 404 and no personal details are returned.
- **B3.** When a member calls any admin endpoint (create equipment, cancel another's reservation, grant qualification), then the response is 403 and nothing changes.
- **B4.** When an admin cancels any member's reservation, then it succeeds and the owner is notified (notification mechanism to be decided; at minimum the booking shows as cancelled by admin).
- **B5.** When a deactivated member signs in or attempts to book, then the request is refused.
- **B6.** When a member without induction for equipment X attempts to book X, then the booking is refused with the qualification message and nothing is saved.
- **B7.** When a member attempts to edit or cancel a booking after its start time, then the request is refused (admins excepted).

### C. Overlapping booking attempts

- **C1.** Given an active booking 10:00–12:00 on E, when a member books 10:30–11:00 on E, then the save is refused with the conflict message naming E and 10:00–12:00, and no row is written.
- **C2.** Given the same booking, when a member books 09:00–10:30 or 11:30–13:00 (partial overlap at either end), then both are refused.
- **C3.** Given the same booking, when a member books 09:00–13:00 (surrounding it), then the save is refused.
- **C4.** Given the same booking, when a member books 10:00–12:00 exactly, then the save is refused.
- **C5.** Given a *cancelled* booking 10:00–12:00 on E, when a member books 10:00–12:00 on E, then the save succeeds.
- **C6.** Concurrency: when two members submit overlapping bookings for E at the same moment (e.g. two parallel requests for 10:00–11:00 and 10:30–11:30), then exactly one commits and the other receives the conflict message. The database contains one active row for the overlapping range.
- **C7.** When an edit moves booking R to a range overlapping another active booking on E, then the edit is refused, R keeps its original time, and the conflict message is shown.
- **C8.** When an admin tries to create a booking that overlaps another, then it is refused. Admins have no override to double-book.
- **C9.** When the same member tries to book a second slot on the same equipment on the same day (D-4 default rules), then the save is refused with the per-day message.
- **C10.** When a member already has 3 future active bookings (default D-4), a fourth request is refused, and two simultaneous requests cannot both succeed.

### D. Validation and display

- **D1.** Bookings outside opening hours, longer than the maximum, shorter than the minimum, starting in the past, or beyond the advance window are refused with a specific message each.
- **D2.** Availability view shows no member names for other members' bookings.
- **D3.** Availability view for a day matches the stored active reservations exactly (spot-check with 5 seeded bookings).

## 12. Tests to write first

- Unit: period construction for half-open ranges; DST conversion; opening-hours checks.
- Integration (real PostgreSQL): exclusion constraint rejects overlap; adjacent accepted; cancelled rows ignored; concurrent insert test (two connections racing) for C6.
- API: 403 matrix from section 4 for each endpoint.
- UI: conflict message appears and input is preserved.
