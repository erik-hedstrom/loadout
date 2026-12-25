# Customer email uniqueness

**Status: written, NOT executed.** The session that produced this had no shell. No test, migration
or query has been run. The project it targets did not exist, so the schema and app are invented
samples (PostgreSQL + Python/psycopg 3). Port to your real code before using any of it.

## What was "checked" (sample only)
- Engine: PostgreSQL, assumed. Tests default to `postgres:16`.
- Convention: `db/migrations/NNN_name.sql`, plain SQL run by psql (`001_init.sql`).
- Schema: `customers.email` is nullable with no uniqueness; soft delete; `tenant_id`.
- Write paths (`sample/customers_before.py`): signup, admin create, import, guest checkout,
  OAuth sign-in, email change, restore (un-delete). Email lookups: signup check, checkout, login.
- In a real project also search for: background jobs, sync/webhooks, password reset, admin SQL.

## Decisions for you (the files use the provisional answer)

| Question | Provisional | Alternative and effect |
|---|---|---|
| Scope | Unique per `tenant_id` | Global: drop `tenant_id` from both indexes, guard, lookups and audit; more conflicts |
| Case | Fold ASCII A-Z, including before `@` | Domain only: keeps `Ana@` and `ana@` distinct. The mail standard allows the part before `@` to be case-sensitive; **folding it assumes your users' providers ignore case** |
| Non-ASCII | Not folded (`É` differs from `é`) | `lower()`: depends on locale, merges more |
| Whitespace | Trim ends (ASCII) | Exact: padded copies count as different |
| Dots, `+tag`, Unicode forms | Never normalised | |
| NULL / blank | Any number allowed; stored value unchanged | |
| Archived customers | Do not reserve the address | Reserve it: remove `deleted_at IS NULL` from index, guard and lookups |

Section 2 of the audit shows what each case/scope choice would flag on your data. Changing the rule
means editing `customer_email_key()` before it is applied, and the matching expression in the audit.

## Rollout

| Step | Action | Lock on `customers` |
|---|---|---|
| 0 | Run `audit/duplicate_audit.sql` (read-only) | ordinary reads |
| 1 | `002` key function | none |
| 2 | `003` lookup index, concurrently | reads and writes continue |
| 3 | Deploy `app/customers.py`; **drain every old instance** | none |
| 4 | `004` guard trigger | writes wait briefly; 2s lock timeout |
| 5 | Audit again, approve and apply cleanup (`cleanup/PLAN.md`) | row locks |
| 6 | `005` unique index, concurrently | reads and writes continue |
| 7 | `006` drop guard | reads and writes wait briefly; 2s lock timeout |

Apply each with `psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f <file>` (never `-1` for 003/005).
If your migration runner wraps files in a transaction, disable that for 003 and 005.

- **Order matters.** New code needs the function (002). Old code turns guard rejections into
  errors, including checkout with a differently cased address, so it must be gone before 004.
- **Duplicates can still appear until step 4 commits.** That is why you audit again afterwards.
- **Downtime:** none planned. Index build time depends on table size and traffic, which I don't
  know; rehearse on a restored copy.
- **Long transactions** make 004/006 time out (rerun) and make 003/005 wait.
- **During the guard phase:** email writes must be READ COMMITTED; `ON CONFLICT` does not absorb a
  guard rejection; a large multi-row insert or update takes one advisory lock per key and can hit
  "out of shared memory" (batch it) or deadlock with another batch (retry).
- The trigger is skipped under `session_replication_role = replica`.

## Failure recovery
| Failure | State | Do |
|---|---|---|
| 002, 004, 006 fail | Transaction rolled back | Fix, rerun |
| 003 or 005 fails or is cancelled | INVALID index may remain | `DROP INDEX CONCURRENTLY` it, rerun |
| 005 finds duplicates | Guard stays active | Audit, clean up, rerun |
| App must be rolled back after 004 | Old code errors on conflicts | `DROP TRIGGER customers_email_guard ON customers;` first. After 005, also drop the unique index. Re-audit before trying again |

## Rollback limits
- Schema: `db/rollback/rollback_email_uniqueness.sql`, after rolling back the app.
- Data is **not** restored by it. `customer_email_cleanup_log` holds old values, but an old
  address cannot be restored under the rule once someone else has taken it.
- Merges, if you ever do them, are practically irreversible. Plan on backup/point-in-time recovery,
  which also discards later writes if restored wholesale.

## Behaviour changes in the app
- Imports commit per row and report rejected rows (previously all-or-nothing).
- Lookups match by the rule. In legacy duplicate groups an exact match wins; otherwise login fails
  and guest checkout raises `AmbiguousEmail`. Your request handler must handle it, and
  `EmailTaken`; until cleanup, those checkouts fail where the old code created another row.
- Archived customers no longer block signup or receive guest orders.
- OAuth never links accounts by email.
- Not addressed: email verification on change. Signup errors reveal that an address is registered
  (as before).

## Testing
Needs Docker and Python. Creates and removes its own container; connects nowhere else.

    pip install "psycopg[binary]"
    python tests/run_tests.py

**Results: none yet (not run).** Intended coverage: audit leaves data unchanged; exact, case,
padding, NULL, blank, tenant and archived cases; two-writer commit/rollback races and 12
simultaneous inserts, in both guard and index phases; failed concurrent index; cleanup dry run,
commit and stale approval; schema rollback.

Expected audit section 2 for the seed data, **worked out by hand** (groups / rows):

| Rule | Per tenant | Global |
|---|---|---|
| A exact | 1 / 2 | 2 / 4 |
| B domain only | 2 / 4 | 3 / 6 |
| C proposed | 3 / 6 | 3 / 7 |
| D `lower()` | 4 / 8 | 4 / 9 |

The script asserts the three per-tenant groups for C ({1,2}, {3,4}, {5,6}); compare the rest by eye.

**Nothing should be applied to real data without your approval.**
