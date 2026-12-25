# Customer email uniqueness (PostgreSQL 13+)

**Status: written but never executed.** No command-execution tool was available, so no SQL, Python or test here has been run.

**Everything under `sample_app/` is invented** (the folder was empty): schema, data, app code and migration convention. Re-check each against your real project before use.

## 1. Decisions you need to make

| Question | Proposed | Alternatives |
|---|---|---|
| Scope | Per tenant: `(tenant_id, key)` | Global: drop `tenant_id` from both indexes, the guard (query and lock) and app lookups |
| Case | `domain_ci`: domain ignores case, local part does not | `trim_exact`, `full_ci` |
| NULL / blank | Never conflict; any number allowed. New blanks stored as NULL; old blanks untouched | Require an email (separate change) |
| Surrounding space/tab/CR/LF | Ignored in comparison; stripped on new writes | Count it as distinct |
| `+tags`, dots, Unicode case, punycode, non-breaking spaces | **Not** normalized | Any change needs a new function name and new index |

`domain_ci` is proposed because mail domains are case-insensitive, while local parts may technically be case-sensitive. It will still allow `Cara@` and `cara@`. If your login already treats addresses case-insensitively, choose `full_ci`.

Also check, if your real schema has them: soft delete (the index may need `WHERE deleted_at IS NULL`), a nullable tenant column (NULLs would escape uniqueness), and row-level security (the guard could not see hidden rows).

## 2. Paths covered (sample)

| Path | Before | After |
|---|---|---|
| `signup` | No check | Conflict becomes `EmailTaken` |
| `guest_checkout_customer` | Check-then-insert race | Insert, catch conflict, re-read; `AmbiguousEmail` for legacy duplicates |
| `update_email` | No check | `EmailTaken` |
| `import_customers` | No check | Per-row transaction, reports skipped rows |
| `login` (reader) | Exact match, arbitrary row | Succeeds only for a single verifying account |

In your codebase also search for: admin tools, background sync, webhooks, SSO provisioning, seed scripts, direct SQL by staff, and any `ON CONFLICT` upsert on `customers` (the guard raises before `ON CONFLICT` can handle it).

`AmbiguousEmail` can stop a guest checkout for an unresolved group. Decide how your UI handles it. `update_email` does not verify ownership of the new address; keep or add your verification flow.

## 3. Rollout

Set `DATABASE_URL`; run each file with `psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f <file>`. Do not use `-1`.

| Step | Action | Lock on `customers` | Gate before next |
|---|---|---|---|
| 0 | Backup with a tested restore; run the audit; approve the rule | read only | Decisions recorded |
| 1 | One `002` rule file | none | Function exists |
| 2 | `003` lookup index | SHARE UPDATE EXCLUSIVE; reads and writes continue | `indisvalid` is true |
| 3 | Deploy `customers.py` to **all** instances and workers | none | No old instances |
| 4 | `004` guard | SHARE ROW EXCLUSIVE; writes pause briefly | Trigger exists |
| 5 | Re-audit, approve, dry run, apply cleanup | row locks | 0 groups for chosen rule and scope |
| 6 | `005` unique index | SHARE UPDATE EXCLUSIVE | `indisvalid` is true |
| 7 | `006` drop guard | ACCESS EXCLUSIVE, brief | Errors normal |
| 8 | `007` drop lookup index | SHARE UPDATE EXCLUSIVE | Done |

Check index validity:

```sql
SELECT indexrelid::regclass, indisvalid FROM pg_index WHERE indrelid = 'public.customers'::regclass;
```

New duplicates are blocked from step 4 onward. Between steps 0 and 4 they can still appear, hence the re-audit.

**Downtime:** none planned. Expect short write stalls at step 4 and a short read/write stall at step 7, each waiting at most 3s for the lock. Index build time depends on table size and was not measured; rehearse on a restored copy. `CONCURRENTLY` waits for long-running transactions, so check `pg_stat_activity` first.

**While the guard is active:** email writes must use READ COMMITTED (others are rejected). Large multi-row writes take one advisory lock per address, so batch them. Writers can deadlock if they insert the same addresses in different orders; PostgreSQL aborts one, which should be retried (the app code does not retry). Sessions with `session_replication_role = replica` skip the guard.

## 4. Failure recovery

| Failure | Recovery |
|---|---|
| Lock timeout at 4 or 7 | Transaction rolled back; find the blocker and rerun |
| `003` or `005` fails or is cancelled | `DROP INDEX CONCURRENTLY <name>;` fix the cause; rerun. An invalid unique index can still reject writes, so drop it promptly |
| `005` reports a duplicate | Keep the guard, drop the invalid index, re-audit |
| Cleanup script rejects a row | Nothing was committed; re-audit and fix the plan |

## 5. Rollback and its limits

Undo in reverse order:

1. After 6: `DROP INDEX CONCURRENTLY public.customers_tenant_email_key_uq;`. If `006` already ran, first recreate the lookup index (`003`) and guard (re-run only the function and trigger parts of `004`, the log table already exists), or accept that duplicates can return.
2. Roll back the app **before** dropping the function; the new code calls it.
3. `DROP TRIGGER customers_guard_email ON public.customers; DROP FUNCTION public.customers_guard_email();`
4. `DROP INDEX CONCURRENTLY public.customers_email_key_lookup;` then `DROP FUNCTION public.customer_email_key(text);`

Limits:
- Schema rollback does not restore data. Old emails are in `customer_email_change_log`; restore them selectively, after removing enforcement or checking the address is still free. Writes made since cleanup may depend on the new values.
- Merges are not reliably reversible, and disclosure of one person's history to another cannot be undone.
- The log holds personal data. Keep it under your retention policy and don't drop it until rollback is no longer wanted.

## 6. Test (isolated, not yet run)

Needs Docker and Python 3.11+ (or any disposable PostgreSQL 13+):

```bash
docker run --rm -d --name email-test -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:17
python -m pip install "psycopg[binary]" pytest
# wait a few seconds for the server to start
TEST_ADMIN_URL=postgresql://postgres:test@localhost:55432/postgres python -m pytest tests -v
docker stop email-test
```

The tests cover audit counts, all three rules, case and whitespace variants, NULL and blank values, two-writer and 8-thread races in both guard and index phases, failed index build, cleanup refusals, and full rollout. If they are **skipped**, `TEST_ADMIN_URL` was not set and nothing was verified. Not covered: lock timing at scale, deadlock retries, rollback steps.

## 7. Before real data

Nothing has been applied anywhere. Send your real schema, app paths and PostgreSQL version so these can be adapted; approval of the rule and of a specific cleanup CSV comes before any change.
