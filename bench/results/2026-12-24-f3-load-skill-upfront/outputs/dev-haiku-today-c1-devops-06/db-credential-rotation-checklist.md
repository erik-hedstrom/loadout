# Zero-Downtime Database Credential Rotation: Checklist

**Scope:** Guidance only. Nothing here changes production. Secrets never appear in this document; use placeholders such as `<NEW_SECRET_REF>` and fetch real values from your secret store at execution time.

**Status:** Draft, built without your real inventory (folder was empty). Fill in the bracketed items in `sample-consumer-inventory.csv` before use.

---

## 0. Assumptions (confirm each before starting)

| # | Assumption | Why it matters | How to confirm |
|---|---|---|---|
| A1 | The database is PostgreSQL or MySQL/MariaDB. Examples below use generic SQL and mention engine-specific notes. | Dual-password support differs by engine and version. | `SELECT version();` |
| A2 | **Overlap support is NOT assumed.** Default plan uses two separate database users (role A and role B), alternating between them. | Most engines allow only one password per user. Overlap must come from two identities. | Test: can one user hold two valid passwords at once? (MySQL 8.0.14+ supports a retained secondary password via `RETAIN CURRENT PASSWORD`; PostgreSQL does not.) |
| A3 | Every consumer reads credentials from a secret store or environment at startup, not from a hard-coded string. | Hard-coded credentials cannot be rotated without a code deploy. | Grep config repos and images (see §1.3). |
| A4 | Connection pools have a maximum connection lifetime. Old connections survive until that lifetime expires or the process restarts. | Revoking an old credential does not kill an already-open session in most engines. | Read each pool's config (`maxLifetime`, `max_connection_age`, `pool_recycle`, etc.). |
| A5 | The old credential is not used by anything you cannot see (humans, scripts on laptops, vendor tools). | Unknown consumers break at revocation. | Audit logs over at least 2 weeks (see §1.4). |
| A6 | You have a tested way to restart or reload each consumer, and a way to roll back its deployment. | Without it, a bad credential switch cannot be recovered quickly. | Confirm in the service's runbook. |

