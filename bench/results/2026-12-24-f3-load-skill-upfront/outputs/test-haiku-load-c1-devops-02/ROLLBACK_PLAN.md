# Production Rollback Plan (DRAFT: do not execute until intake is complete)

Status: **BLOCKED ON INTAKE.** The platform, release identifiers, and symptoms are not yet known, so no command in this document is runnable. Every `<PLACEHOLDER>` must be replaced with a value you confirm.

---

## 1. Intake (answer these before anything else)

| # | Question | Answer |
|---|---|---|
| 1 | **Deployment platform?** (e.g. Kubernetes, ECS, Heroku, Vercel, Fly.io, Azure App Service, VM + systemd, Docker Compose, other) | |
| 2 | **Affected environment?** (prod, staging, region/cluster names) | |
| 3 | **Symptoms?** Error rates, HTTP codes, failing endpoints or features, start time (UTC), who is affected | |
| 4 | **Current release?** Version, tag, image digest, or commit SHA currently serving traffic | |
| 5 | **Last known working release?** The exact identifier, and how you confirmed it was healthy | |
| 6 | **What did this deploy change?** Migrations, config/env vars, feature flags, new external API versions, queue/message formats | |
| 7 | **Did any migration run?** Which ones, and are they recorded in the migration table? | |
| 8 | **Is there a recent database backup or point-in-time restore available?** Time of last good backup | |
| 9 | **Who can approve a rollback, and who is on call?** | |
| 10 | **Access:** do you have deploy rights and DB rights in this environment? | |

Please send the answers (or the platform, release IDs, and deploy notes) and I'll replace the placeholders with real commands for that platform.

---

## 2. Rollback safety assessment

Check each item against the deploy diff. Any "yes" in the **Blocks rollback** column means the app cannot simply be reverted without more work.

| Change type | Example | Blocks rollback? | Action |
|---|---|---|---|
| Additive schema change | New nullable column, new table, new index | No, normally | Old code ignores it. Confirm the old code does not require a NOT NULL default. |
| Destructive schema change | Dropped column/table, renamed column, narrowed type | **Yes** | Old code expects the removed shape. Needs a compatibility fix or a restore. |
| Data transformation | Backfill, rewritten values, changed encoding, merged rows | **Yes, if lossy** | Old code may misread new values. Check whether the transform is reversible. |
| New NOT NULL / constraint | Added constraint enforced by new code | Possibly | Old code inserts may now fail. |
| Config / env var rename or removal | `DB_URL` renamed to `DATABASE_URL` | Possibly | Roll back config together with the app. |
| Secret or key rotation | New signing key, rotated API token | **Yes, if old tokens are revoked** | Tokens issued by the new release may be rejected by the old one. |
| Feature flag default changed | New path turned on by default | No, usually | Flip the flag off first; it's the fastest mitigation. |
| External API version change | Upgraded to a new provider API or SDK | Possibly | Old code may break against the new provider contract. |
| Message / queue / event format change | New payload shape on a queue | **Yes** | Messages written by the new release may be unreadable by the old consumer. Drain or dual-read first. |
| Cache key or session format change | New serializer, new key prefix | Possibly | Old code may fail on new cache entries. Flush or namespace them. |
| Irreversible side effects | Emails sent, charges made, files deleted | Not a schema issue | Rollback does not undo these. Report them separately. |

**Decision:**
- All "No" or "Possibly" with a clear compatibility check: **app-only rollback is acceptable** after the checks in Section 3.
- Any "Yes": **stop**. Choose either a forward fix (preferred when the change is small) or a database restore, which needs explicit approval because it discards data written since the backup.

---

## 3. Prerequisites (must all be true before rollback)

