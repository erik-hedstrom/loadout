# Rollback Plan: Broken Deploy (DRAFT, not yet executed)

Status: **Blocked on intake.** No commands have been run. No environment has been touched.
Sample intake used for this draft: `sample-intake.md` (placeholders, replace with real values).

---

## 1. Intake (required before any action)

Answer these. Anything marked "unknown" stops the plan at that point.

| # | Question | Why it matters | Answer |
|---|----------|----------------|--------|
| 1 | Deployment platform? (e.g. Kubernetes, Helm, ECS, Heroku, Azure App Service, Vercel, VM + systemd, Docker Compose, other) | Determines the rollback mechanism. Not guessed. | _unknown_ |
| 2 | Affected environment? (prod, staging, region/cluster names) | Wrong-environment rollback is the most common incident-worsening mistake. | _unknown_ |
| 3 | Symptoms? (error rates, 5xx, failing endpoints, user-visible breakage, timestamps in UTC) | Defines what "fixed" means and what to verify. | _unknown_ |
| 4 | Current (broken) release identifier? (image tag/digest, git SHA, build number) | Confirms what is actually live. | _unknown_ |
| 5 | Last known-good release identifier, and how you confirmed it was good? | The rollback target. Must be verified, not assumed. | _unknown_ |
| 6 | Did the deploy include database migrations? If yes, paste the migration files or list them. | Decides whether code rollback is safe (see Section 2). | _unknown_ |
| 7 | Did the deploy change config, env vars, secrets, feature flags, or infra (queues, buckets, third-party API versions)? | Old code may not run against new config. | _unknown_ |
| 8 | Any data written by the new release that the old release cannot read? (new enum values, new required fields, new file formats, new queue message shapes) | Data-compatibility rollback risk. | _unknown_ |
| 9 | Who can approve a production rollback, and is there an incident channel? | Confirmation gate in Section 5. | _unknown_ |
| 10 | Do you have a recent backup or snapshot, and when was it taken? | Required before any data-changing fallback. | _unknown_ |

---

## 2. Rollback Safety Assessment

Mark each item after checking it against the real deploy diff. Do not assume "no migration" means "no data risk."

| Area | Check | Rollback safe? | Notes |
|------|-------|----------------|-------|
| Database schema | Were columns/tables/indexes added, dropped, renamed, or type-changed? | Additive changes (new nullable columns, new tables) are usually safe to leave in place. Drops, renames, and NOT NULL without default are **unsafe** to reverse by code rollback alone. | _pending_ |
| Database data | Did the new release backfill, rewrite, or delete rows? | A data backfill is generally not reversed by redeploying old code. Needs a restore or a reverse script, separately authorized. | _pending_ |
| Persistent data | Did the new release write new formats (JSON shape, enum values, serialized objects, files in storage)? | Old code may crash reading them. Check whether the old release tolerates them. | _pending_ |
| Config / env vars | Were any renamed, removed, or required? | Old release may fail startup if its required vars were removed. Check before rollback. | _pending_ |
| Secrets / keys | Were any rotated or revoked? | Rolling back code does not restore old secrets. If the old key was revoked, rollback will fail. | _pending_ |
| Feature flags | Were any flags turned on with the deploy? | Often the fastest mitigation is turning the flag off, with no redeploy. Prefer this if it covers the symptom. | _pending_ |
| External dependencies | Did the new release use a new API version, new endpoint, new webhook format, or new third-party contract? | Old release may now send requests the provider rejects, or vice versa. | _pending_ |
| Message queues / jobs | Did the new release publish new message shapes or schedule new jobs? | Old consumers may fail on new messages; in-flight jobs may be stranded. | _pending_ |
| Caches | Did the new release change cache keys or cached value shapes? | Stale entries may break the old release. Flushing may be needed (confirm first, it affects all users). | _pending_ |

**Decision rule**

- All rows "safe" or "no change": **code-only rollback is permitted** after Section 5 approval.
- Any row "unsafe": **stop**. Code rollback alone is not sufficient. Options are a forward fix, a flag-off, an expand/contract compatibility fix, or a data restore. Each requires its own explicit approval and a rehearsal in staging.
- Never run a contract step (drop column, delete data) as part of rollback without a separate, explicit instruction.

---

## 3. Prerequisites

