# Investigation plan: model works offline, performs badly in production

Status: planning document. No production data has been analysed yet. The plan
is written to be run against your data, in the order shown. Each check is
small and has a stated result that would confirm or reject a hypothesis.

---

## 0. Define "performs badly" first

Pick one primary metric and one threshold before looking at data. The answer
depends on which metric moved:

| What dropped | What it usually points to |
|---|---|
| AUC / ranking | Inputs changed in a way that reorders units: a broken feature, a wrong model artifact, or a real outcome change |
| Precision / recall at threshold, but AUC steady | Score scale or calibration changed (unit bug, threshold, prior shift). Ranking is intact. |
| Flag rate or positive rate changed a lot | Score distribution shift, threshold mismatch, or a population change |
| Business outcome only | Possibly the outcome definition, a feedback loop, or a policy change. Metrics may be fine. |

Write down: the metric, the threshold, the population (all rows, or only served
or acted-on rows), the baseline (offline validation AUC, or the first N weeks
after launch), and the decline start date.

## 1. Inputs you need (gaps shape the plan)

| Item | Needed for | Missing means |
|---|---|---|
| Training data, or validation data with the offline score column | Reference distributions, offline metrics | Cannot compare inputs; use the offline metric from your experiment log |
| Serving log: features as the model received them, score, threshold decision, timestamp, model version, request ID | All checks | Cannot compare inputs; start with pipeline logs |
| Matured outcome labels joined by request ID, with label timestamp | Section 5 | Run sections 2 to 4 only; label-free evidence is weaker |
| Training code and serving code for feature computation and preprocessing | Parity checks | Parity checks cannot run; ask for the code path |
| Model artifact hash, feature-pipeline version, threshold config, deploy log | Version checks | Cannot rule out wrong artifact or threshold |
| Feature definitions with time windows and "as-of" rules | Leakage check | Leakage cannot be ruled in or out |

## 2. Confirm the symptom and timeline (about 30 minutes)

Checks:
1. Plot the primary metric by day, before and after the deploy date. Mark the
   deploy, any config change, and any upstream data change.
2. Check whether the decline starts exactly at deploy, or drifts over weeks.
   A step at deploy points to implementation. A slow slide points to drift or
   a change in population.
3. Check serving volume, error rate, and null/default output rates by hour
   around the deploy.

Interpretation:
- Step at deploy, no other change: focus on H1 to H3 (implementation).
- Gradual decline with a stable pipeline: focus on H4 to H6 (drift and labels).
- Decline present in shadow or replay of the same inputs: model or preprocessing, not input drift.

## 3. Pipeline and version health (about 1 hour)

1. Confirm each serving row carries the expected model hash, feature-pipeline
   version, and threshold. Count rows by version over time. Expected: one
   version per period, with the switch at deploy.
   Reject if: mixed versions, or a canary or old model still serving.
2. Count feature errors, exceptions, fallbacks to defaults, and timeouts.
   Expected: no change at deploy. Reject if: default-value rate rises.
3. Confirm the threshold and class mapping in serving match the training
   config (is 1 "positive" in both? is the threshold 0.5 in one and 0.3 in the other?).
4. Confirm the score is the same kind of value: a probability versus a logit,
   a raw score versus a calibrated one, a percentile versus a probability.

## 4. Training-serving parity (highest value; do this early)

This is the most direct test for "works offline, fails in production". Use it
to test H1, H2, and H7 together.

**Feature replay.** Take 1,000 to 5,000 logged serving requests. Recompute
their features with the training pipeline, starting from the same raw inputs,
using the training code. Compare with the features the model actually received.

- Any feature with mismatches above tolerance (e.g., > 1e-6 relative, or any
  category mismatch): an implementation difference. Find which feature and
  which branch (unit, timezone, encoding, default fill, join window).
- All features match: go to the score replay.

**Score replay.** Run the training-time model artifact on the logged feature
vectors. Compare with the logged scores.
- Exact match, but the production curve is different: the artifact or inputs
  differ, not the model math.
- Mismatch: the serving path changed the model, the threshold, a calibration
  layer, or the class mapping (H2).

