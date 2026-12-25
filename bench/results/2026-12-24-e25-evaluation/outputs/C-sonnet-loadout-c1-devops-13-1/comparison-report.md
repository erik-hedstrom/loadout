# Staging vs production: sanitized comparison

> **This analyses fictional sample data** in `sample-inputs/`. It says nothing about your real environments. No environment was contacted or changed, and the commands below have not been run.

## 1. To confirm before applying this to your system

| Question | Assumed for the sample |
|---|---|
| What differs, exactly? | Large exports return 504 in staging and succeed in production |
| Since when, and after what change? | Unknown |
| How is configuration defined? | Kubernetes manifests, Terraform, per-environment flag file |
| Do the files match what is running? | Not verified |
| Which differences are deliberate? | No record, so the classifications below are judgments |
| Are the two log samples the same size of export? | Roughly, but not verified |

## 2. Summary

The 504 has an immediate explanation: staging builds the export inside the HTTP request, which took **46.3 s**, and the load balancer gives up at **30 s**. Production returns 202 and hands the work to a worker.

Staging rendering is also **3.3 times slower** (41.8 s against 12.5 s). CPU limit and renderer version could each explain that; these samples cannot separate them.

**Do not just turn on `EXPORT_ASYNC` in staging.** Staging has no queue, queue URL, queue permission, queue egress or running worker.

Separately, **staging references a production SMTP secret** and its role is allowed to request it. This is unrelated to the 504 but should be looked at first.

## 3. Comparison

Aliases: `<ACCT_S>` and `<ACCT_P>` are the staging and production accounts; `<DB_S>` and `<DB_P>` the database hosts; `<BUCKET_S>` and `<BUCKET_P>` the export buckets. No secret values were read; the sample holds references only.

| Area | Item | Staging | Production | Assessment |
|---|---|---|---|---|
| Flag | `EXPORT_ASYNC` | false | true | **Suspicious** |
| App | `EXPORT_QUEUE_URL` | absent | present, in `<ACCT_P>` | **Suspicious** |
| App | `DB_HOST` | `<DB_S>` | `<DB_P>` | Intentional |
| App | `EXPORT_BUCKET` | `<BUCKET_S>` | `<BUCKET_P>` | Intentional |
| App | `LOG_LEVEL` | debug | info | Likely intentional |
| App | `DB_POOL_MAX` | 5 | 20 | Unknown |
| Secret | `DB_PASSWORD` reference | `<ACCT_S>`, `staging/db` | `<ACCT_P>`, `prod/db` | Intentional |
| Secret | `SMTP_PASSWORD` reference | **`<ACCT_P>`, `prod/smtp`** | `<ACCT_P>`, `prod/smtp` | **Suspicious: isolation** |
| Dependency | `report-renderer` | 4.2.0 | 4.1.3 | **Suspicious** (or an upgrade under test) |
| Dependency | `node`, `pg` | 22.11.0, 8.13.1 | same | No difference |
| Deploy | API replicas | 1 | 3 | Likely intentional |
| Deploy | CPU limit where rendering runs | 500m (API) | 2000m (worker) | Unknown |
| Deploy | API CPU / memory | 500m / 1Gi | 1000m / 2Gi | Likely intentional |
| Deploy | Worker replicas | 0 | 2 (2000m, 2Gi) | **Suspicious** |
| Infra | DB class | db.t4g.medium | db.r6g.large | Likely intentional |
| Infra | DB engine | postgres 16.4 | same | No difference |
| Infra | Load balancer idle timeout | 30 s | 30 s | No difference, but it sets the failure point |
| Infra | Queue | none | present | **Suspicious** |
| Network | Egress to database, storage, secrets, SMTP | allowed | allowed | No difference |
| Network | Egress to queue | absent | allowed | Follows from the missing queue |
| IAM | Put to own export bucket | allowed | allowed | No difference |
| IAM | Queue send, receive, delete | absent | allowed | Follows from the missing queue |
| IAM | Secret read | `staging/*` **plus `prod/smtp`** | `prod/*` | **Suspicious: isolation** |

## 4. Findings and how to test them

| # | Hypothesis | Evidence | Confirmed if | Weakened if |
|---|---|---|---|---|
| H1 | Synchronous export exceeds the 30 s timeout | 504 at 30.0 s; app finishes at 46.3 s; flag is false | Every 504 matches a request that runs longer than 30 s | Some 504s have no long-running request behind them |
| H2 | Low CPU slows rendering | 500m against 2000m | Pod is CPU-throttled during render; the same input renders much faster with 2000m | No throttling; render time barely changes with CPU |
| H3 | Renderer 4.2.0 is slower than 4.1.3 | Version differs | With equal CPU and input, 4.2.0 is clearly slower | Both versions take about the same time |
| H4 | Smaller database or pool slows exports | Class and pool differ | Pool wait or query time grows under concurrent load | Already weak for one request: wait 0 ms, query 3.9 s. Not tested under load |

H2 and H3 can both be true. To pass synchronously, staging rendering must fall below about 25.5 s (30 s minus 4.5 s of query and upload).

## 5. Next checks, in priority order

1. **SMTP isolation.** Find out from the change history why staging references `prod/smtp`, and whether staging has been sending mail with it. Metadata only:
   `aws secretsmanager describe-secret --secret-id <secret>` and `aws secretsmanager get-resource-policy --secret-id <secret>`. Never `get-secret-value`. A cross-account read also needs the secret's resource policy and key to permit it, so the role rule alone does not prove access works.
2. **Running state matches files.** Image, limits and secret reference names, for each context:
   ```bash
   kubectl --context <ctx> -n <ns> get deploy <name> -o jsonpath='{range .spec.template.spec.containers[*]}{.image}{"\n"}{.resources}{"\n"}{range .env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\t"}{.valueFrom.secretKeyRef.key}{"\n"}{end}{end}'
   ```
   This prints no literal `env` values. It also does not show `envFrom` entries or mounted secrets.
3. **H1.** Match load balancer 504s to application completion logs by request ID or time. Read the timeout with `aws elbv2 describe-load-balancer-attributes --load-balancer-arn <arn>`.
4. **H2.** Look at existing CPU throttling metrics for the staging API pod during past exports.
5. **H3.** Outside both environments, render one synthetic input with 4.1.3 and 4.2.0 under the same CPU limit. Then repeat at 500m and 2000m to size H2.
6. **Intent.** Ask the owner whether async export was ever meant to exist in staging, and whether 4.2.0 is being trialled there.

**Outside this read-only investigation:** triggering a new export, changing CPU, versions or flags, and creating the queue all change staging. Decide on those separately, after checks 3 to 5.

**Before sharing real output:** avoid `kubectl get secret -o yaml`, `printenv`, `terraform show` and `terraform state pull`, which can print secret values. Replace account IDs, hostnames, ARNs and bucket names with the same alias everywhere. The raw files in `sample-inputs/` are deliberately unredacted to show this step; share only this report.

## 6. What I need for the real comparison

- The symptom, when it started, and one failing and one working request with timings
- Rendered manifests, Terraform definitions, flag settings and lockfiles for both environments, with secret values removed
- Any list of differences you already know are deliberate
