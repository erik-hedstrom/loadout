# Post-deployment performance investigation: plan and status

## Status (read first)

- **No data was attached.** The folder was empty, so there are no findings about your model yet.
- **Nothing has been executed.** This session has no shell, so I could not run Python. `drift_check.py` is written but untested. Verify it on a file where you know the answer before trusting it (see step 0).
- **No root cause is established.** Section 6 gives a prior ranking of likely causes. That is a starting order for checks, not a conclusion.

## 1. Define "performs badly" first

Write down these answers before looking at data. Most false alarms come from a loose definition.

| Question | Your answer (fill in) |
|---|---|
| Metric(s) and threshold used in offline evaluation (AUC, logloss, precision@k, recall at alert threshold, calibration) | |
| Offline value and its validation split (time-based or random?) | |
| Production value that you consider "bad", and who reported it | |
| Date the decline was first noticed, and date of deployment | |
| Is the decline a step (on or near deploy date) or a slope (gradual)? | |
| What the prediction drives (alert, ranking, automated action) and the baseline policy you compare against | |
| Label definition, when it is final, and how long after prediction it arrives | |

## 2. Evidence inventory

Check which of these exist. Missing items decide what can be concluded (see section 7).

| Artifact | Needed for | Available? |
|---|---|---|
| Training table as used by the model (features, labels, timestamps) | Feature baseline | |
| Offline validation predictions with the same version | Offline baseline | |
| Production log: request id, timestamp, all model inputs as received, prediction, model version, threshold | Drift, skew, calibration | |
| Ingest/logging timestamp separate from event timestamp | Timing bugs, label maturity | |
| Production labels with the time they were recorded | Performance over time | |
| Model version and feature pipeline version per request, with deployment dates | Attributing the change | |
| Training and serving feature code (or the feature definitions) | Preprocessing skew | |
| Pipeline logs: errors, fallbacks, default values, timeouts | Implementation faults | |
| Upstream change log (schemas, source systems, units, timezone) | Input changes | |
| Segment/cohort fields (region, channel, customer type) | Population shift | |

## 3. Prioritized checks

Ordered by cost and by how often each cause turns out to be the real one. Do them in order and stop when one explanation fits all the evidence. Each check says what would **confirm** and what would **reject** the hypothesis.

### Step 0. Verify the script (5 minutes)
Run `drift_check.py` with the same file as train and prod, or a random 50% split of one file. Expect PSI near 0, no flags, and no unseen categories. If it flags things here, the script or the file format is wrong. Fix that before reading anything else into the output.

### Step 1. Is the drop real? Check labels and maturity (cheapest, rules out a common false alarm)
- Plot label coverage by week (`label_coverage_weekly.csv`). Recent weeks with low coverage mean the metric is computed on a biased subset.
- Recompute the metric only on rows older than the label delay (`--maturity-days`). Compare with the unmatured number.
- Confirm that missing labels are not filled with 0.
- **Confirms a measurement artifact:** the drop shrinks or disappears when only mature, fully labelled rows are used.
- **Rejects it:** the drop persists in mature rows. Go to step 2.

### Step 2. Timeline against deploy events
- Line up the weekly metric and the feature drift output with model version and pipeline deploy dates, and with upstream release dates.
- **Step change on a deploy date** points to skew, schema change, or a wrong model/artifact (steps 3–5).
- **Slow decline** points to drift or changing populations (steps 6–7).
- **Decline starts on an upstream release date that is not your deploy** points to an upstream change.

### Step 3. Schema, types, and missing values
Run `drift_check.py` and read `feature_drift.csv`:
- `unparseable prod values` or a `prod_dtype` of `object` for a numeric feature → string values in the new pipeline (for example, `"NA"`, `"1,234"`, or a unit suffix).
- `missing-rate shift` → a source stopped sending a field, or a join now fails silently.
- `zero-rate shift (default value?)` or many identical values at `-1`, `0`, `999` → fallback defaults are being used.
- Column only in prod, or dtype change → renamed or reordered columns, or a feature name mapped to the wrong column.
- **Confirms:** an exact step on the deploy/upstream date in one or a few features, and a matching change in predictions. Fixing the field should restore the score distribution.
- **Rejects:** no feature shows an abrupt shift on that date.

### Step 4. Category coverage
- `categorical_unseen.csv` lists categories seen in prod but not in training, and how often.
- Check how the pipeline handles unseen categories (encoder default, `None`, index 0, a hash collision). A silent default can move many predictions at once.
- **Confirms:** a rise in unseen-category rate on or after the deploy date, plus predictions for those rows that differ from what the offline encoder would give.
- **Rejects:** unseen rate flat and close to the training rate.

