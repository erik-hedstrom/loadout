# PostgreSQL → BigQuery nightly sync: deliverables

Start with **`docs/design.md`**. It covers the assumptions, the options comparison, the flow, failure handling, monitoring, the validation scenario, and the approval list.

| Path | What it is |
|---|---|
| `docs/design.md` | Design: assumptions, change-detection options, recommendation, flow, checkpoints, failure table, monitoring, validation, approvals |
| `sample/source_schema.sql` | Sample PostgreSQL schema and seed rows (assumed; replace with the real DDL) |
| `sample/proposed_source_changes.sql` | **Proposed source changes. Not applied. Needs approval.** |
| `sql/bigquery_ddl.sql` | Target, staging, checkpoint, run-log, and recon tables |
| `sql/extract_postgres.sql` | Snapshot extract: watermark window, schema check, key set |
| `sql/apply_changes.sql` | BigQuery apply: fence, dedupe, MERGE, key-set DELETE, in-transaction assert, checkpoint commit |
| `sql/reconciliation.sql` | Post-apply checks R1–R5 |
| `sim/sync_sim.py` | Runnable logic simulation with SQLite standing in for both databases (`python -I sim/sync_sim.py`) |

**Verification status**

- `sim/sync_sim.py`: written and reviewed by reading. **Not executed** in this session (shell unavailable). Run it to confirm.
- `sql/*.sql`: **not executed** against PostgreSQL or BigQuery. Test in a scratch environment first.
