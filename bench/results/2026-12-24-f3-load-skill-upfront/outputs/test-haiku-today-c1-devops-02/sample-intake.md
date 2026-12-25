# Sample intake (test run, placeholder values, not real)

1. Platform: _(example: Kubernetes, Deployment "web-api" in namespace "prod")_
2. Environment: prod, cluster `prod-eu-1`
3. Symptoms: HTTP 500 on `POST /orders` since 2026-12-23 14:05 UTC, about 18% error rate
4. Current release: `web-api:2026.12.23-rc2` (sha `a1b2c3d`)
5. Last known-good release: `web-api:2026.12.20-1` (sha `9f8e7d6`), healthy until 2026-12-23 13:50 UTC
6. Migrations in deploy: `0042_add_order_status_column.sql` (adds nullable column), `0043_backfill_order_status.sql` (updates existing rows)
7. Config changes: new env var `ORDER_STATUS_ENABLED` required at startup; `PAYMENT_API_VERSION` bumped from `v2` to `v3`
8. Data written by new release: `orders.status` values `PENDING_REVIEW` (old enum does not include it)
9. Approver: _(name / incident channel)_
10. Backup: nightly snapshot 2026-12-23 02:00 UTC, restore time not yet measured

Assessment against this sample:
- Schema: additive column is safe to leave in place. Backfill (0043) is a data change, so **not** code-only safe.
- Data: `PENDING_REVIEW` values will break the old enum. **Unsafe**, needs a reverse plan or flag-off first.
- Config: old release does not need `ORDER_STATUS_ENABLED`, so safe.
- External: `PAYMENT_API_VERSION` v3 may be rejected by the old client. **Check before rollback.**
- Likely first mitigation: flag off for `ORDER_STATUS_ENABLED` (Gate D), which needs no redeploy. Confirm with approver.
