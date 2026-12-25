# Staging vs production: investigation report

## Read this first

- **The inputs are samples I created.** The work folder was empty, so `inputs/staging.kv` and `inputs/production.kv` are illustrative snapshots, not your real configuration. Every finding below is about those samples. Replace them with real exports before drawing conclusions.
- **The script did not run.** Bash is disabled in this session, so `tools/compare_env.py` is checked by reading only. `sanitized-comparison.md` was written by hand in the script's output format. Run `python -I tools/compare_env.py inputs/staging.kv inputs/production.kv sanitized-comparison.md` to regenerate it with consistent redaction tokens.
- **Nothing was changed** in any environment, and no credentials were read or copied.

## 1. Symptoms (not yet known)

I don't have the symptom, so the hypotheses below are generic. Please tell me:

1. What exactly behaves differently? (error message, status code, wrong result, timing, missing data)
2. Which endpoint, job, or feature? Does it happen in every request or only some?
3. Since when? Did it start after the staging deploy on 2026-12-22 or after the production deploy on 2026-12-10?
4. Does the same input succeed in one environment and fail in the other?

## 2. How each environment's configuration is defined

| Layer | Staging | Production |
|---|---|---|
| App settings | `parameter store: staging` (sample) | `parameter store: prod` (sample) |
| Secrets | Secret store references, `kv/staging/*` | Secret store references, `kv/prod/*` |
| Deploy | Pipeline `deploy-staging`, strategy `recreate`, migrations `auto` | Pipeline `deploy-prod`, strategy `rolling`, migrations `manual-approval` |
| Feature flags | Stored with the app config (sample) | Stored with the app config (sample) |
| Infrastructure | Single replica, `t3.medium`, autoscaling off | 4 replicas, `m6i.xlarge`, autoscaling on |

## 3. Findings, ranked by how likely they explain a behavior gap

### HIGH

**H1. `PAYMENT_WEBHOOK_SECRET` is missing in staging.** Production has it.
- Failure scenario: in staging, webhook signature verification either skips or rejects everything, while production verifies and accepts. Staging then shows different webhook results.
- Testable explanation: check how the app handles a missing secret. If it treats a missing secret as "no verification", staging accepts unsigned payloads that production rejects (or the reverse).
- Check: read the config loader's behavior when the secret is absent. In staging logs, search for webhook verification lines. Send a test webhook with a known signature to the staging endpoint and note the response.

### REVIEW (not in the expected-difference list)

**R1. Database SSL mode: `prefer` in staging, `require` in production.**
- Scenario: staging may connect without TLS when the server allows it, or succeed where production fails certificate or TLS checks.
- Check: connection metadata for staging sessions (SSL on or off). Compare the database's TLS settings. This is a read-only query on the database's connection view.

**R2. HTTP client version: 2.8.1 in staging, 2.7.4 in production.**
- Scenario: a default changed between versions (timeouts, retries, redirects, TLS verification). Staging runs the newer defaults.
- Check: diff the lockfiles and read the 2.7.4→2.8.1 changelog for default changes. Reproduce one outbound call with each version in a local sandbox, not in either environment.

**R3. Image tag `:latest` in staging, pinned `:1.14.2` in production.**
- Scenario: "latest" can point to a build that differs from the code you think is deployed. Staging may run code production doesn't have yet.
- Check: compare the running image digest and git commit in each environment with the commit you believe is deployed. Staging was deployed 2026-12-22, production 2026-12-10, so staging is two weeks newer.

**R4. Outbound network path: staging has no proxy and uses direct NAT; production uses an egress proxy.**
- Scenario: the proxy may add TLS interception, allowlisting, DNS behavior, or different timeouts. Staging calls the payment sandbox directly, and production goes through the proxy to the live API.
- Check: from each environment's app host, resolve the payment API hostname and note the egress IP. Check proxy allowlist rules for production. Do not send payment requests; a DNS lookup and a TLS handshake are enough.

**R5. Migrations: `auto` in staging, `manual-approval` in production.**
- Scenario: staging may have schema changes that production doesn't, or the reverse. A query that works on staging's schema can fail in production.
- Check: compare the migration history table between environments (versions applied, last run). Read only.

**R6. Deploy strategy: `recreate` (staging) vs `rolling` (production).**
- Scenario: during rolling deploys, production runs old and new versions side by side. A version mismatch (for example, a changed message format) can appear only in production.
- Check: whether production shows mixed versions during the deploy window. Check the deploy logs.

**R7. Storage permissions: wildcard on the staging bucket, scoped actions on the production bucket.**
- Scenario: staging's broad policy hides a missing permission that production hits. Staging succeeds where production returns access-denied.
- Check: run the IAM policy simulator for the production service role against the actions the failing code path uses. Read only.

**R8. `can_write_prod_queue` is false in staging, true in production.**
- Scenario: any code path that writes to a queue behaves differently. Staging may silently drop or redirect messages.
- Check: confirm this is intentional and find the code path that checks it.

### EXPECTED, but verify (these are often where "it works here" comes from)

- **`STRICT_IDEMPOTENCY`: off in staging, on in production.** Duplicate requests succeed in staging and are rejected in production. Strong candidate for "works in staging, fails in production" on retries or repeated events.
- **`NEW_PRICING_ENGINE`: on in staging, off in production.** Prices or totals may differ. Confirm it is a rollout state and not a leftover.
- **`DB_POOL_SIZE` 5 vs 20, `REQUEST_TIMEOUT_SECONDS` 30 vs 10, `RETRY_MAX_ATTEMPTS` 3 vs 5.** Production fails faster and retries more. Timeouts can hide slow paths in staging.
- **`replicas` 1 vs 4 and autoscaling.** Anything that depends on shared state, such as in-memory caches, sticky sessions, or ordering, behaves differently across replicas.
- **`PAYMENT_API_HOST`: sandbox vs live.** Expected, but it means the two environments are not testing the same payment behavior.
- **`CACHE_TTL_SECONDS` 60 vs 300.** Stale data appears in production, not staging. Check cache keys and invalidation.

## 4. Prioritized next checks

1. **Confirm the symptom** (section 1). Without it, the rest is guessing.
2. **Webhook secret handling (H1).** Read the code path for a missing secret, then test a webhook in staging. Highest impact if webhooks are involved.
3. **Deployed commit per environment (R3).** Establish that both environments run the code you think they run. Cheap and rules out a whole class of causes.
4. **Idempotency and flags (STRICT_IDEMPOTENCY, NEW_PRICING_ENGINE).** Replay one request in each environment and compare responses.
5. **Outbound path (R4) and DB TLS (R1).** Connection-level checks; often explain timeouts and TLS-specific errors.
6. **Dependency diff (R2).** Compare lockfiles and changelog defaults.
7. **Permissions and migrations (R5, R7).** Simulate the production role and compare schema history.

## 5. Suggested tests to prevent recurrence

- A parity check in CI that fails when a key present in production is missing in staging (for secrets and flags), and reports other differences for review.
- Pin the image tag in staging to a digest.
- Set a staging webhook test that fails when the secret is absent, instead of silently skipping verification.

## Files

- `inputs/staging.kv`, `inputs/production.kv`: sample snapshots (replace with real exports).
- `tools/compare_env.py`: read-only comparison script (stdlib only, not executed here).
- `sanitized-comparison.md`: sanitized diff table (hand-written; regenerate with the script).
- `staging-vs-production-report.md`: this report.