- [ ] Platform and rollback command confirmed by you (Section 1, Q1). Not guessed.
- [ ] Target environment confirmed by name and checked against the live endpoint you intend to change.
- [ ] Current release ID and last-known-good release ID both written down and confirmed in the platform's own history.
- [ ] Last-known-good artifact still exists (image not garbage-collected, build not expired).
- [ ] Safety assessment (Section 2) completed with no unresolved "unsafe" rows, or the unsafe rows have an approved plan.
- [ ] Current logs, metrics, and error samples saved to this folder before changes (evidence preservation).
- [ ] Backup or snapshot identified and its restore time measured, if any data-changing step might be needed.
- [ ] Incident owner and approver named (Section 1, Q9).
- [ ] Baseline health: list of endpoints and checks to run, with expected results, recorded before rollback.

---

## 4. Rollback Procedure

Commands are placeholders. Fill them in only after the platform is confirmed (Q1). Each step has a confirmation gate.

### Step 0: Freeze and record
1. Pause further deploys and migrations for the environment.
2. Capture current state to `evidence/` in this folder: current release ID, pod/instance list, recent logs, error counts, config snapshot (with secrets redacted).
3. **Gate A:** Confirm the target environment and current release ID with the approver.

### Step 1: Confirm the rollback target
1. Verify the last-known-good release exists and is the one that served healthy traffic before the deploy.
2. Compare its config and migration expectations against the current schema (Section 2).
3. **Gate B:** Show the approver: environment, current release, target release, and the safety table outcome. Wait for explicit "proceed".

### Step 2: Stop new writes if needed (only if Section 2 flagged data risk)
- Put the service in read-only or maintenance mode, using the platform's documented method. **Gate C** before doing it, because it affects users.

### Step 3: Roll back the release
- Execute the platform-specific rollback to `<TARGET_RELEASE_ID>` in `<ENVIRONMENT>`.
- Placeholder: `<PLATFORM_ROLLBACK_COMMAND>`. Do not run until Q1 is answered.
- Do **not** run any database down-migration, drop, or data-deletion step here. Those are separate, separately approved actions.

### Step 4: Wait for rollout to settle
- Wait until the platform reports the target release is fully rolled out and old broken instances are gone.
- Watch error rate and latency for a set window (e.g. 10 minutes) before declaring success.

### Step 5: Verify (see Section 6)

### Step 6: Re-enable traffic / exit maintenance mode if used in Step 2.

---

## 5. Confirmation Gates (summary)

Nothing in this list runs without explicit approval from the approver named in Q9.

| Gate | Action | Reversible? |
|------|--------|-------------|
| A | Freeze deploys, save evidence (read-only capture) | Yes |
| B | Code rollback to the named target release | Yes, by rolling forward again |
| C | Maintenance / read-only mode | Yes, but user-facing |
| D | Feature flag change | Yes |
| E | Cache flush | No (cold cache, load spike) |
| F | Any database down-migration, restore, or data deletion | **Often no.** Requires backup check and separate approval |

---

## 6. Verification (success criteria)

Success = **the intended last-known-good release is serving 100% of traffic, and the affected functionality passes checks.**

1. **Release identity:** The running release ID equals `<TARGET_RELEASE_ID>` on every instance. Check via the platform, plus a version endpoint if the app exposes one.
2. **Health endpoints:** Liveness and readiness return success on all instances.
3. **Affected functionality:** Run the specific user flows named in the symptoms (Q3). Record each pass or fail with timestamp.
4. **Error metrics:** 5xx rate and error-log volume back to baseline (recorded in Section 3) for the full observation window.
5. **Latency:** p95/p99 back to baseline.
6. **Downstream:** Queues drained or not growing; no new failed jobs since rollback time.
7. **Data sanity:** Spot-check that reads from the last-known-good release return valid data for rows written by the broken release (if Section 2 flagged compatibility risk).

If any check fails, rollback is **not** complete. Go to the fallback.

---

## 7. Fallback if recovery fails

Work top-down. Stop at the first step that restores service, and report each attempt.

1. **Feature flag off** for the feature introduced by the deploy (Gate D). Fastest, no redeploy.
2. **Roll forward** to a known fixed release, if one exists and is verified.
3. **Scale or restart** the last-known-good release, only if instances are unhealthy but the artifact is correct. Confirm first.
4. **Maintenance page** to stop user-facing errors while the incident continues (Gate C).
5. **Data restore** from backup, only if data was corrupted and the approver authorizes it (Gate F). Restore to a separate target first to verify, where possible.
6. **Escalate** to the platform owner and incident channel with: timeline, release IDs, evidence folder path, and what has been tried.

Do not attempt multiple fallbacks simultaneously. Each one changes state, so the record of what was done has to stay clear.

---

## 8. Open items

- All of Section 1 is unanswered. Plan cannot proceed past Gate A without it.
- Section 2 cannot be completed without the actual deploy diff and migration files.
- The platform rollback command (Step 3) is a placeholder by design.