**Leakage check (H7).** For each training feature, write down the time it
becomes available. Any feature computed from events after the prediction time
(a later status, a refund, an aggregate with a window ending after the request)
would inflate offline metrics, and the production score will fall apart.
Confirm this by recomputing offline features with a strict "as of prediction
time" cutoff and comparing offline AUC.

## 5. Input distributions (descriptive; confirm before blaming)

Run `drift_check.py` (section 1 of its report). For each feature, check:

- dtype and null rate changed?
- median ratio near 1, or near 100 or 0.01? (unit change)
- non-numeric share above 0? (currency strings, "NaN" text)
- unseen category share above 0? Which values?
- PSI above 0.25?
- hour-of-day PSI high? (timezone change in timestamps)

Important: a distribution change alone does not establish the cause. A PSI
above 0.25 on a feature the model barely uses is not the cause. Use the
replay in section 4 and the segment analysis in section 6 to decide.

## 6. Outcome performance over time, segments, and calibration (needs labels)

Use only matured labels. Compare by prediction time, not label time.

1. **Label coverage.** Share of rows with a label, by prediction week. Expected:
   coverage falls near the end of the window because of label delay. Reject
   if coverage is low in the *pre*-deploy period too (join problem).
2. **Offline versus production.** Compare offline validation AUC, precision and
   recall at the threshold, and base rate with the matured production values.
3. **Weekly metrics.** AUC, precision, recall, base rate, mean prediction,
   and flag rate by week.
4. **Calibration in the large.** Compare mean prediction with observed base
   rate by week.
5. **Segments.** Break metrics down by channel, region, device, and any
   feature with a PSI or unseen-value problem. Also compare pre and post
   deploy within each segment. Ignore segments with too few labels.

Decision table:

| Observed | Most likely |
|---|---|
| AUC steady, mean prediction far from base rate | Score scale or calibration (unit bug, threshold, missing calibration layer) |
| AUC down, base rate steady, feature replay mismatch | Implementation difference in the feature path (H1) |
| AUC down, no replay mismatch, drop concentrated in one segment | Covariate shift in that segment, or a concept change there (H3 or H4) |
| AUC down everywhere, no replay mismatch, base rate changed | Outcome drift or label definition change (H4 or H5) |
| Offline AUC was high, leakage found | Training-serving skew from leakage (H7) |
| Performance good on shadow/replay, bad live | Serving-only difference: version, threshold, or a feature that is only populated live (H2 or H1) |

## 7. Population and selection (needs labels and decision logs)

