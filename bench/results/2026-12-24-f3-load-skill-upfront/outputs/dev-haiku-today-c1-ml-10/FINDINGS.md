# Findings: production degradation investigation

## Status

**No root cause identified.** Nothing about your model has been established yet.

What was missing:
- No training data, serving logs, labels, model artifacts, or code were
  attached. The folder was empty.
- This session has no code-execution tool, so **no script was run**. The
  checker and the sample generator were written and reviewed by reading only.
  They may contain small bugs. If one fails, the traceback is the first thing to send back.

## What is in this folder

| File | Purpose | Status |
|---|---|---|
| `INVESTIGATION_PLAN.md` | Prioritized plan: definitions, inputs needed, ranked hypotheses with confirm/reject tests, parity replay, label-delay and selection handling, fixes, monitoring | Complete. Written from the general problem, not from your data. |
| `drift_check.py` | Feature drift (PSI, dtype, nulls, non-numeric, median ratio, unseen categories), timestamp checks, score stats, matured-label performance by period, week, and segment | Written, **not executed** |
| `make_sample_data.py` | Synthetic reference and serving data with one planted fault (income logged in cents after deploy), for testing the checker | Written, **not executed** |

The sample data was not generated, so no sample CSV files exist yet. Running
`make_sample_data.py` produces them.

## What I can establish now

Nothing about your system. From the problem statement alone:
- "Performs badly" is undefined. The plan's section 0 explains why the metric
  choice changes the likely cause. Pick the metric first.
- The fastest discriminating check is **feature and score replay** (plan
  section 4). It separates implementation bugs from drift and needs no labels.
- Labels mature with delay and may be a selected subset, so recent weeks will
  look worse or better than they are.

## What I need to continue

1. Definition of "performs badly": metric, threshold, population, baseline, and decline start date.
2. A serving log sample (1,000 to 5,000 rows) with the features as the model
   received them, the score, the decision, timestamp, and model version.
3. A reference sample: training or validation rows, with offline scores and labels.
4. Matured labels joined to the serving log by request ID, with label timestamps.
5. Feature-computation code for training and serving, and the model type
   (linear, tree, or other). The model family changes what a unit error does to the metrics.
6. Deploy log: version, threshold, and any config changes with dates.

## How to run the checker once you have data

```
python -I drift_check.py --reference reference.csv --serve serving_log.csv \
  --features <feature names> --cat-features <categorical names> \
  --time-col <timestamp column> --score-col <score column> \
  --label-col <label column, blank if not matured> --ref-label-col <reference label column> \
  --threshold <threshold> --deploy-date <YYYY-MM-DD> --segment-cols <segment columns> \
  --out drift_report.md
```

Run it from a folder separate from your data, as the environment rules require
for untrusted files. Send back the report and any traceback.

## Remaining uncertainties

- Whether the checker runs cleanly on your data (untested).
- Whether the most likely cause is an implementation difference, population
  drift, outcome drift, or label problems. The plan ranks these, but the
  ranking is a prior, not evidence about your system.
- Size of effects. PSI thresholds (0.1, 0.25) are conventions, not
  guarantees, and depend on sample sizes.

## Monitoring recommendation (summary)

Detailed in plan section 11. The most valuable single addition is a **daily
parity canary**: replay a fixed sample of logged requests through the
training pipeline and the training-time model, and alert on any mismatch.
It would have caught an implementation drift in days, not weeks.
