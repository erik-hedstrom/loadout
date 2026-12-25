# Database Credential Rotation: Zero-Downtime Checklist

**Status:** Guidance only. Nothing in production has been changed.
**Scope:** Rotating database credentials for production services without interruption and without leaving old credentials usable after cutover.
**Companion file:** `consumer-inventory.sample.csv` (sample template for the inventory in Phase 1).

---

## 0. Assumptions (confirm before using this checklist)

| # | Assumption | Why it matters | If it is wrong |
|---|---|---|---|
| A1 | The database is a relational engine with role or user accounts that each have their own password (PostgreSQL, MySQL/MariaDB, SQL Server, Oracle, or a managed equivalent). | The plan relies on separate accounts. | Re-read Section 3 on single-account fallback. |
| A2 | **Overlap is not assumed to be built in.** The plan creates a second account (B) with the same grants as the current one (A), so both are valid during the transition. | Without overlap, any consumer still holding the old secret fails on its next new connection. | If your engine or secrets manager offers true dual-password support, you may use it, but verify the exact behaviour in a non-production environment first. |
| A3 | Credentials are stored in a secrets manager with versioning (for example AWS Secrets Manager, Vault, GCP Secret Manager, Azure Key Vault). Plain environment variables or config files are treated as a consumer-side copy of the secret. | Versioning lets you roll back the stored value. | If secrets live only in env files, add a step to update each file and treat rollback as a redeploy. |
| A4 | Each service runs with its own database identity, or at least one identity per service. | If several services share one account, rotating it affects all of them at once. | Split the identity first, as a separate change, before rotating. |
| A5 | A connection pooler (for example PgBouncer, ProxySQL, RDS Proxy) may sit in front of the database. | Poolers cache or hold credentials separately from the database. | Add the pooler to the inventory as a consumer. |
| A6 | Read replicas receive role or user changes through replication. | Auth on a replica can differ during lag. | Verify auth against each replica directly. |
| A7 | You have a change window and an on-call owner for the rotation. | Rollback decisions need a named decision-maker. | Do not start until these exist. |

---

## Phase 1: Discovery and inventory

Complete this before choosing the sequence. Every row in the inventory is a stop-or-go item.

### 1.1 Database identification
- [ ] Engine and version, and whether it is managed (RDS, Cloud SQL, Azure Database, etc.).
- [ ] Each database instance, cluster, or primary/replica topology.
- [ ] Current account(s) in use for each application: account name, host restrictions, grants, and whether the account owns objects (owning accounts need extra care).
- [ ] Human, admin, migration, reporting, and backup accounts. These are often missed. List them even if you plan to rotate them later.
- [ ] Whether the account has `LOGIN`/`CONNECT` rights and an expiry date set.

**Evidence to capture:** a dump of role/user definitions with grants (no password hashes or secrets), stored in the change record.

### 1.2 Credential storage
- [ ] Where each secret lives: secrets manager path/name, Kubernetes secret, env file, CI/CD variable, parameter store, vault.
- [ ] Current version ID or label of each secret (for example AWSCURRENT, a Vault version number, a K8s resourceVersion).
- [ ] Who can write to each store, and whether automatic rotation is already enabled. **If an automated rotator is active, disable it for the duration** or it may change the credential under you.
- [ ] Copies of the secret that exist outside the store (CI variables, local developer files, backup scripts, documentation). Each one is a consumer.

**Evidence to capture:** list of secret names and version IDs. Never capture secret values.

### 1.3 Dependent services and consumers
For each consumer, record the items in `consumer-inventory.sample.csv`:
- [ ] Service name, owner, environment, and deployment method.
- [ ] Database account it uses, and which secret it reads.
- [ ] **How it loads the secret:**
  - Read once at startup (needs restart to pick up change)
  - Re-read from a mounted file or env on each connection (needs only a new connection)
  - Fetched from the secrets manager at connect time (can pick up the new version without a deploy, if the SDK does not cache too long)
  - Cached in a sidecar or init container (needs a pod restart)
- [ ] Connection pool settings: max size, idle timeout, max lifetime. These determine how long old sessions survive.
- [ ] Behaviour on auth failure: retry, circuit breaker, crash loop, or silent degradation. **A crash loop on auth failure means a bad rollout takes the service down.**
- [ ] Health checks: does the readiness or liveness probe touch the database? Which account does it use?
- [ ] Scheduled jobs, cron, queue workers, migrations, ETL, and reporting tools that run outside the main service. Record their schedule; the longest schedule sets the minimum soak time.
- [ ] Monitoring exporters, backup tools, and BI/analytics connections.
- [ ] Downstream services that depend on this service's health.

**Stop if:** any consumer's loading method is unknown. Find out before rotating. Do not guess.