### Step 5. Train-serve skew (replay test, the most direct test)
This is the most likely cause when the model is fine offline and bad after deployment. It is the strongest check, so run it whenever raw inputs are logged.
1. Take 500–2,000 logged production requests with their raw inputs.
2. Recompute the features with the **offline** training pipeline, and compare them with the values the **serving** path used. Check each feature for exact match, within float tolerance.
3. Score the same rows with the offline model and compare with the logged predictions.
4. Watch these specific causes: different imputation values, scaling or clipping constants, category mapping, time-zone handling for timestamps, rounding or unit conversion, feature order, a different model file, a different threshold.
- **Confirms:** mismatched features or predictions on the same input. Localise the first mismatched feature. This is a deterministic bug.
- **Rejects:** features and predictions match exactly on the replayed sample. The problem is in the data or the world, not the code. Go to steps 6–7.

### Step 6. Score distribution and threshold
- Compare the offline and prod score distributions (mean, quantiles, alert rate at the threshold).
- Check that the prod model version, threshold, and calibration match the offline artifact. A threshold tuned on an old score scale, or a score that is a logit instead of a probability, changes alert rates while AUC stays similar.
- **Confirms a threshold/version problem:** alert rate changes sharply while AUC is stable. Fixing the threshold or version restores the alert rate.
- **Rejects it:** score distribution unchanged, or changed only in line with the features.

### Step 7. Population shift vs changed outcome relationship
Separate these two. Input drift alone does not show the relationship changed.
- **Population shift (P(x) changed, P(y|x) same):** the feature mix moves toward regions in which the model is weaker. Test by reweighting: estimate per-segment performance from the mature labelled prod rows, and weight it by the training segment mix. If the reweighted estimate matches prod performance, the change is mix, not model.
- **Concept drift (P(y|x) changed):** within each segment the model is less accurate or miscalibrated, even after segment mix is held constant. Look at `performance_weekly.csv` for calibration gap and AUC, and `performance_segments.csv` per segment (`n` ≥ 200).
- **Confirms population shift:** performance by segment is stable, but the segment mix changed and the reweighted metric matches the observed one.
- **Confirms concept drift:** performance drops within stable segments, and the label rate or calibration gap moves with it.
- **Rejects both:** within-segment performance and mix are both stable. Look at steps 3–6 again, and at label definition changes (step 1).

### Step 8. Pipeline faults (run in parallel with steps 3–6, they are cheap)
- Row counts per request: duplicates (`duplicate ids` in the report) suggest a join fan-out.
- Fallback and default-score rates: a timeout to a constant score silently degrades predictions.
- Feature freshness: a stale feature store gives old values. Compare the feature age (ingest lag) with the event time.
- Model version per request: a canary or A/B split with the wrong version serving some traffic.
- Time-zone and clock errors: negative or large ingest lag (`ingest lag` in the report), and a shift in hour-of-day distributions.

## 4. Decision table

| Observation | Most likely cause | Next check |
|---|---|---|
| Decline only in recent, unlabelled, or immature weeks | Label maturity artifact | Step 1 |
| Step change on deploy date, a few features with flags | Schema, type, or default change | Step 3, then Step 5 |
| Step change, features look normal, predictions shifted | Train-serve skew or wrong artifact | Step 5 (replay) |
| Unseen categories jump on deploy date | Category handling | Step 4 |
| Alert rate changed, AUC stable | Threshold or score version | Step 6 |
| Gradual decline, features drift smoothly | Population shift or real drift | Step 7 |
| Gradual decline, features stable, within-segment calibration worse | Concept drift | Step 7 |
| Offline AUC very high vs production | Leakage in training, or time-split mistake | Check the training feature as-of times against event time |

## 5. Targeted fixes (by cause)

- **Label maturity:** report metrics only on mature labels; use the same label window in offline validation; never write default labels for immature rows.
- **Schema/type/default:** enforce a schema contract at serving time (types, ranges, allowed values); fail loudly instead of defaulting; fix the upstream field or mapping; add a rule that rejects unparseable values.
- **Train-serve skew:** use one feature implementation for training and serving (shared library or feature store definitions); store the fitted preprocessing artifacts with the model version; add a replay test to CI.
- **Category coverage:** define an explicit "unknown" bucket in training; retrain when new categories become frequent; alert on the unseen rate.
- **Threshold/version:** store threshold and calibration with the model artifact; check version on every prediction; recalibrate after a score-scale change.
- **Population shift:** retrain on recent data, or add segment-specific thresholds or models if one segment is consistently weaker; document the population the model is valid for.
- **Concept drift:** retrain on a recent window with time-based validation; add a periodic recalibration step.
- **Pipeline faults:** dedupe keys before joins; alert on fallback rate; make freshness a hard requirement; route only the intended model version.

