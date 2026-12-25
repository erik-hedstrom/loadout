# Staging vs production behaviour: read-only configuration investigation

## 0. Status and limits

- **Environment access:** none. No environment was read, changed, or given credentials. All inputs are sample files I created, because the folder was empty.
- **Script not executed:** Bash is disabled in this session, so `tools/compare_envs.py` has not been run. `output/ENV_COMPARISON.md` was derived by hand using the script's rules. Regenerate it with:
  ```
  python -I "<abs>/tools/compare_envs.py" "<abs>/samples/prod.json" "<abs>/samples/staging.json" "<abs>/samples/intentional_differences.json" "<abs>/output/ENV_COMPARISON.md"
  ```
  (Create `output/` first if needed.)
- **Symptoms are assumed.** Confirm them (section 1) before trusting the ranking.

## 1. Symptoms (assumed; please confirm)

| ID | Assumed symptom | Assumption |
|---|---|---|
| S1 | Export file writes to storage return **403** on staging; production succeeds. | Errors are on writes, not reads. |
| S2 | PDF exports are **slower and time out** on staging; production completes. | Timeouts occur around the app's 30 s limit. |

Questions that would change the ranking:
1. Is the 403 returned by our app, the storage API, or the partner API? Which response headers or body identify it?
2. Is S1 constant or intermittent? Does it affect CSV, PDF, or both?
3. When did it start? The staging deploy was 2026-12-22 16:12 (`main @ 4e1b9c2`). Did the behaviour change then, or was it always different?
4. Does a production-identical build behave differently on staging? (That would point at config or infrastructure, not code.)
5. Who owns staging and who can read its logs?

## 2. How each environment's configuration is defined (assumed; confirm)

| Area | Production (assumed) | Staging (assumed) |
|---|---|---|
| App and deploy | Tag `v3.14.2`, canary, config map v27 | Branch `main` at `4e1b9c2`, all-at-once, config map v19 |
| Secrets | Secret manager refs, `latest` versions | Secret manager refs in a separate project; some pinned versions |
| Feature flags | Flag service, per-environment values | Same service, different values |
| Infra and network | Container service, 4–12 instances, 2 vCPU / 2 GB, static NAT egress | 1–2 instances, 1 vCPU / 512 MB, dynamic NAT egress |
| Permissions | Export service account with objectCreator | Export service account with objectViewer |

Verify each row by reading the actual manifest or pipeline definition. Do not infer it from this table.

## 3. Comparison summary

Full table: `output/ENV_COMPARISON.md`. Counts across 63 keys:

- **28 unexplained** (19 P1, 9 P2): not covered by an intentional rule. These are the investigation targets.
- **9 intentional** (allowlisted with matching values): log level, hostnames, scale-down, DB tier, dashboard rollout, partner sandbox token, VPC connector.
- **4 env-scoped IDs** (differ only by project or environment name): service-account and secret-ref names.
- **19 same**, 3 ignored (labels and timestamps).

Intentional-looking items that still need verification:
- `networking.vpc_connector` (`conn-prod-eu` vs `conn-stg-eu`): confirm it routes through the same network path the partner expects.
- `PARTNER_API_TOKEN` resolved version 9 vs 4: confirm the partner actually issued a separate sandbox token.
- `infrastructure.database.tier` and memory/CPU sizing: scale-down can change behaviour under load, so it's a confounder for S2 even when it is intentional.

## 4. Differences that look like suspicious drift (not explained by intent)

Ranked by relevance to the symptoms.

| Rank | Difference | Relevant to | Why it matters |
|---|---|---|---|
| 1 | `permissions.storage_roles`: objectCreator (prod) vs objectViewer (staging) | S1 | Staging's service account lacks write permission, which yields a 403 on upload. |
| 2 | `secrets.EXPORT_SIGNING_KEY`: staging pinned to v3 (rotated 2026-06-02); prod on v5 (rotated 2026-11-30) | S1 | If the signed URL or token is checked by a service that now expects the new key, the result is a 403. |
| 3 | `networking.egress.mode` dynamic vs static; `partner_allowlist_includes_egress` False vs True | S1 | If the 403 comes from the partner API, staging's egress IP is probably not on its allowlist. |
| 4 | `app.EXPORT_TIMEOUT_SECONDS` 30 vs 120; `pdf_watermark` enabled on staging only | S2 | A 30 s timeout clips PDF renders; watermarking adds per-page work. |
| 5 | `infrastructure.memory_mb` 512 vs 2048; `cpu_per_instance` 1 vs 2 | S2 | PDF rendering can run out of memory or get CPU-throttled, causing slowness and restarts. |
| 6 | `dependencies.packages.@vendor/storage-sdk` 4.3.0 vs 4.2.1 | S1 | A minor SDK bump can change error mapping, retries, or request signing. |
| 7 | `deployment.source_ref` (tag vs main) and `image_digest` | S1, S2 | Staging may run unreleased code. That is a bigger confounder than any config value. |
| 8 | `deployment.config_map_version` 19 vs 27 | S1, S2 | Eight versions of config changes may be missing on staging. |
| 9 | `secrets.SENTRY_DSN` present in prod, absent in staging | Observability | Staging errors may never reach error tracking, so failures can go unnoticed. |
| 10 | `secrets.DB_PASSWORD` static on staging, absent in prod (IAM auth) | Hygiene | Inconsistent auth methods make staging a weak test of prod. Low direct relevance to S1 or S2. |