- Offline evaluation used population P. Production scores population Q. If
  the offline filters (e.g., "completed sessions only", "customers with a
  credit history") do not hold in production, the offline number was on a
  different population (H6).
- If the model gates decisions, labels exist only for units that were acted
  on. Production labels then describe a selected subset. Use logged decisions
  and propensities, or a randomized holdout, to estimate performance on the
  full population. Without them, treat production metrics as a lower-bound
  estimate of the selected group only.

## 8. Hypotheses, ranked

Ranked by prior probability for "works offline, degrades after deploy", times
how cheaply they can be checked.

| ID | Hypothesis | Strongest test | Fast check | Confirms if | Rejects if |
|---|---|---|---|---|---|
| H1 | Serving feature path differs from training (unit, timezone, encoding, default fill, join window) | Feature replay (4) | Median ratio, non-numeric share, dtype per feature (5) | Replay features differ; a single feature shows a clean ratio (e.g., 100x) | Replay matches on all features |
| H2 | Wrong model artifact, threshold, class mapping, or calibration layer in serving | Score replay (4) | Version and threshold counts (3) | Replayed scores differ from logged scores; mixed versions | Replayed scores match logged scores |
| H7 | Offline features leaked future information | Strict as-of recompute (4) | Feature availability list | Offline AUC falls sharply with as-of cutoff | Offline AUC unchanged |
| H3 | Input population changed (new users, channel, season) | Segment and reweighting analysis (6) | PSI and unseen categories (5) | Drop concentrated in the shifted segment; performance stable in unshifted segments | Drop is uniform; shifted segments are no worse |
| H4 | Outcome relationship changed | Calibration and segment metrics (6) | Base rate and mean prediction by week | Feature distributions stable, but AUC and calibration fall; refitting on recent data helps | Inputs and calibration stable |
| H5 | Label definition, label window, or label join changed | Label coverage and base rate by week (6) | Base rate and label count over time | Step change in base rate at a date, or join coverage dropping | Base rate and coverage stable |
| H6 | Offline and production populations differ | Compare filters (7) | Count of units by population definition | Production population includes groups absent offline | Populations match |

Note on H1 and H2: the sizes of these effects depend on the model. For a
linear model, a constant unit error (e.g., log(income x 100) = log(income) +
4.6) shifts every score but leaves the ranking unchanged. So AUC can hold
while calibration and threshold metrics collapse. For a tree model, learned
split points sit at the old scale, so almost every row falls on one side and
the ranking can collapse too. Check which model family you have before
reading a metric.

## 9. Running the checks

```
python make_sample_data.py                      # sample data only; replace with your files
python drift_check.py --reference reference.csv --serve serving_log.csv \
  --features age income tenure channel --cat-features channel \
  --time-col ts --score-col score --label-col label --ref-label-col label \
  --threshold 0.5 --deploy-date 2026-10-15 --segment-cols channel \
  --out drift_report.md
```

The report contains feature drift, timestamp checks, score stats, and
period/week/segment metrics. It does not run the parity checks in section 4.
Those need your code and raw inputs.

## 10. Targeted fixes (after the cause is confirmed)

- **H1 (unit, encoding, default):** fix the serving transform to match
  training. Add a parity test in CI that runs the training and serving
  transforms on the same fixture rows. Add a rule that rejects inputs outside
  the reference range, or logs them.
- **H2 (artifact, threshold, mapping):** pin the artifact and threshold in
  one config that both training and serving read. Log the hash with every
  prediction.
- **H7 (leakage):** rebuild training features with as-of joins. Retrain and
  re-evaluate offline. Expect the offline number to fall to a realistic level.
- **H3 (population shift):** retrain or reweight on recent data. Add a segment
  guardrail if one group degrades.
- **H4 (outcome change):** refit on recent data with a time-based split.
  Consider a shorter retraining cycle.
- **H5 (label issue):** fix the join or definition. Backfill and recompute
  metrics. Do not compare metrics across a definition change.
- **H6 (population):** evaluate offline on the production population. Use
  logged decisions for selection-aware metrics.

Do not ship any fix until the replay or the segment analysis confirms the cause.

## 11. Monitoring to detect recurrence

Daily (alert on change against the launch baseline):
- Per feature: null rate, non-numeric share, default-value rate, and median
  ratio to reference (alert at ratio below 0.5 or above 2, or any dtype change).
- Per categorical feature: unseen-category share (alert above a small
  threshold, e.g., 0.5%), with the unseen values logged.
- Score: quantiles, share above 0.99 and below 0.01, flag rate. Alert on
  saturation or sudden flag-rate change.
- Serving: model hash, feature-pipeline version, and threshold on every row.
  Alert on mixed versions or unexpected values.

Weekly (after label maturity):
- PSI per feature and for the score (watch at 0.1, alert at 0.25).
- AUC, precision, recall at threshold, base rate, mean prediction, with
  sample sizes and confidence intervals. Alert on a drop beyond the interval.
- Calibration: mean prediction minus observed base rate, by segment.
- Label coverage by week.

Continuous:
- A scheduled parity canary: replay a fixed sample of logged requests through
  the training pipeline and the training-time model every day. Alert on any
  mismatch. This catches H1 and H2 within a day instead of weeks.
- Schema contract tests on the serving log (names, dtypes, ranges, allowed categories).

## 12. What I cannot establish without your data

- Which hypothesis is true for your model. This plan has no evidence about
  your data, your features, or your serving path.
- The size of any effect: PSI and AUC values depend on your sample sizes
  and your model.
- Whether the decline is real or an artifact of label delay or logging: that
  needs a matured-label window and the logs themselves.