### 1.4 Connection behaviour and current traffic baseline
- [ ] Current number of open connections per account (group by user/role and by client host).
- [ ] Session age distribution, if your engine exposes it (for example connection start time in the activity view).
- [ ] Current auth failure count (should be zero or close to it; this is your baseline).
- [ ] Current error rate and p95/p99 latency for each consumer, from your dashboards.
- [ ] Pooler auth configuration (if a pooler exists, check whether it stores password hashes or uses an auth query against the database; a stored hash must be updated too).

**Example checks (adapt to your engine; no secrets are included):**
- PostgreSQL: query `pg_stat_activity` grouped by `usename`, `client_addr`, and `backend_start`; check `pg_roles` for `rolcanlogin` and `rolvaliduntil`.
- MySQL/MariaDB: query `information_schema.processlist` or `performance_schema.threads` grouped by `user` and `host`; check `mysql.user` (account lock state and password expiry columns).

**Evidence to capture:** baseline connection counts, auth failure count, error rate, and latency snapshots with timestamps.

---

## Phase 2: Preparation

- [ ] Change record opened with: scope, consumers, window, owner, approvers, rollback owner. (If your team uses the `change-request` process, use it.)
- [ ] Rotation order agreed (Section 4). Lowest-risk consumer first, highest-risk last.
- [ ] Automated rotators disabled for these secrets, and re-enabled only after completion (documented as a step with an owner).
- [ ] Alerts in place for: DB auth failures, connection count per account, consumer 5xx rate, pool exhaustion, and deploy failures.
- [ ] Someone watching the dashboards during each stage. Name them.
- [ ] Communication: notify owners of dependent services and scheduled-job owners. Give them the window and the stop conditions.
- [ ] Deploy pipeline is green and no other deploys are scheduled in the window.
- [ ] Confirmed that you can reach the database with an admin account in case you need to disable or terminate sessions. Test this access before starting.
- [ ] Generated new passwords with your approved generator, stored only in the secrets manager. Do not paste them into chat, tickets, shell history, or logs.

**Evidence to capture:** approved change record, named roles, alert IDs, admin access test result (pass/fail, no credentials recorded).

---

## Phase 3: Choose the sequence (decision point)

**Use the dual-account sequence (Section 4) if:** A2 holds (you can create a second account with the same grants) and every consumer can be updated without losing connectivity.

**Use the single-account fallback (Section 3.1) if:** you cannot create a second account, or your policy forbids it. This path has no overlap and requires a short coordinated window.

### 3.1 Single-account fallback (no overlap)
Use only when the dual-account path is not possible.
1. Update the secret store to the new password, and create a deploy or restart plan for all consumers.
2. Change the database account password. Existing sessions continue to work; **new connections fail** until consumers use the new secret.
3. Immediately restart or reload every consumer in dependency order, watching the health checks.
4. Expect failed requests during the gap. Measure it and record it in the change record.

**Stop condition for this path:** if the gap exceeds the agreed window or the error budget, roll back (Section 6.3).

---

## Phase 4: Dual-account sequence (recommended)

Each step lists the action, the verification, the stop conditions, and the evidence.

### Stage 4.1: Create account B (no consumer change yet)
**Action:**
- Create account B with grants identical to A. Use scripts or migration tooling for reproducibility. Do not hand-edit grants.
- Store B's new password in the secrets manager as a **new version that is not yet the current version** (or a new secret name, if your store does not support versions well).

**Verify:**
- [ ] Grant diff between A and B is empty (compare role membership, privileges, default privileges, and ownership, not just table grants).
- [ ] B can authenticate from a dedicated verification host, not from a consumer. Run a harmless read such as `SELECT 1` or the engine's equivalent. Record the result without the password.
- [ ] B is restricted to the same source hosts or networks as A (if your engine supports host restrictions).
- [ ] Replicas show B can authenticate (A6).

**Stop if:** grants differ, B fails auth on any host, or replica auth fails.
**Rollback:** drop B (if it has no sessions) and remove the unused secret version. Nothing else has changed.
**Evidence:** grant diff output, verification-host auth result, timestamps, secret version ID for B.

### Stage 4.2: Canary consumer (lowest-risk service first)
**Action:**
- Update the canary service's configuration to read B's secret version.
- Deploy or reload so the service connects with B. Use the loading method recorded in 1.3.
- Keep A valid and in the secret store as the previous version.

**Verify (within 10–15 minutes, or longer if jobs are involved):**
- [ ] Service connections use B: the database shows sessions for B from the service's hosts, and none for A from the new pods (or instances).
- [ ] Auth failure count is unchanged from baseline.
- [ ] Health checks pass; error rate and latency are within the baseline range.
- [ ] Pool size is stable; no exhaustion or leak (connection count for B does not grow without bound).