**Rollback** is the fastest mitigation while the cause is found, if the previous model version is still available and the prediction effect was measured on the same population.

## 6. Prior ranking of causes (before data)

This is only the order to check things in. It is based on how often each cause produces this pattern, not on evidence from your system.

1. **Train-serve skew or a silent change in a feature pipeline** (most common cause of a step drop right after deployment, when offline results were fine).
2. **Upstream schema, type, unit, or timezone change** that the serving path accepts silently.
3. **Label maturity or label definition artifact** (the apparent drop is a measurement problem). Cheapest to rule out, so check first.
4. **Threshold or model/artifact version mismatch.**
5. **Population shift** (new segments, a channel or region mix change).
6. **Genuine concept drift** (usually gradual; rarely a step on the deploy date).

## 7. What can be concluded now vs what is still needed

**Can be established with no data:**
- The deploy-date and slope pattern is the first split: a step on the deploy date implies items 1, 2, 4; a slow decline implies items 5, 6.
- The replay test (step 5) is the decisive check for skew. It needs logged raw inputs, not only logged predictions.

**Still needed to name the cause:**
- The production log with all model inputs, predictions, model version, and timestamps. Without logged inputs, no check can tell apart skew, schema change, and drift.
- Production labels with their arrival times, to separate measurement artifacts from real loss.
- The deploy and upstream change dates, and the training feature code.

## 8. Monitoring to detect recurrence

Run these daily or weekly, with alerts:

| Monitor | Signal | Starting threshold (tune on your data) |
|---|---|---|
| Schema contract | Type, range, allowed values, unparseable count per feature | Any violation pages |
| Missing rate per feature | Change vs training | Absolute change > 2 points |
| Zero/default rate per feature | Spike in sentinel values (`0`, `-1`, `999`) | Change > 5 points |
| Unseen category rate | Categories not in training | > 1 % |
| Feature PSI (weekly, top features) | Input drift | > 0.1 warn, > 0.25 alert |
| Score distribution and alert rate | Output drift | Alert rate change > 20 % relative |
| Score validity | Values outside [0, 1], or nearly constant | Any violation |
| Label coverage and maturity | Labelled share of mature rows | Drop below expected |
| Performance on mature labels (weekly) | AUC, calibration gap, precision and recall at threshold | Drop beyond the confidence interval of the offline value |
| Segment performance | Per-segment metrics, with n ≥ 200 | Any segment beyond its own band |
| Pipeline health | Row count per request, duplicate ids, fallback rate, feature freshness, model version split | Any unexpected change |
| Replay test in CI and on a weekly sample | Feature and prediction match between training and serving code | Any mismatch |

## 9. Information to send next (to continue the investigation)

1. The offline evaluation report: metric, split type, validation dates.
2. A sample of production logs (for example, 2,000 rows, with personal data removed): timestamps, ingest time, all inputs as received, prediction, model version, threshold, and labels with arrival time.
3. The training table or its schema, and a sample of rows.
4. Training and serving feature code, or the feature definitions.
5. Deployment and upstream change dates.
6. Ideally, 500 raw logged requests for the replay test.

## 10. Remaining uncertainties

- Whether the offline metric is itself inflated by leakage or a wrong time split. Check this first if the offline result looks too good.
- Label delay length and whether labels are missing non-randomly (for example, only reviewed cases are labelled). Both bias the production metric.
- Whether the decline is a real loss or a change in the reference population. The labelled population may not match the scored population.
- The thresholds in this plan are starting points, not statistically calibrated.

## How to run the script

```
python -I drift_check.py --train train.csv --prod prod_logs.csv --out report ^
  --score-col score --time-col event_time --label-col label ^
  --train-score-col score --ingest-col ingested_at --segment-col region ^
  --id-col request_id --threshold 0.5 --maturity-days 14 --offline-eval valid.csv
```

Outputs in `report/`: `report.md`, `feature_drift.csv`, `categorical_unseen.csv`, `prediction_weekly.csv`, `label_coverage_weekly.csv`, `performance_weekly.csv`, `performance_offline.csv`, `performance_segments.csv`.

Any of the options can be left out, and the script will skip the matching section. Columns are matched by name, so the prod file needs the same feature names as the train file. Run it with `python -I` so that no local module can shadow an import.

## Files in this folder

- `INVESTIGATION_PLAN.md`: this plan.
- `drift_check.py`: diagnostics script. Untested in this session (no execution available).
