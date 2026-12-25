# Staging vs production: sanitized configuration comparison

> **Provenance:** hand-derived from `samples/prod.json` and `samples/staging.json` using the rules in `tools/compare_envs.py`. The script itself was **not executed** (Bash is disabled in this session). Re-run it to regenerate this file; its placeholders are numbered (`<project-01>`), while these are descriptive.
>
> Samples are fabricated. Secret values never appear in the inputs; only reference names, versions and metadata do.

Inputs: `prod.json` (production), `staging.json` (staging), allowlist `intentional_differences.json`.

## Summary (63 flattened keys)

| Status | Count |
|---|---|
| unexplained | 28 |
| drift-from-allowlist | 0 |
| missing-in-staging | 0 |
| missing-in-production | 0 |
| env-scoped-id | 4 |
| intentional | 9 |
| same | 19 |
| ignored (labels and timestamps) | 3 |

Priority is mechanical (by key prefix). The investigation re-ranks by hypothesis.

## Differences

| Priority | Key | Status | Production | Staging |
|---|---|---|---|---|
| P1 | `app.EXPORT_TIMEOUT_SECONDS` | unexplained | 120 | 30 |
| P1 | `deployment.image_digest` | unexplained | `sha256:7c2d0f5a9e1b…` | `sha256:a1f09e3d8c7b…` |
| P1 | `networking.egress.mode` | unexplained | static-nat | dynamic-nat |
| P1 | `networking.egress.nat_ip` | unexplained | `<ip-prod>` | `<ip-stg>` |
| P1 | `networking.partner_allowlist_includes_egress` | unexplained | True | False |
| P1 | `permissions.storage_roles` | unexplained | `["roles/storage.objectCreator"]` | `["roles/storage.objectViewer"]` |
| P1 | `secrets.DB_PASSWORD.present` | unexplained | False | True |
| P1 | `secrets.DB_PASSWORD.ref` | unexplained | null | `sm://<project-stg>/db-password` |
| P1 | `secrets.DB_PASSWORD.resolved_version` | unexplained | null | 1 |
| P1 | `secrets.DB_PASSWORD.rotated_at` | unexplained | null | 2026-02-10 |
| P1 | `secrets.DB_PASSWORD.version` | unexplained | null | latest |
| P1 | `secrets.EXPORT_SIGNING_KEY.resolved_version` | unexplained | 5 | 3 |
| P1 | `secrets.EXPORT_SIGNING_KEY.rotated_at` | unexplained | 2026-11-30 | 2026-06-02 |
| P1 | `secrets.EXPORT_SIGNING_KEY.version` | unexplained | latest | 3 |
| P1 | `secrets.PARTNER_API_TOKEN.rotated_at` | unexplained | 2026-12-01 | 2026-10-14 |
| P1 | `secrets.SENTRY_DSN.present` | unexplained | True | False |
| P1 | `secrets.SENTRY_DSN.ref` | unexplained | `sm://<project-prod>/sentry-dsn` | null |
| P1 | `secrets.SENTRY_DSN.resolved_version` | unexplained | 2 | null |
| P1 | `secrets.SENTRY_DSN.version` | unexplained | latest | null |
| P1 | `app.EXPORT_STORAGE_BUCKET_REF` | env-scoped-id | `gs://<project-prod>-exports` | `gs://<project-stg>-exports` |
| P1 | `permissions.service_account` | env-scoped-id | `svc-export-prod@<project-prod>.iam.example` | `svc-export-stg@<project-stg>.iam.example` |
| P1 | `secrets.EXPORT_SIGNING_KEY.ref` | env-scoped-id | `sm://<project-prod>/export-signing-key` | `sm://<project-stg>/export-signing-key` |
| P1 | `secrets.PARTNER_API_TOKEN.ref` | env-scoped-id | `sm://<project-prod>/partner-token` | `sm://<project-stg>/partner-token` |
| P1 | `networking.vpc_connector` | intentional | `<connector-prod>` | `<connector-stg>` |
| P1 | `secrets.PARTNER_API_TOKEN.resolved_version` | intentional | 9 | 4 |
| P2 | `dependencies.lockfile_sha256` | unexplained | `sha256:3b9e41c07a52…` | `sha256:d41a77e0c9b3…` |
| P2 | `dependencies.packages.@vendor/storage-sdk` | unexplained | 4.2.1 | 4.3.0 |
| P2 | `deployment.config_map_version` | unexplained | 27 | 19 |
| P2 | `deployment.source_ref` | unexplained | tag v3.14.2 | branch main @ 4e1b9c2 |
| P2 | `deployment.strategy` | unexplained | canary | all-at-once |
| P2 | `feature_flags.exports.pdf_watermark.enabled` | unexplained | False | True |
| P2 | `feature_flags.exports.pdf_watermark.rollout_pct` | unexplained | 0 | 100 |
| P2 | `infrastructure.cpu_per_instance` | unexplained | 2 | 1 |
| P2 | `infrastructure.memory_mb` | unexplained | 2048 | 512 |
| P2 | `feature_flags.ui.new_dashboard.rollout_pct` | intentional | 50 | 100 |
| P2 | `infrastructure.database.tier` | intentional | large | small |
| P2 | `infrastructure.instances_max` | intentional | 12 | 2 |
| P2 | `infrastructure.instances_min` | intentional | 4 | 1 |
| P3 | `app.CORS_ORIGINS` | intentional | `["https://app.example.com"]` | `["https://staging.app.example.com"]` |
| P3 | `app.LOG_LEVEL` | intentional | info | debug |
| P3 | `app.PUBLIC_BASE_URL` | intentional | https://app.example.com | https://staging.app.example.com |

## Schema and withheld-value notes

- None. Every secret field is within the metadata schema, and no value looked like a credential.

## Matching but not shown

Same (19): runtime, NODE_ENV, EXPORT_MAX_ROWS, express, pdfkit, sharp, platform, region, database engine, private_ip_only, ingress, db_role, v2_pipeline enabled/rollout, new_dashboard enabled, EXPORT_SIGNING_KEY.present, PARTNER_API_TOKEN.present/version, SENTRY_DSN.rotated_at.
Ignored (3): environment label, captured_at, deployed_at.