**Stop conditions:**
- Any new DB auth failure attributed to this service.
- Error rate increases by more than the agreed threshold for 5 minutes (set the threshold before the window; for example, 2x baseline).
- Pool exhaustion or crash loop.

**Rollback (canary):** point the service config back to A's secret version and redeploy or reload. A is still valid, so this is safe. Confirm sessions return to A.
**Evidence:** deploy ID, before/after session counts per account, auth failure count, error-rate graph, health check log.

### Stage 4.3: Remaining consumers, one group at a time
Repeat Stage 4.2 for each consumer group in the agreed order. Rules:
- [ ] Only one group in progress at a time.
- [ ] Wait for the previous group to pass verification before starting the next.
- [ ] Respect ordering: update consumers that are called by others only after their dependencies are on B (or ensure dependencies tolerate both).
- [ ] Update scheduled jobs, workers, and migration tooling as their own items. Do not assume they follow the service deploy.
- [ ] Update secondary copies (CI variables, admin tools, dashboards) and record each one.

**Stop condition:** any group fails verification. Halt. Roll that group back to A, leave the others as they are, and investigate. Do not continue with a mixed failure state.

### Stage 4.4: Prove that nothing is still using A
This is the most important gate. Do not skip it.

**Action:** watch the connection and activity views grouped by account A.

**Required soak time:** at least one full maximum connection lifetime (pool max lifetime) **and** at least one full cycle of the longest-running scheduled job. Pick the longer value.

**Verify:**
- [ ] No sessions for A from any consumer host after the soak period.
- [ ] Any remaining A sessions are identified, and the owner is known. Unknown sessions are a stop condition.
- [ ] Scheduled jobs that ran during the soak used B (check their logs or session records).
- [ ] Pooler (A5) no longer routes A connections.
- [ ] Replicas show no A sessions.
- [ ] Zero auth failures across the soak, or each failure is explained and fixed.

**Stop if:** any unknown consumer appears, or any scheduled job has not run during soak and you cannot confirm its credential.

**Evidence:** session counts by account at the start and end of soak, job run records, pooler config snapshot, and the sign-off from the owner.

### Stage 4.5: Revoke account A in two steps
Revocation is split so that the first step can be reversed.

**Step 1: Disable login for A (reversible).**
- Disable login (for example, remove login rights, lock the account, or set it to a non-login role, depending on the engine).
- Do not change or delete A's password yet, so a rollback can restore it exactly.
- Do not terminate sessions yet. Wait 15–30 minutes and confirm the count is still zero.

**Verify:**
- [ ] New connection attempts with A fail as expected (test from a verification host, not a consumer).
- [ ] All consumers still work. Error rate is at baseline.

**Step 2: Remove A (only after a further soak, typically 24 hours or per your policy).**
- Drop A, or set its password to a value no one holds and remove its secret versions from the store.
- Revoke any direct privileges or default privileges that reference A before dropping, so ownership transfers are handled. Transfer object ownership first if A owns objects.
- Terminate any remaining A sessions only after confirming the owner and that the consumer is on B. Terminating sessions can cause errors in in-flight work, so do it with the owner's agreement.

**Verify:**
- [ ] A does not exist, or cannot authenticate, on the primary and each replica.
- [ ] The secrets store has no current or previous version of A's secret that a consumer could read. (If your policy requires keeping a previous version for rollback, mark it as disabled and set a deletion date.)
- [ ] Copies outside the store (CI, config files, documentation) no longer contain A's credentials.

**Stop if:** any consumer fails once A is disabled. Re-enable A immediately (Section 6.2) and investigate.

**Evidence:** timestamps for Step 1 and Step 2, auth attempt results for A, sign-off, updated inventory.

### Stage 4.6: Close the change
- [ ] Re-enable any automated rotator, now pointed at B (or at the new naming convention).
- [ ] Update the inventory with B as the active account and the new secret version IDs.
- [ ] Schedule the next rotation and record the owner.
- [ ] Record lessons learned, especially any consumer that needed a restart or behaved unexpectedly.

---

## Phase 5: Handling existing connections (cross-cutting)

- **Disabling a login does not usually end sessions that are already open.** Old sessions keep working until they close. Plan for this in the soak period.
- **Pools hold sessions.** A session survives until its pool recycles it, which is bounded by max lifetime and idle timeout. Shorter pool lifetimes shorten the soak period.
- **Terminate only with owner agreement.** Terminating sessions is a visible event for users and jobs. Confirm the consumer is on B before terminating its A sessions.
- **Poolers keep their own state.** Check whether the pooler stores credential hashes; if it does, update it as part of each consumer's stage, or the pooler will keep using A.
- **Replicas lag.** Confirm the role change has reached each replica before treating A as gone.
- **Long-running transactions** may hold A sessions past the soak. Find them and decide whether to wait or end them.

