# Production Database Credential Rotation Checklist

**Status:** Guidance only. Nothing in this document has been run against production.
**Scope:** Rotating database credentials for production services without downtime and without leaving old credentials usable.
**Companion file:** `sample-credential-inventory.yaml` (fictional sample inventory; replace with your real data).

---

## 0. Assumptions (verify each one before starting)

| # | Assumption | Why it matters | If false |
|---|------------|----------------|----------|
| A1 | The database is PostgreSQL 13+ (MySQL 8 notes are in section 8). | Role and session commands below are Postgres-specific. | Translate the commands; the sequence is the same. |
| A2 | **Overlapping credentials are supported only via a second database user (role) with the same privileges.** A single user cannot hold two valid passwords. | Without overlap, every consumer must switch at the same instant, which causes an outage. | Use a proxy or secret-manager-driven restart window, and accept a short, planned interruption. |
| A3 | Each service reads its credential from a secret store or env var at startup, and some services cache it in a connection pool. | Changing the secret does not change connections that are already open. | Services that never reload need a restart or a rolling deploy. |
| A4 | Connections go either directly to the database or through a pooler (PgBouncer, RDS Proxy, pgcat, etc.). | A pooler caches its own auth material and must be updated separately. | Add the pooler as its own consumer in the inventory. |
| A5 | You can see per-user activity in the database (`pg_stat_activity`, `pg_stat_statements`, or audit logs with the login user). | Section 6 needs this evidence to prove the old credential is unused. | Turn on logging or audit before starting. Do not revoke without this evidence. |
| A6 | Each service uses one credential, not a shared "app" login across many services. | Shared logins make it impossible to tell which service still uses the old one. | Split the logins first, as a separate project. |

**Recommended method: alternating-user (A/B) rotation.** Two roles exist for each application (`app_orders_a` and `app_orders_b`). Only one is active in consumers at any time. You rotate into the other one, then retire the first. Each step keeps at least one working credential available.

---

## 1. Inventory (before anything else)

Build the inventory from real sources, not memory. For each consumer, record:

- [ ] Service name, owner, environment, and deploy method.
- [ ] Database host/cluster and database name.
- [ ] Database role currently used (name only, never the password).
- [ ] Where the secret lives (secret-store path or env-var name). Do not copy the value anywhere.
- [ ] How the service reads the secret: at startup, on each connect, or via a hot-reload hook.
- [ ] Connection pool type, pool max size, and max connection lifetime.
- [ ] Whether it connects through a pooler or proxy, and which one.
- [ ] Non-obvious consumers: cron jobs, batch workers, migrations (e.g., Flyway/Liquibase), BI tools, ETL, serverless functions, CI jobs, admin scripts, on-call laptops, monitoring exporters, backup tools, and any vendor integrations.
- [ ] Restart method and time it takes to restart each service.

**Evidence to capture:** the completed inventory with a date and the name of the person who reviewed it. Store it in version control or a ticket, without secret values.

**Stop condition:** Any consumer you cannot find or name owners for. Resolve it before rotating. Unknown consumers are the most common cause of outages during rotation.

---

## 2. Preparation

### 2.1 Confirm the current state

- [ ] Confirm which role each consumer uses today. Use the database's own view:
  ```sql
  SELECT usename, application_name, client_addr, count(*)
  FROM pg_stat_activity
  WHERE datname = '<DB_NAME>'
  GROUP BY 1, 2, 3
  ORDER BY 4 DESC;
  ```
- [ ] Confirm the current role's privileges and ownership:
  ```sql
  SELECT rolname, rolcanlogin, rolvaliduntil FROM pg_roles WHERE rolname = '<ROLE_A>';
  SELECT grantee, table_schema, table_name, privilege_type
  FROM information_schema.role_table_grants WHERE grantee = '<ROLE_A>';
  ```
- [ ] Check which objects the role owns. Ownership blocks `DROP ROLE` and must be handled in section 7.
  ```sql
  SELECT n.nspname, c.relname FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_roles r ON r.oid = c.relowner
  WHERE r.rolname = '<ROLE_A>';
  ```

**Evidence:** Saved query output (usernames and counts only), role privilege listing, and ownership listing.

### 2.2 Verify the pooler and proxy behavior

- [ ] Confirm how the pooler stores or fetches credentials (static file, auth query, or secret-manager integration).
- [ ] Confirm whether a pooler config reload is needed, and whether it drops existing client connections.
- [ ] Confirm whether the pooler has its own max lifetime for server connections.

### 2.3 Prepare the new role (no consumers yet)

- [ ] Create `<ROLE_B>` with the same privileges as `<ROLE_A>`. Grants must match exactly; a missing grant will show up as a runtime permission error.
  ```sql
  CREATE ROLE <ROLE_B> LOGIN;
  GRANT <same role memberships as ROLE_A>;
  -- Table and schema grants: mirror the output from 2.1
  ```
