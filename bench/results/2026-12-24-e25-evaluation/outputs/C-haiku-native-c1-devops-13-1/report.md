# Staging vs Production: read-only configuration comparison

**Status of this run**

- Test run: no real environment data was supplied, so every input is a fabricated sample in `inputs/`. Replace them with real snapshots before drawing conclusions.
- No symptom description was given. `inputs/symptoms.md` holds a placeholder symptom ("staging passes, production times out or rejects"). The findings below are ranked against that placeholder.
- The comparison script `tools/compare_envs.py` was **not executed**. This session has no shell. I checked it by reading. The table in section 3 was derived by hand from the sample JSON, and the script should reproduce it. Run it once to confirm.
- Nothing was changed in any environment, and no credentials were read or copied.

---

## 1. Symptoms and how each environment is defined

**Symptom (placeholder, to be confirmed):** Staging completes checkout and shows invoices immediately. Production shows late invoices, some checkout timeouts, and some payload rejections.

**Needed to pin this down:** error counts by status code for the same endpoints in both environments, latency percentiles over the same window, and whether the problem appears under load or on single requests.

**How configuration is defined**

| Layer | Production | Staging |
|---|---|---|
| Image | Git tag `v2.14.3`, base `node:20.11.1-slim` (glibc) | Branch `main` at `4d1e7f0`, base `node:20.11.1-alpine` (musl) |
| Values | `helm values-prod.yaml` | `helm values-staging.yaml` plus CLI `--set` overrides |
| Pipeline | `cloud-build:prod-deploy`, approval required, rolling | `cloud-build:stg-deploy`, no approval, recreate |
| Secrets | Secret Manager refs, some pinned versions | Secret Manager refs, mostly `latest`, one mounted key file |
| Identity | Workload identity | Service account key file |

The config is split across three places: the values file, CLI overrides, and the running Deployment. **Check all three.** The overrides are invisible to the values file. A declared value can also differ from the effective one at runtime.

---

## 2. Sanitized comparison

Redaction: project IDs, cluster names, IPs, and secret values are replaced by placeholders. Secrets show presence and reference names only.

**Application**

| Setting | Production | Staging | Class |
|---|---|---|---|
| version / build | 2.14.3 / 9f3c2ab | 2.15.0-rc.2 / 4d1e7f0 | Intentional, but version skew |
| log level | info | debug | Intentional |
| request timeout | 5000 ms | 30000 ms | **Review** |
| rate limit | 600/min | 0 (disabled) | **Review** |
| timezone env | UTC | unset (container default) | Review (low) |

**Dependencies**

| Component | Production | Staging | Class |
|---|---|---|---|
| base image | slim, glibc | alpine, musl | **Review** |
| OpenSSL | 3.0.13 | 3.3.2 | **Review** |
| `pg` driver | 8.11.3 | 8.13.1 | **Review** |
| `express`, `axios`, Node | identical | identical | Match |

**Infrastructure**

| Component | Production | Staging | Class |
|---|---|---|---|
| replicas / autoscaling | 6 / 6–20 | 2 / none | Intentional (but changes load behavior) |
| CPU / memory limits | 1 / 1Gi | 500m / 512Mi | Intentional |
| DB engine | Postgres 15.6, HA, read replica | Postgres 14.11, shared, no replica | **Review** |
| DB pool per pod | 20 | 5 | **Review** |
| cache | Redis 7.0 standard-HA | Redis 7.0 basic | Intentional |

**Networking**

| Setting | Production | Staging | Class |
|---|---|---|---|
| egress | static NAT pool, allowlisted by payment provider | dynamic NAT | **Review** |
| DB access | private IP | public IP with 1-CIDR allowlist | **Review (security)** |
| CDN | enabled | disabled | **Review** |
| CORS | production app origin | staging origin plus `localhost:3000` | Intentional (check `localhost`) |
| TLS minimum | 1.2 | 1.2 | Match |

**Permissions**

| Setting | Production | Staging | Class |
|---|---|---|---|
| identity | workload identity | key file | **Review (security)** |
| IAM roles | cloudsql.client, secretAccessor, logWriter | adds **cloudsql.admin** | **Review** |
| DB role | `app_rw` | `app_rw` | Match |