---

## Phase 6: Rollback and recovery

### 6.1 Rollback before any consumer has moved
- Drop or disable B. Remove B's secret version.
- Evidence: confirm no B sessions, and record the change as aborted.

### 6.2 Rollback after A has been disabled (Stage 4.5 Step 1)
- Re-enable A's login. Because its password was not changed, consumers that still hold A's credentials resume immediately.
- Point any consumer that moved to B back to A (secret store version or config), and redeploy or reload.
- Confirm sessions and error rate return to baseline.

### 6.3 Rollback during single-account fallback (Section 3.1)
- Restore the previous password on the account, and restore the previous secret version in the store.
- Restart or reload consumers in the same order as the forward path.
- **Caution:** rollback requires the old password to still be available. If you did not record it in the secret store's previous version, you cannot roll back. Confirm this before starting.

### 6.4 Rollback after A has been removed (Stage 4.5 Step 2)
- A cannot be restored from this checklist. Recovery is a new account with new grants, then the dual-account sequence again.
- For this reason, keep Step 2 behind its own explicit approval and its own soak period.

---

## Phase 7: Stop conditions (summary)

Stop and do not proceed if any of these occur. Roll back the current stage if the condition is caused by the rotation.

- [ ] Any consumer whose secret loading method is unknown (Phase 1.3).
- [ ] Grant diff between A and B is not empty.
- [ ] B fails authentication from any host, or replica auth fails.
- [ ] DB auth failures appear for any consumer that is not in the middle of a change.
- [ ] Error rate or latency exceeds the threshold agreed in Phase 2 for longer than the agreed period.
- [ ] Connection pool exhaustion or crash loop in any consumer.
- [ ] Unknown session under A during soak, or a scheduled job whose credential cannot be confirmed.
- [ ] Any consumer fails after A is disabled.
- [ ] Monitoring or alerting is down (you cannot see the stop conditions).
- [ ] Owner or on-call is not reachable during the window.
- [ ] A secret was exposed in a ticket, log, chat, or shell history. Treat as an incident: rotate that secret again, and follow your incident process.

---

## Phase 8: Evidence to capture (by stage)

| Stage | Evidence | Format |
|---|---|---|
| Phase 1 Discovery | Role/user definitions and grants (no secrets), secret names and version IDs, consumer inventory, baseline connection counts, error rate, latency | Inventory file, query output, dashboard snapshot |
| Phase 2 Preparation | Change record, named owners, alert IDs, admin access test, notification confirmation | Ticket, alert list |
| Stage 4.1 Create B | Grant diff output, verification host auth result, replica auth result, secret version ID | Command output (secrets redacted), timestamps |
| Stage 4.2 Canary | Deploy ID, session counts per account before/after, auth failure count, error rate, health check log | Dashboard export, deploy log |
| Stage 4.3 Groups | Per-group entries with the same fields as the canary | Same as above, one row per group |
| Stage 4.4 Soak | Session counts at start and end of soak, job run records, pooler config snapshot, owner sign-off | Query output, ticket comment |
| Stage 4.5 Revoke A | Timestamps for Step 1 and Step 2, auth attempt results for A, updated inventory | Command output, ticket |
| Stage 4.6 Close | Updated inventory, rotator status, next rotation date, lessons learned | Runbook history table |

**Rule:** evidence never includes secret values, password hashes, or connection strings with credentials. Redact before you paste into tickets or chat.

---

## Appendix A: Pre-flight checklist (print this for the window)

- [ ] Phase 1 inventory complete; no unknown loading methods.
- [ ] Phase 2 items complete; owners named.
- [ ] Automated rotator disabled for these secrets.
- [ ] Alerts and dashboards open.
- [ ] Admin access tested.
- [ ] Rollback owner named and reachable.
- [ ] Stop conditions read aloud.

## Appendix B: Post-rotation checklist

- [ ] A removed or disabled per policy, and verified on primary and replicas.
- [ ] Secret store has only the active version of B (plus any approved previous version, marked as disabled).
- [ ] No credentials in CI, config files, or documentation.
- [ ] Rotator re-enabled and pointed at B.
- [ ] Inventory updated.
- [ ] Change record closed with evidence attached.

---

## Open questions for you

1. Which database engine(s) and whether they are managed?
2. Which secrets manager, and does it support multiple versions?
3. Do you run a connection pooler or proxy?
4. What is the longest scheduled job, and what is your pool max lifetime?
5. Do any services share one database account?