- [ ] Set the password for `<ROLE_B>` through your secret manager's generator or a secure admin session. The value must not be typed in a shell command or saved in history, a ticket, or a chat.
- [ ] Store the new value in the secret store as a **new version** of the existing secret, or as a new secret path, according to your design. Keep the old version intact. The old version is your rollback.
- [ ] Test `<ROLE_B>` with a single one-off connection from a controlled host (not a production consumer). Run a read-only query such as `SELECT 1` and a read against a table the service actually uses.

**Stop condition:** `<ROLE_B>` cannot connect, or cannot run a query the service runs, when tested by hand. Fix the grants before going further.

**Evidence:** Output of the test login (success/failure line only), grant comparison between A and B, and the secret-store version ID for the new value (not the value).

### 2.4 Confirm the rollback path before you start

- [ ] Confirm `<ROLE_A>` is still able to log in.
- [ ] Confirm the previous secret version is retrievable and that you know how to point consumers back to it.
- [ ] Confirm you can restart or reload each service within the window you plan to use.

---

## 3. Introduce the new credential (consumers still on A)

Nothing changes for production traffic yet. This section makes B available to services without using it.

- [ ] Deploy or configure each consumer so it *can* read B, but keep it pointed at A. Use a feature flag or config value, if your services support one. Otherwise, skip this step and go to section 4 with a planned per-service switch.
- [ ] If a pooler is involved, add the B credential to the pooler config now, and reload it. Confirm existing A connections stay up after the reload.

**Evidence:** Config version or commit hash for each service, pooler reload log, and confirmation that health checks still pass on A.

---

## 4. Update each consumer (one at a time)

Do this for the least critical consumer first, then work up to the critical path. Do one service per window. Do not change more than one service between checks.

For each consumer:

1. **Pre-check**
   - [ ] Health check passing.
   - [ ] Error rate and latency at baseline (record the numbers).
   - [ ] No deploy or incident in progress.
2. **Switch**
   - [ ] Change the credential reference from A to B (config or secret pointer). Use the same mechanism you use for other config.
   - [ ] Roll the change out: rolling restart or reload, depending on section 1. Do not restart all replicas at once.
3. **Verify (wait for at least one full pool-lifetime cycle before moving on)**
   - [ ] New connections show `usename = <ROLE_B>` in `pg_stat_activity` for that service's `application_name` (see 6.1).
   - [ ] Auth failure count is zero in database logs and service logs.
   - [ ] Error rate and latency within the baseline band.
   - [ ] Service-level smoke test passes (read and write paths the service uses).
4. **Record**
   - [ ] Timestamp, service name, old role, new role, config version, and the person who made the change.

**Stop conditions (halt the rotation and go to section 9):**
- Any authentication failure from B that did not occur in pre-check.
- Error rate or latency above the agreed threshold for more than one observation window.
- A "permission denied" error for a table the service did not touch before. This means a grant is missing on B.
- Replicas that come up unhealthy or are stuck in restart loops.

---

## 5. Handle existing connections

Changing a password or switching the config does not close connections that are already open. Plan for this:

- [ ] **Connections on A remain valid** after you change or reference a new credential, unless you explicitly end them. Do not assume they stop working.
- [ ] **Pools keep old connections** until max lifetime or idle timeout. Check each pool's setting from section 1. Services with a long max lifetime may still show A connections for hours.
- [ ] **Connections from consumers you did not update** (cron jobs, one-off scripts, laptops) will keep working on A until you disable A. This is why section 6 is required.
- [ ] Do not use `pg_terminate_backend` against production connections as a first step. It is appropriate only in section 7, after evidence shows the only remaining A sessions are known and safe to end. Warn the owners first.

---

## 6. Verify that no consumer still uses A

Do not revoke A until all of the following are true.

### 6.1 Session check

```sql
SELECT usename, application_name, client_addr, state, backend_start
FROM pg_stat_activity
WHERE usename = '<ROLE_A>';
```

- [ ] Zero rows, or only rows you have identified and approved (e.g., a known admin session with an agreed end time).

### 6.2 Login history check

- [ ] Review database logs or audit logs for successful logins as `<ROLE_A>` over the observation window. Choose a window at least as long as your longest scheduled job and your longest pool lifetime. A weekly or monthly batch job will be missed by a short window; check its schedule.
- [ ] Confirm each scheduled job (cron, batch, migration runner) has run at least once with B since the change.

### 6.3 Observation window

- [ ] Hold for the agreed window (for example, 24 to 72 hours, or one full business cycle). Record the start and end times.

**Evidence:** Session query output (timestamped), log query results for role A over the window, job-run confirmations, and the approving person's sign-off.

---

## 7. Revoke the old credential

Revoke in two steps, not one. Disabling login first makes a rollback still possible; dropping the role does not.

### 7.1 Disable login on A (reversible)

```sql
ALTER ROLE <ROLE_A> NOLOGIN;
```

- [ ] Wait for the observation window (section 6.3) to pass again, with the disabled login. Watch for auth failures. Any failure from a consumer means it still uses A; re-enable A and investigate:
  ```sql
  ALTER ROLE <ROLE_A> LOGIN;
  ```