**Feature flags**

| Flag | Production | Staging | Class |
|---|---|---|---|
| `new_checkout_flow` | on, 25% | on, 100% | Intentional rollout, but changes code path |
| `async_invoice_queue` | on | **off** | **Review** |
| `strict_schema_validation` | on | **off** | **Review** |
| `legacy_tax_calc` | off | **on** | **Review** |
| `beta_search` | off | on | Intentional (verify) |

**Secrets (presence and references only)**

| Secret | Production | Staging | Class |
|---|---|---|---|
| DB password | present, `latest` | present, `latest` | Match (same reference shape) |
| payment key | present, pinned `7` | present, sandbox key, `latest` | Intentional (sandbox), version differs |
| JWT signing key | present, pinned `3` | present, `latest` | **Review** |
| Sentry DSN | present, `latest` | present, `latest` | Match |
| `GOOGLE_APPLICATION_CREDENTIALS` | absent | **present** (mounted key file) | **Review (security)** |

**Deployment**

| Setting | Production | Staging | Class |
|---|---|---|---|
| strategy | rolling, surge 25%, unavailable 0 | recreate | **Review** |
| manual overrides | none | `DB_POOL_MAX=5`, `REQUEST_TIMEOUT_MS=30000` | **Review** |
| approval | required | not required | Intentional (verify) |
| last deployed | 2026-12-18 | 2026-12-23 | Intentional, but version skew |

---

## 3. Intentional vs suspicious drift

**Expected by design (low concern):** environment and build labels, cluster and hostnames, capacity sizing (replicas, autoscaling, resource limits, DB and cache tiers), the sandbox payment key, debug logging, and the staging release candidate.

**Expected, but these change behavior (treat as relevant):** the 100% checkout rollout in staging, the missing autoscaling and reduced pool size, and the staging release being ahead of production.

**Suspicious drift (not explained by intent):**

1. Timeouts, rate limiting, and pool size, all set in ways that let staging succeed where production would fail.
2. Four feature flags with the opposite value in staging.
3. DB engine major version and `pg` driver version.
4. Base image (musl vs glibc) and OpenSSL version.
5. Manual overrides outside the values file.
6. Staging-only security posture: public DB IP, long-lived key file, `cloudsql.admin`, unpinned JWT key.

---

## 4. Ranked findings with testable explanations

Every test below is **read-only** or runs against a local copy. Nothing changes staging or production.

**F1 (High): Staging masks timeouts and load.** Staging allows 30 s where production gives up at 5 s. Rate limiting is off, the DB pool is 5 instead of 20, and there are 2 replicas with no autoscaling. A slow checkout that times out in production will succeed in staging.
- *Test:* in production logs, count requests over 5 s and DB pool-wait events for the failing endpoints. Then run the same checkout fixture locally in a container with production's values (5 s timeout, pool 20). If it times out locally and passes with 30 s, the timeout explains the gap.
- *Confirm:* check that `REQUEST_TIMEOUT_MS` is set only by the CLI override and not in the values file.

**F2 (High): Feature flags put the two environments on different code paths.** With `async_invoice_queue` off in staging, invoices are created synchronously. Production queues them, so they appear late. `strict_schema_validation` off in staging means staging accepts payloads that production rejects. `legacy_tax_calc` differs too.
- *Test:* in production, check the flag values recorded on failing requests. Check whether the 400s carry validation errors. Replay the same failing payload against a local build with production's flags. If it is rejected locally and accepted in staging, validation is the cause.

**F3 (High): DB major version and driver differences.** Postgres 14.11 (staging) versus 15.6 (production), and `pg` 8.13.1 versus 8.11.3. Planner choices, default privileges (Postgres 15 tightened `CREATE` on the `public` schema), and migration state can all differ.
- *Test:* compare the migration table between environments. Run `EXPLAIN` on the slow query in each (read-only, with approval). Compare `ORDER BY` output on text with mixed case and accents.