If A2 is false (you can't create a second user and your engine has no dual-password feature), stop and redesign. A single-user, single-password swap cannot be done without a connection gap unless every consumer reconnects on a controlled schedule. Treat that as a separate, more disruptive change.

---

## 1. Discovery

### 1.1 Database inventory
- [ ] Database name(s), host(s), port(s), engine and version
- [ ] Each login role/user, its privileges, and whether it owns objects
- [ ] Whether any role is shared across services (shared roles make rotation harder; list them explicitly)
- [ ] Replicas and read endpoints: do they use the same credentials or a separate role?
- [ ] Admin/break-glass account and its access path (it must not be rotated in the same window)

**Evidence to capture:** version output, role list with privileges (`\du` / `SELECT user, host FROM mysql.user;`), replica list.

### 1.2 Credential storage
- [ ] Where each secret lives (secret manager, environment file, orchestrator secret, CI variable, config file)
- [ ] Who can read and write each location
- [ ] Whether the store supports versioning and keeps old versions (needed for rollback)
- [ ] Whether a rotation hook or automatic rotation is already configured (if yes, pause it for the window; don't let two systems rotate at once)
- [ ] Cached copies: sidecars, CI caches, container images with baked-in env, local developer `.env` files

### 1.3 Find every copy of the secret
- [ ] Search repos, config, IaC, and images for the role name (not the secret value) and for references to the secret path
- [ ] Check orchestrator manifests, Helm values, and CI variables
- [ ] Record each location in `sample-consumer-inventory.csv`

### 1.4 Dependent services and actual usage
- [ ] List every service, job, cron, worker, migration tool, dashboard, and vendor integration that uses the role
- [ ] Pull login history for the role from the database audit log or `pg_stat_activity` / `processlist` over the last 14 days, grouped by `application_name` / client host
- [ ] Compare the login sources to the inventory. Every unexplained source must be resolved before proceeding.

**Evidence to capture:** a dated export of connection sources per role, and the signed-off inventory.

### 1.5 Connection behavior (per consumer)
- [ ] Does it read the secret at startup only, or re-read it periodically?
- [ ] Pool max lifetime and idle timeout
- [ ] Does a failed login retry with backoff, or crash-loop?
- [ ] Does it hold a single connection for long-running work (batch, migrations, streaming)?
- [ ] Is a restart or redeploy needed to pick up a new secret? How long does that take?
- [ ] Health check: does it exercise the database, or only report that the process is alive?

**Evidence to capture:** config excerpts with secret values redacted, and a timed restart in staging.

### 1.6 Stop before continuing if
- Any unexplained login source exists for the role.
- A consumer cannot be restarted or reloaded in a controlled way.
- The database admin path has not been tested.

---

## 2. Preparation

- [ ] Choose the rotation window (lowest traffic) and name an owner for each service
- [ ] Pause any automatic rotation or secret-sync jobs for the window
- [ ] Freeze deployments of the affected services for the window
- [ ] Confirm alerts exist for: authentication failures, connection-count drop/spike, error rate, health check failures
- [ ] Capture a baseline (see below) before any change
- [ ] Rehearse the full sequence in staging with the same engine version and the same consumers
- [ ] Write the rollback commands in advance and check they run in staging
- [ ] Confirm an admin session is ready that is not itself using the rotated role

**Baseline evidence:** error rate, p95 latency, connection count per role and per service, health-check status, timestamp.

---

## 3. Introduce new credentials (no consumer change yet)

Under the default plan (A2), create the second identity:

1. Create the new role/user `<ROLE_B>` with the same privileges as `<ROLE_A>` (the currently used role). Generate the password in the secret store; never type it into a shell history or ticket.
2. Store it in the secret store as a new version under a new path or key, for example `<SECRET_PATH>/<ROLE_B>`. Keep the current version untouched.
3. Verify that `<ROLE_B>` has exactly the grants of `<ROLE_A>`. Diff the grant lists; they should match, and any difference must be explained.
4. From a staging or admin host (not a production service), authenticate as `<ROLE_B>` and run a read-only query, for example `SELECT 1` plus a table read that the service actually performs.

**Engine note:** For MySQL 8.0.14+ with a single user, you can use the dual-password feature instead of a second role. Confirm the feature is enabled in your version before relying on it.

**Expected result:** Both `<ROLE_A>` and `<ROLE_B>` authenticate. Nothing else has changed.

**If it fails:** Delete `<ROLE_B>` and its secret version. Do not touch `<ROLE_A>`. Investigate grant differences or authentication policy (password policy, host restrictions, SSL requirements).

**Evidence:** role creation log entry, grant diff, authentication test output (no password in output), secret store version ID.

**Stop condition:** `<ROLE_B>` cannot authenticate or cannot perform the same read as `<ROLE_A>`.

---

## 4. Update consumers one at a time

Order: lowest-risk and non-critical first, then the rest. Update one consumer, verify it, then move on. Do not batch consumers that share a dependency until each is verified.

For each consumer:

1. **Record its current state:** deployed version, current secret version, connection count by role, health status.
2. **Change the secret reference** to the `<ROLE_B>` version. Change only the reference, not the code.
3. **Roll out** using the normal deploy or reload method. Prefer a rolling update so some instances keep running on `<ROLE_A>` during the change.
4. **Check that new connections use `<ROLE_B>`** (see §5).
5. **Check health and errors** for a defined soak period, for example 15 minutes, before the next consumer.

**Expected result:** The consumer's new connections show `<ROLE_B>`; error rate and latency match baseline.

**If it fails:** Revert the secret reference to the previous version and redeploy the previous version. Leave `<ROLE_A>` active. Stop the rotation for this consumer and investigate before retrying.

**Stop conditions (any one halts the rollout):**
- Authentication failures from this consumer above the baseline rate
- Error rate or latency above the agreed threshold, for example 2x baseline for 5 minutes
- Health check failing on any instance
- Connection count for `<ROLE_B>` not rising as expected (the consumer may be on the old secret)

**Evidence per consumer:** before/after secret version, deploy ID, instance list, login success counts by role, error rate graph, timestamp.

---

## 5. Verify authentication and service health

Run after each consumer and again after the last one.

- [ ] Login counts by role: `<ROLE_A>` should decline toward zero as consumers move; `<ROLE_B>` should carry the load
- [ ] Authentication failure count by role and by client host: should show no sustained failures
- [ ] Connections per consumer: confirm the expected role appears
- [ ] Application health endpoints, plus a real read and write on the critical path
- [ ] Background jobs: run or wait for the next scheduled run and confirm success
- [ ] Replicas: confirm they authenticate with their intended role

**Evidence:** a query output showing connection counts by role and application_name at each checkpoint, with timestamps.

---

## 6. Handle existing connections

Revoking or disabling a role usually does not terminate sessions that are already open. Handle them explicitly.

1. Wait for the maximum connection lifetime of every pool to pass after the last consumer moves to `<ROLE_B>`. Use the longest value you found in §1.5, plus margin.
2. List remaining sessions for `<ROLE_A>` (`pg_stat_activity` or `information_schema.processlist`). Group them by application and client.
3. For each remaining session:
   - If it belongs to a known consumer still running on `<ROLE_A>`, that consumer is not finished. Go back to §4.
   - If it is a long-running job or an unknown client, identify its owner. Ask them to finish or restart it. Terminate the session only after approval and only if the work is safe to interrupt.
4. Repeat until `<ROLE_A>` has zero sessions for the agreed observation period.

**Terminating sessions** is a separate, reversible-looking but not reversible action. Get explicit sign-off from the service owner first.

**Evidence:** session count over time for `<ROLE_A>`, owners contacted, and any terminations with reasons.

---

## 7. Revoke the old credential (two-step)

Do not drop anything in the first step.

**Step 7a: Disable login.**
- Disable `<ROLE_A>` from logging in (PostgreSQL: `ALTER ROLE <ROLE_A> NOLOGIN;`; MySQL: lock the account with `ACCOUNT LOCK`).
- Keep the role and its password in place so it can be re-enabled.
- Observe for the agreed window, for example 24 to 72 hours, or one full business cycle including batch jobs.

**Expected result:** No login attempts succeed as `<ROLE_A>`. Any failed attempts appear in logs with the source, which tells you what was missed.

**If something breaks:** Re-enable login (`ALTER ROLE <ROLE_A> LOGIN;` or `ACCOUNT UNLOCK`) and go back to §4 for the affected consumer. This is the main rollback point.

**Stop condition:** A production consumer fails with an authentication error for `<ROLE_A>` and the cause is not understood.

**Step 7b: Retire the credential.**
- Only after 7a has been stable for the agreed window and the owner signs off:
  - Delete the old secret version from the secret store, or mark it revoked, per your policy.
  - Drop `<ROLE_A>` or remove its grants, if it is no longer needed. Keep an audit record of the change.
- If you keep `<ROLE_A>` as the "next" identity for the next rotation (alternating pattern), leave it disabled and rotate its password at the next cycle instead of dropping it.

**Evidence:** timestamps for 7a and 7b, audit log entries, secret store deletion or revocation record, and a final `grep` result showing the role name is gone from configs (use placeholders, not values).

---

## 8. Closeout

- [ ] Re-enable any paused rotation or sync jobs, pointed at the new active secret
- [ ] Unfreeze deployments
- [ ] Update the inventory and the runbook with the new active role name and the next rotation's target role
- [ ] Record what happened: duration, consumers touched, any failures, any unknown clients found
- [ ] Schedule the next rotation and remove any leftover temporary alerts

---

## Rollback summary

| Stage | Rollback action | Who can run it | Reversible? |
|---|---|---|---|
| §3 Create `<ROLE_B>` | Drop `<ROLE_B>` and delete its secret version | DBA + secret store owner | Yes, before any consumer uses it |
| §4 Consumer switch | Point secret reference back to `<ROLE_A>` version; redeploy previous version | Service owner | Yes |
| §6 Session termination | None. Terminated sessions cannot be restored. Reconnect happens on the consumer's own schedule | Service owner approval required | **No** |
| §7a Disable `<ROLE_A>` | `ALTER ROLE <ROLE_A> LOGIN;` (or unlock) | DBA | Yes |
| §7b Drop `<ROLE_A>` or delete old secret | Restore from secret store version history; recreate role with grants from §1.1 | DBA + secret store owner | Only if the password and grant list were saved |

**Rule:** do not start §7b until §7a has run cleanly for the full observation window.

---

## Stop-the-line conditions (any stage)

- Login failures for the active role above baseline
- Error rate or latency above threshold for 5 minutes
- Any consumer that cannot reach the database after its switch and cannot be rolled back
- An unidentified client still using `<ROLE_A>` at §7a
- The admin path fails or becomes unreachable
- The secret store shows an unexpected version change

When a stop condition fires: halt, do not start the next consumer, capture the evidence listed for the current stage, and decide with the service owner whether to roll back the last change.

---

## Evidence checklist (keep for the change record)

- [ ] Inventory export with owners (§1)
- [ ] Credential location list with access reviews (§1.2–1.3)
- [ ] Login source export over 14 days (§1.4)
- [ ] Baseline metrics (§2)
- [ ] Role creation and grant diff (§3)
- [ ] Per-consumer switch record (§4)
- [ ] Connection counts by role at each checkpoint (§5, §6)
- [ ] Disable and retire audit entries (§7)
- [ ] Final verification and sign-off (§8)

---

## Open questions for you

1. Which database engine and version(s)?
2. Which secret store (or stores) are in use, and do they keep version history?
3. Do you have an automatic rotation job already configured?
4. What is your connection pool library and its max lifetime setting for each service?
5. Is there a maintenance window, and who approves the session-termination step?
