# Staging vs production: sanitized comparison

> **Worked example on synthetic data.** The symptom and both configurations were invented (`sample-inputs/`). Nothing here describes your real system. No live environment was contacted, and no command below has been run.

## 1. Symptom and configuration sources (assumed)

**Symptom:** in staging, PDF report export intermittently returns HTTP 504 after about 30 s, mostly for large reports. Production does not.

**Configuration model:** Kubernetes deployments, one config file per environment, secrets referenced from a secret store, IAM roles per service account, a feature-flag service.

**Please confirm for the real case:**
1. What exactly differs (error, status code, timing, frequency, affected users)? When did it start, and what was deployed or changed then?
2. Does it reproduce with the same input data in both environments?
3. Where is configuration defined (Helm, Kustomize, Terraform, `.env`, console edits, flag service), and which source wins when they conflict?
4. Do the files match what is actually running?

## 2. Redaction key

The same underlying value gets the same label in both columns: `ACCT-1` (cloud account), `ROLE-S` / `ROLE-P` (service roles), `DB-S` / `DB-P`, `QUEUE-S` / `QUEUE-P`, `BUCKET-S` / `BUCKET-P`. Secret store paths are shown as `<env>/<name>`; no secret values were present or read. The files in `sample-inputs/` are **not** redacted.

## 3. Comparison

"Intentional" is my judgment from the pattern, not confirmed by an owner.

| Area | Setting | Staging | Production | Assessment |
|---|---|---|---|---|
| Cloud | Account / region | `ACCT-1`, eu-north-1 | `ACCT-1`, eu-north-1 | Same. Shared account makes IAM scoping important |
| Release | Image tag (digest differs too) | 2.41.0-rc2 | 2.40.3 | Likely intentional (release candidate) |
| Dependencies | python, django, psycopg, celery | 3.12.4, 5.0.6, 3.1.19, 5.4.0 | same | Match |
| Dependencies | weasyprint | 63.0 | 62.3 | **Verify**: may arrive with the release candidate |
| Capacity | Web replicas, CPU, memory | 1, 500m, 1Gi | 4, 2, 4Gi | Likely intentional, affects timing |
| Capacity | Database class (engine postgres 16.3 both) | db.t4g.small | db.r6g.large | Likely intentional, affects timing |
| Capacity | `DB_POOL_SIZE` per replica | 5 | 20 | **Unclear** |
| Deployment | Worker replicas | 0 | 2 | **Suspicious** |
| Flags | `async_export` | off | on | **Suspicious** |
| Flags | `new_invoice_layout` | on | off | Likely intentional (testing ahead) |
| Networking | Ingress read timeout | 30 s | 120 s | **Suspicious** |
| Networking | Egress ports | 443, 5432 | 443, 5432, 6379 | **Suspicious** |
| App | Log level, hostnames, DB, queue, bucket | debug, `*-S` | info, `*-P` | Intentional |
| Permissions | Role | `ROLE-S` | `ROLE-P` | Intentional |
| Permissions | Read secrets | `*/app/*` | `prod/app/*` | **Security drift** |
| Permissions | Export bucket | get | get, put | **Suspicious** |
| Secrets | `DB_PASSWORD` | `staging/db` | `prod/db` | Expected |
| Secrets | `PAYMENTS_API_KEY` | `prod/payments` | `prod/payments` | **Security drift** |
| Secrets | `SMTP_PASSWORD` | absent | `prod/smtp` | **Unclear**: may be deliberate to suppress mail |

## 4. Findings and testable explanations

### Urgent, separate from the 504: staging references a production credential
Staging's `PAYMENTS_API_KEY` points to `prod/payments`, and its role's wildcard permits reading it. If the reference resolves, staging could act against the live payment provider. This is not evidence that it has.
- **Check:** confirm the reference in the live object, then search the provider's or secret store's audit log for use by `ROLE-S`. Do not read the value.
- **Follow-up for the owner (a change, so not done here):** point staging at a sandbox key, restrict the role to `staging/app/*`, and consider rotating the production key.

### F1. Synchronous export meets a short timeout (leading hypothesis)
With `async_export` off, the export presumably runs inside the web request, and the ingress cuts it off at 30 s.
- **Predicts:** ingress logs show 504 with upstream time close to 30 s; successful exports all finish under 30 s; the application may keep working after the client gets the 504.
- **Would refute it:** failures well before 30 s, or an application exception preceding the 504.

### F2. Staging is slower at producing the report (contributing)
Lower CPU, a smaller database, a smaller pool, or weasyprint 63.0 could push exports past 30 s.
- **CPU:** throttling metrics are high during exports.
- **Database or pool:** slow queries, or waits to acquire a connection, account for most of the request time.
- **weasyprint:** the same input renders materially slower on 63.0 than 62.3 under the same resources.

### F3. Turning the flag on would probably not be enough
The async path in staging has apparent gaps. They do not explain today's 504 while the flag is off.

| Gap | Expected failure with the flag on |
|---|---|
| 0 workers | Jobs stay queued |
| No egress on 6379 | Enqueue times out (if network policy is enforced and no other policy allows it) |
| No `s3:PutObject` | Upload gets AccessDenied (unless a bucket policy grants it) |
| No `SMTP_PASSWORD` | Notification fails, if the export sends mail |

## 5. Next checks, in priority order (all read-only)

Replace `<ns>`, `<app>` and similar. Sanitize output before sharing it: manifests and logs can contain inline credentials and personal data.

| # | Check | How | What it decides |
|---|---|---|---|
| 1 | Live payments secret reference | `kubectl -n <ns> get externalsecret <name> -o yaml` (references only, if you use External Secrets) | Whether the security finding is live |
| 2 | 504 timing | Read existing ingress logs for the export route | F1 |
| 3 | Live timeout and replicas | `kubectl -n <ns> get ingress <app> -o jsonpath='{.metadata.annotations}'` and `kubectl -n <ns> get deploy` | Whether files match runtime |
| 4 | Live flag state and history | Flag service UI or audit log | F1, and when it drifted |
| 5 | Where time goes | Existing traces, CPU throttling and database metrics | F2 |
| 6 | Network and IAM | `kubectl -n <ns> get networkpolicy -o yaml`; `aws iam simulate-principal-policy --policy-source-arn <role> --action-names s3:PutObject --resource-arns <object-arn>` | F3 (the simulation may not include bucket policies) |
| 7 | Installed versions | Compare each image's lockfile or SBOM | F2 |

Avoid `kubectl get secret -o yaml`, `printenv` in a pod, and unfiltered `helm get values`, all of which can print credentials.

**Not strictly read-only, so decide separately:** reproducing an export or benchmarking weasyprint creates load and may write files or send mail. Use synthetic data, never a copy of production credentials.

## 6. Not covered by these inputs
Application server and load balancer timeouts, database parameters such as `statement_timeout`, data volume, DNS and TLS, resource requests and autoscaling, and runtime overrides.