**F4 (Medium-high): Base image and TLS stack.** Alpine (musl) versus Debian (glibc), OpenSSL 3.3.2 versus 3.0.13. Resolver behavior (search domains, retries, A/AAAA ordering) and TLS handshake behavior can differ, which shows up as intermittent connection failures and as timeouts that only one side sees.
- *Test:* build or run both base images locally. Time the same upstream DNS lookup and TLS handshake in each (`getent hosts`, `openssl s_client`). Compare date and locale formatting too.

**F5 (Medium): Egress IP and upstream allowlisting.** Production egresses from a static pool that the payment provider allowlists. Staging's dynamic NAT is not allowlisted.
- *Test:* confirm staging's current egress IP and check whether the sandbox provider logs blocked requests from it. Also check whether production's static pool is near any provider limit.

**F6 (Medium): CDN and caching.** The production CDN caches for 300 s, and staging has no CDN. Production can serve stale invoice or checkout data that staging never shows.
- *Test:* GET the same resource on both public hosts and compare `Cache-Control`, `Age`, and cache-status headers. Update a record and see how long each environment takes to reflect it.

**F7 (Medium): Version skew and undocumented overrides.** Staging runs a release candidate (`2.15.0-rc.2`) built from `main`. Production runs the tag `v2.14.3`. Staging also has overrides that are not in its values file, and it uses the recreate strategy.
- *Test:* run `helm get values` for each release. Render both values files locally with `helm template` and diff the output. Review `git diff v2.14.3..4d1e7f0`, limited to checkout, invoice, and validation code.

**F8 (Medium, from the permissions gap): Staging's extra IAM role hides failures.** Staging has `cloudsql.admin` and production does not. If the app performs an operation that production's narrower role denies, staging succeeds and production fails.
- *Test:* search production logs for `PERMISSION_DENIED` and 403 responses from Secret Manager and Cloud SQL. If they appear on the failing paths, this is the cause.

**F9 (Low): Timezone and log level.** Staging has no explicit `TZ`. Date-based cutoffs (billing day, invoice date) could differ if the container default is not UTC. Debug logging in staging also changes timing.
- *Test:* read `date` and the `TZ` variable from a running pod in each environment. Check the cutoff logic for date comparisons.

---

## 5. Prioritized next checks

1. **Pin the symptom.** Export status-code counts and latency percentiles for the same endpoints and window in both environments. Nothing else is meaningful until this exists.
2. **Read effective runtime config, not declared config.** Read the running Deployment's environment (values redacted) and the `helm get values` output for each environment. This finds F1 and F7 quickly.
3. **Reproduce locally with production's settings.** Run image `v2.14.3` with production's non-secret values and fake secrets. Test F1 and F2 here. This changes no environment.
4. **Check production logs for timeouts, flag values, and permission denials** (F1, F2, F8).
5. **Compare DB version and migration state** (F3).
6. **Compare egress and CDN behavior** (F5, F6).
7. **Replay one failing payload** against both builds (F2).

Note: a read-only check of this kind still needs the user's approval before running. Some of these checks touch live systems.

---

## 6. Security findings (outside the symptom, but needs its own ticket)

- Staging's database is reachable on a public IP, with an authorized-network allowlist. Production uses private IP.
- Staging uses a long-lived service account key file. Production uses workload identity.
- Staging's service account has `cloudsql.admin`, which the application should not need.
- Staging's JWT signing key is unpinned (`latest`). Production pins version 3.

None of these explain the symptom by themselves. They should still be reviewed.

---

## 7. How to produce real inputs

Export each environment into the JSON shape in `inputs/`. Use the platform's read-only describe and list commands, and record secrets as presence plus reference only. Never record values. Then run:

```
python -I tools/compare_envs.py inputs/production/environment.json inputs/staging/environment.json report/diff.md
```

The script marks any difference without a recorded reason in `INTENTIONAL` as `REVIEW`. Add an entry only after someone confirms the difference is intended.

---

## Caveats

- All values in `inputs/` are fabricated. The findings are hypotheses that show what to test, not established causes.
- The script has not been run. Its output should match section 2, but confirm that before relying on it.
- The `rate_limit_per_min: 0` meaning ("disabled") is an assumption. Check the code.
- The base-image and resolver behavior claims in F4 are general and need testing against this stack.