- [ ] Intake questions 1 through 6 answered and confirmed by you
- [ ] Target release identified **and verified** as healthy in the past (check its image digest, tag, or SHA, not just a name)
- [ ] Database backup or snapshot taken **now**, labelled with the incident ID and time
- [ ] Current state captured: current release ID, config values (secrets redacted), replica count, and the last 15 minutes of error logs
- [ ] Old release's config is compatible with the current database schema (see Section 2)
- [ ] Old release's secrets and tokens are still valid
- [ ] Traffic can be shifted or paused if needed (load balancer, maintenance mode, or feature flag)
- [ ] Rollback approver has confirmed the target and the plan in writing

---

## 4. Procedure

Each step lists the action and what I need from you before running it. **Nothing in this section is executed without confirmation of the exact target.**

### Step 0: Stop the bleeding (optional, lowest risk)
If a feature flag or a single toggle controls the broken functionality, turn it off first. This is faster and reversible.
- Action: `<DISABLE_FLAG_CMD>` for flag `<FLAG_NAME>` in `<ENV>`
- Confirm: flag name and environment

### Step 1: Snapshot current state
- Action: record current release `<CURRENT_RELEASE>`, config, replica count, and error logs to `<EVIDENCE_DIR>`
- No data changes. Safe to run.

### Step 2: Back up the database (if a database is involved)
- Action: `<BACKUP_CMD>` labelled `<INCIDENT_ID>-pre-rollback`
- Confirm: backup completed and restorable (check the backup's size and timestamp)

### Step 3: Roll back the application
- Target: `<LAST_KNOWN_GOOD_RELEASE>` (image digest / tag / SHA)
- Action: `<ROLLBACK_CMD>` in `<ENV>`
- Confirm: target identifier, environment, and that no migration is being reversed in this step

### Step 4: Roll back configuration (only if the deploy changed config)
- Action: restore `<CONFIG_SNAPSHOT>` for `<ENV>`
- Confirm: which keys change; never print secret values

### Step 5: Schema / migrations
- Default: **do not run down-migrations.** They are often destructive and untested.
- If a migration must be reversed: confirm the exact migration ID, that it is reversible, and that a backup exists from Step 2. Requires explicit approval.

### Step 6: Verify (see Section 5)

---

## 5. Verification (success criteria)

Success means **the intended previous release is serving traffic** and **the affected functionality passes health checks**.

1. **Right release:** the running instances report `<LAST_KNOWN_GOOD_RELEASE>` (version endpoint, image digest, or SHA). Check every instance or pod, not just one.
2. **Serving traffic:** all instances are ready, and the load balancer routes to them. No 5xx or error-rate spike for 15 minutes.
3. **Health checks:** `<HEALTH_URL>` returns 200 and the dependency checks pass (database, cache, queue, external API).
4. **Affected functionality:** run the smoke tests for `<AFFECTED_FEATURE>`:
   - `<SMOKE_TEST_1>`
   - `<SMOKE_TEST_2>`
5. **Errors:** error rate and latency are back to the baseline from before the deploy. Logs show no new error signatures.
6. **Data:** spot-check that reads of data written during the bad release still succeed, or are known and reported.

Rollback is **not complete** until items 1 to 5 pass. Record the time and the results.

---

## 6. Fallback if recovery fails

If the rollback target does not come up healthy, or the symptoms persist after 15 minutes:

1. **Stop further rollback attempts.** Do not roll back to a second, older release without a new decision.
2. **Enable maintenance mode or fail over** to a standby or static page, if one exists (`<MAINTENANCE_CMD>`).
3. **Check whether the database is the cause.** If the old release cannot read the current schema, go to Section 2. Choose a forward fix, or a database restore from the Step 2 backup with explicit approval.
4. **Forward fix:** ship the smallest possible patch that restores compatibility, through the normal release path with a fresh health check.
5. **Escalate** to `<ON_CALL_CONTACT>` with the evidence directory, the timeline, and the state of the database.

---

## 7. Communication and record

- Post the status update to `<INCIDENT_CHANNEL>` at start, after rollback, and after verification.
- Keep a timeline: time of deploy, time of symptoms, time of each step, approver name, and results.
- After recovery, plan a post-incident review and a fix so this release can be re-attempted safely.
