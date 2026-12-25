# SAMPLE intake (fake values for the test run; not real systems)

| # | Question | Sample answer |
|---|---|---|
| 1 | Platform | Kubernetes (EKS), Helm chart `shop-api` |
| 2 | Environment | prod, cluster `prod-eu-1`, namespace `shop` |
| 3 | Symptoms | HTTP 500 rate at 18% on `/checkout` since 2026-12-24 09:10 UTC; checkout failures for all users |
| 4 | Current release | `shop-api:2026.12.24.2` (digest `sha256:3f9a...` [sample]) |
| 5 | Last known working | `shop-api:2026.12.17.1` (verified healthy for 7 days) |
| 6 | Changes in deploy | Migration `0047_add_currency_column` (NOT NULL, no default); env var `PAYMENT_API_URL` renamed to `PAYMENTS_BASE_URL`; payments SDK bumped to v5 |
| 7 | Migrations run | `0047` applied at 09:02 UTC; recorded in `schema_migrations` |
| 8 | Backup | Automated snapshot 2026-12-24 03:00 UTC; PITR available |
| 9 | Approver / on-call | [sample] Release manager on call |
| 10 | Access | Deploy and read-only DB access; no DB write rights without approval |

## Sample safety assessment (applied to the answers above)

- Migration `0047` adds a NOT NULL column with no default. The old release inserts orders without this column, so **inserts fail on rollback. This blocks an app-only rollback** (Section 2: "New NOT NULL / constraint").
- Env var rename: the old release reads `PAYMENT_API_URL`. Config must roll back with the app.
- SDK v5 change: old release is on the v4 SDK. Check whether the payments provider still accepts the v4 contract.

**Implication:** the simple rollback to `2026.12.17.1` is unsafe as-is. Options are (a) make the column nullable with a default in a forward migration, then roll back the app, or (b) roll back config plus the app after confirming the old release tolerates the column, with the migration left in place. Either needs approval; neither should run down-migration `0047` without a backup and sign-off.