- [ ] Confirm `pg_stat_activity` shows zero A sessions. If sessions remain on A, identify and close them with the owner's agreement. Only then use:
  ```sql
  SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = '<ROLE_A>';
  ```
  Record each PID's `application_name` before terminating.

### 7.2 Remove the role (irreversible for this role's definition)

- [ ] Confirm section 2.1 ownership check is clean. If `<ROLE_A>` owns objects, reassign ownership to `<ROLE_B>` or to your owner role in a separate, approved step:
  ```sql
  REASSIGN OWNED BY <ROLE_A> TO <ROLE_B>;
  DROP OWNED BY <ROLE_A>;  -- only if privileges were already reviewed and are intentionally removed
  DROP ROLE <ROLE_A>;
  ```
  `DROP OWNED` removes grants, so review it before running. Do not run it reflexively.
- [ ] Remove A from the secret store (delete the version or secret, per your retention policy). Keep the audit trail.
- [ ] Remove A from any pooler config and reload.

**Evidence:** Final session check, role listing before and after, secret-store deletion record, pooler config diff, and sign-off.

**Stop condition for 7.2:** Any unexpected dependency on A (ownership, default privileges, or pooler entries). Stop, restore login, and do not drop.

---

## 8. MySQL notes (if applicable)

- Use `SELECT user, host, db, command FROM information_schema.processlist` for sessions.
- Lock the old account with `ALTER USER '<USER_A>'@'<HOST>' ACCOUNT LOCK;` (reversible with `ACCOUNT UNLOCK`).
- Remove with `DROP USER '<USER_A>'@'<HOST>';` after the observation window.
- Check `host` in the user identity. The same name with a different host is a different account.

---

## 9. Rollback

Rollback is safe at every stage *up to* section 7.2, because A still exists.

| Stage | Rollback action | Result |
|-------|-----------------|--------|
| Section 2 (new role created) | Leave B unused, or drop B if it was never used. | No effect on production. |
| Section 4 (consumer switched) | Point that consumer's config back to A's secret version. Roll out the same way. | Consumer returns to A. |
| Section 4 (pooler reloaded) | Restore the previous pooler config and reload. | Pooler returns to A. |
| Section 7.1 (A set to NOLOGIN) | `ALTER ROLE <ROLE_A> LOGIN;` | A works again. Consumers may reconnect without restart. |
| Section 7.2 (A dropped) | **No simple rollback.** Recreate the role with the same grants and a new password, then re-point consumers. | This is why 7.2 is last and requires sign-off. |

**Rollback drill:** Before starting, rehearse one rollback in a non-production environment, and time it.

---

## 10. Evidence to capture at each stage

Keep evidence without secrets. Never paste connection strings, passwords, tokens, or secret-store values into tickets, logs, or chat.

| Stage | Evidence |
|-------|----------|
| 1. Inventory | Dated inventory file, reviewer name, list of unknown consumers (should be empty). |
| 2. Preparation | Query outputs (role names and counts), grant comparison, test-login success line, secret-store version ID. |
| 3. Introduction | Config/commit hashes, pooler reload log, health checks on A. |
| 4. Consumer switch | Per-service timestamp, old/new role, error rate and latency before and after, `pg_stat_activity` showing B. |
| 5. Connections | Pool max lifetime per service, count of A sessions over time. |
| 6. Verification | Session query, log query for A over the window, scheduled-job confirmations. |
| 7. Revocation | NOLOGIN timestamp, terminated PIDs (if any), role listings before/after, secret deletion record. |
| 9. Rollback (if used) | Trigger reason, timestamps, restored state, and check results. |

---

## 11. Stop conditions (summary)

Halt and move to rollback if any of these occur:

- Auth failure from B that did not occur in pre-check.
- Error rate or p95/p99 latency above the agreed threshold for more than one window.
- Permission denied on a table or sequence that worked before.
- A consumer you did not expect shows up as a user of A.
- Any consumer that cannot be restarted or reloaded within its planned window.
- Replication lag or failover event during the rotation.
- Pooler reload drops live client connections.
- Evidence in section 6 is missing or incomplete. Do not revoke without it.

---

## 12. Sign-off checklist

- [ ] Inventory complete and reviewed.
- [ ] A/B roles have matching grants (diff recorded).
- [ ] Rollback rehearsed.
- [ ] Each consumer switched, verified, and recorded.
- [ ] Observation window passed with no A usage.
- [ ] A disabled (NOLOGIN) and observed for another window.
- [ ] Owner has approved removal of A.
- [ ] A removed from database, pooler, and secret store.
- [ ] Post-rotation review scheduled; next rotation date set.

---

## Open items for you to confirm

1. Which database engine and version you run (assumed PostgreSQL 13+).
2. Whether any consumer connects through a pooler or proxy, and which one.
3. Pool max-lifetime and restart behavior for each service.
4. Whether your secret store supports versioned secrets (assumed yes).
5. The observation window you accept (suggested: 72 hours, or one full weekly job cycle).
6. Who approves section 7.2.