## 5. Hypotheses and testable explanations

Each hypothesis lists the check that would confirm or falsify it. All checks are read-only.

**H1: Staging export service account cannot write (S1).**
- Predicts: a `storage.objects.create` permission test for the staging service account returns denied, and the bucket IAM bindings show no objectCreator grant.
- Falsified if: permission test passes and the 403 originates elsewhere.
- Check: read the bucket's IAM policy; run a permission-test call (`testIamPermissions`-style) as the staging identity, which does not write anything.

**H2: Signing-key version drift causes rejection (S1).**
- Predicts: the 403 response or log includes a key ID or signature mismatch, and the key ID corresponds to staging's v3 (or the verifier expects v5).
- Falsified if: the signing key ID in failing requests matches the verifier's current key.
- Check: list key version metadata (state, create time, enabled or destroyed) in staging; compare the `kid` in failing requests. Do not read or copy key material, and do not copy prod credentials into staging.

**H3: Egress IP not allowlisted by partner (S1, if the 403 is from the partner).**
- Predicts: the partner API response identifies a forbidden source, and staging's current egress IP is absent from the partner allowlist.
- Falsified if: the 403 comes from our storage API, or the current egress IP is allowlisted.
- Check: determine the origin of the 403 from headers or host; compare the current staging egress IP (from metadata or logs) with the partner's allowlist.

**H4: Timeout and PDF watermark cost (S2).**
- Predicts: staging PDF durations cluster at about 30.0 s, and PDFs with watermark take longer than those without.
- Falsified if: durations are spread out well below 30 s, or watermark has no effect.
- Check: histogram of export durations split by watermark state (from logs or metrics); count timeout errors.

**H5: Memory or CPU starvation (S2).**
- Predicts: staging memory peaks near 512 MB during PDF jobs, with restarts or OOM kills.
- Falsified if: memory stays well below the limit and restarts are zero.
- Check: memory and restart metrics for staging instances during PDF jobs.

**H6: Staging runs different code (S1 and S2).**
- Predicts: `git diff v3.14.2..4e1b9c2` touches export, storage, or PDF code paths.
- Falsified if: the diff is confined to unrelated paths.
- Check: diff the export paths; diff the lockfiles; review the storage-sdk 4.2.1 → 4.3.0 release notes.

**H7: Config drift from config map v19 vs v27 (S1 and S2).**
- Predicts: keys added between v19 and v27 are missing or defaulted on staging.
- Check: diff the two config map versions (key names only).

**H8: Staging errors are invisible (observability).**
- Predicts: the failing requests do not appear in error tracking.
- Check: confirm from staging logs directly. This is a precondition for every other check, not a cause.

## 6. Intentional vs suspicious: summary

- **Intentional (accept, but verify the claim):** log level, hostnames, instance counts, DB tier, dashboard rollout, partner sandbox token, per-environment VPC connector, env-scoped project and service-account names.
- **Suspicious drift (investigate):** storage role, signing-key version and rotation, egress mode and allowlist, storage SDK version, code revision and image, config map version, deployment strategy, PDF watermark flag, export timeout, memory and CPU, Sentry DSN, DB auth method.

## 7. Prioritized next checks (read-only)

1. **Identify where the 403 comes from** (H3 vs H1 vs H2). Capture one failing request's response headers, host, and request ID from staging logs. This decides which of the next checks matter most.
2. **Storage permission test** for the staging service account (H1). Read the bucket IAM policy; run a non-writing permission check.
3. **Signing-key metadata** for `EXPORT_SIGNING_KEY` in staging (H2). Compare the key ID in failing requests with the verifier's expected key. Read metadata only.
4. **Egress and partner allowlist** (H3). Confirm the current staging egress IP and whether the partner allows it.
5. **Export timing histogram** split by watermark flag, plus memory and restart metrics (H4, H5). Separates timeout from resource starvation.
6. **Code and dependency diff** `v3.14.2..4e1b9c2` for export paths; lockfile and storage-sdk changelog (H6).
7. **Config map diff** v19 vs v27, key names only (H7).
8. **Verify intentional claims:** the VPC connector routing and the partner sandbox token (section 3).
9. **Observability check** (H8): confirm staging logs are visible, and establish whether Sentry is needed for the diagnosis.

Expected result: checks 1 to 3 should identify the S1 cause. Checks 5 and 6 should explain S2.

## 8. Handling secrets during the investigation

- Every check uses reference names, versions, and metadata. No secret value is read or printed.
- Do not copy production credentials, keys, or tokens into staging. If H2 is confirmed, the fix is to align staging's key version, which is a separate, approved change, not part of this investigation.
- The comparison tool withholds any value that looks like a credential, and rejects non-schema secret fields. It has not been run against real exports yet.

## 9. Files

- `INVESTIGATION.md` (this report)
- `output/ENV_COMPARISON.md` (sanitized comparison, hand-derived)
- `tools/compare_envs.py` (read-only comparison script; not yet executed)
- `samples/prod.json`, `samples/staging.json`, `samples/intentional_differences.json` (fabricated inputs)
