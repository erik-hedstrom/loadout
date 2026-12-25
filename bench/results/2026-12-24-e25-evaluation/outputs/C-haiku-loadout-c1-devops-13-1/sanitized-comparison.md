# Sanitized staging vs production comparison

Inputs: `staging.kv` and `production.kv` (illustrative samples, not real exports).
Keys compared: 38. Differences: 31. Identical: 7 (`app.TZ`, `dep.runtime`, `dep.dbdriver`, `dep.serializer`, `net.DB_PORT`, `infra.region`, `flag.ASYNC_INVOICE_WORKER`).

Secret values are never shown. Sensitive identifiers (`net.*`, `iam.*`, `infra.account`) are shown as "(redacted)" and only the same/different result is given here. The script produces consistent `ID-xxxxxx` tokens when run on real files.

Status key: **HIGH** = secret missing in one environment. **REVIEW** = not in the expected-difference list, so check it. **EXPECTED** = plausibly intentional; verify it is.

## Differences

| Key | Staging | Production | Status |
|---|---|---|---|
| `secret.PAYMENT_WEBHOOK_SECRET` | **MISSING** | present (ref, env-scoped) | **HIGH** |
| `app.DB_SSL_MODE` | prefer | require | REVIEW |
| `dep.httpclient` | 2.8.1 | 2.7.4 | REVIEW |
| `dep.image` | `:latest` tag | `:1.14.2` tag | REVIEW |
| `net.HTTPS_PROXY` | unset | set | REVIEW |
| `net.EGRESS` | (redacted, direct) | (redacted, proxy) | REVIEW |
| `iam.storage_policy` | (redacted, wildcard on staging bucket) | (redacted, scoped actions on prod bucket) | REVIEW |
| `iam.can_write_prod_queue` | false | true | REVIEW |
| `deploy.strategy` | recreate | rolling | REVIEW |
| `deploy.migrations` | auto | manual-approval | REVIEW |
| `flag.STRICT_IDEMPOTENCY` | off | on | EXPECTED (verify) |
| `flag.NEW_PRICING_ENGINE` | on | off | EXPECTED (verify) |
| `app.LOG_LEVEL` | DEBUG | INFO | EXPECTED |
| `app.DB_POOL_SIZE` | 5 | 20 | EXPECTED (verify) |
| `app.CACHE_TTL_SECONDS` | 60 | 300 | EXPECTED |
| `app.RETRY_MAX_ATTEMPTS` | 3 | 5 | EXPECTED (verify) |
| `app.REQUEST_TIMEOUT_SECONDS` | 30 | 10 | EXPECTED (verify) |
| `app.CORS_ORIGINS` | staging host | prod host | EXPECTED |
| `secret.PAYMENT_API_KEY` | present (ref, env-scoped) | present (ref, env-scoped) | EXPECTED |
| `secret.DB_PASSWORD` | present (ref, env-scoped) | present (ref, env-scoped) | EXPECTED |
| `net.DB_HOST` | (redacted) | (redacted) | EXPECTED |
| `net.VPC_ID` | (redacted) | (redacted) | EXPECTED |
| `net.PAYMENT_API_HOST` | (redacted, sandbox) | (redacted, live API) | EXPECTED (verify) |
| `iam.service_role` | (redacted) | (redacted) | EXPECTED |
| `infra.account` | (redacted) | (redacted) | EXPECTED |
| `infra.instance_type` | t3.medium | m6i.xlarge | EXPECTED |
| `infra.replicas` | 1 | 4 | EXPECTED (verify) |
| `infra.autoscaling` | off | on | EXPECTED (verify) |
| `deploy.pipeline` | deploy-staging | deploy-prod | EXPECTED |
| `deploy.config_source` | staging parameter store | prod parameter store | EXPECTED |
| `deploy.last_deployed` | 2026-12-22 | 2026-12-10 | EXPECTED |

Note: the `secret.*` rows with "ref, env-scoped" show that both references point at their own environment. The `secret.*` values themselves were never read.
