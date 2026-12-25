# Post-deploy degradation: churn model v2.3

## 0. Read this first

- **The data is synthetic.** The folder was empty, so I built a 27-row production sample, a model metadata file, and training and serving feature code. The bug in `src/serving_features.py` was planted by me. The findings below show how the evidence should look for this kind of failure. They are not findings about your system.
- **Nothing was executed.** Bash is disabled in this session, so I could not run `src/check_investigation.py`. Every number below was computed by hand from `data/prod_predictions_sample.csv`. Section 9 lists the values the script should print, so you can confirm it before relying on it.
- **Sample size is tiny.** There are 12 matured rows per model version and only 4 in the failing cell. The confidence intervals are wide, and the mechanism evidence carries more weight than the metric drop.

## 1. What "performs badly" means (assumption)

I assumed the churn score at threshold 0.5 drives retention outreach, so precision of the flag and calibration matter most. Please confirm or correct this.

| Matured rows, threshold 0.5 | v2.2 (scored Oct 14 – Nov 7, n=12) | v2.3 (scored Nov 10 – Nov 24, n=12) |
|---|---|---|
| Accuracy | 0.83 | 0.67 |
| Precision (flag is right) | 0.80 (4/5) | 0.50 (3/6) |
| Recall | 0.80 (4/5) | 0.75 (3/4) |
| Predicted-positive rate | 0.42 | 0.50 |
| Observed churn rate | 0.42 | 0.33 |
| Mean score | 0.42 | 0.51 |

95% Wilson intervals on precision: v2.2 0.38–0.96; v2.3 0.19–0.81. **These overlap heavily, so this sample alone does not establish a statistically significant decline.** The calibration gap (mean score 0.51 vs observed 0.33) is more telling than the precision change.

## 2. When it began

- The first v2.3 row is 2026-11-10, the same day as the recorded deploy (`deployed_at` in the metadata).
- In the sample, the first null-AOV row (req-013) appears on that same day. Check the app v3 release date. If it came earlier than the deploy, the change point is in the data, not the model.
- The sample is too sparse to find a change point. Use a daily series for the real data.

## 3. Where the damage sits

Matured rows only, split by channel and whether `avg_order_value` (AOV) was null in the raw request:

| Cell | n | Accuracy | Precision | Observed churn | Predicted-positive rate | Mean score |
|---|---|---|---|---|---|---|
| v2.2, app, AOV present | 4 | 1.00 | 1.00 | 0.50 | 0.50 | 0.43 |
| v2.2, other channels, AOV present | 8 | 0.75 | 0.67 | 0.38 | 0.38 | 0.41 |
| **v2.3, app, AOV null** | **4** | **0.25** | **0.25** | **0.25** | **1.00** | **0.79** |
| v2.3, app, AOV present | 2 | 1.00 | 1.00 | 0.50 | 0.50 | 0.45 |
| v2.3, other channels, AOV present | 6 | 0.83 | 1.00 | 0.33 | 0.17 | 0.33 |

Reading the table:

- The failure is concentrated in one cell: v2.3 app requests with null AOV. All 4 are flagged as churners, and only 1 of them actually churned.
- The app channel alone is not the problem. Pre-deploy app traffic and v2.3 app traffic with AOV present both perform well.
- Outside the failing cell, v2.3 calibration matches the observed rates (0.33 vs 0.33 for other channels).

## 4. Feature and input checks

**AOV, raw vs logged (the serving contract):**

- Null raw AOV: 0 of 12 pre-deploy rows, 5 of 15 post-deploy rows (including 1 immature row).
- Every null-raw row was logged as `0.0`. None were logged as the training median (42.0).
- Training had a 3% null rate and a 0% zero rate. Production logged zeros are 5 of 27 rows (19%).

**Missingness tracks channel, and channel mix shifted:**

- App share of traffic: 33% pre-deploy, 53% post-deploy (all rows).
- App-channel AOV null rate: 0% pre-deploy, 63% post-deploy (5 of 8 rows).

**Category coverage:**

- `channel`: no unseen values.
- `plan_type`: one row with `trial_annual` (req-022), not in the training vocabulary. It was encoded as all zeros. This is a real gap, but one row cannot explain the drop.

**Timestamps:** rows are one per request, no duplicates, scored_at is regular and ordered. The sample cannot reveal timezone or event-time versus ingest-time problems. Check those in the real logs.

**Thresholds and predictions:** the logged prediction matches a recomputed `score >= 0.5` for every row. The threshold is the same as in the metadata. No threshold change is visible.

## 5. Hypotheses, ranked

| # | Hypothesis | Status | Why |
|---|---|---|---|
| H1 | **Serving fills null AOV with 0.0, while training filled it with the median (42.0).** Null-AOV requests look like very low spenders, get high churn scores, and are flagged. | **Most likely.** Mechanism supported; not yet proven by counterfactual. | Logged value is 0.0 for every null row. The error is confined to the null cell. The rest of v2.3 is calibrated. The timing matches the deploy. The code differs from the training pipeline. |
| H2 | Input drift from channel mix (more app traffic). | Weakened. | App rows with AOV present are fine in both periods. Channel alone does not reproduce the failure. |
| H3 | The outcome relationship changed for these users (real churn base rate for new app users is lower). | Not excluded. | The 4 flagged null-AOV rows had 1 churner. A true base-rate difference would also look like this. Only the counterfactual rescore (check 2 below) separates H1 from H3. |
| H4 | Label pipeline error: if the app v3 release stopped recording orders, churn labels could be wrong for app users. | Disfavoured by direction. | Mislabelling would inflate observed churn for these users. Observed churn is low (25%), so the labels point the other way. Still verify the label source. |
| H5 | Unseen `plan_type` value (`trial_annual`). | Minor. | One row, encoded as zeros. Track the rate separately. |
| H6 | Deployed config or artifact differs from the registry (wrong threshold, wrong model file). | Not visible in the sample. | Confirm the artifact hash and config diff. |
| H7 | Pipeline exceptions and silent fallbacks. | Not visible in the sample. | Check service logs for fallback defaults and error counts. |

## 6. Prioritised checks

Ordered by cheapness and how strongly each one can falsify a hypothesis.

1. **Raw vs logged AOV for every null request since Nov 10** (H1). Expected if H1 is right: logged value is 0.0 for all of them. If the logged value is 42.0 or the raw value, drop H1 and move to H3 or H4. *Done on the sample: 5 of 5 nulls logged as 0.0.*
2. **Counterfactual rescore** (H1 vs H3). Take the null-AOV requests from the last two weeks. Score each one with the v2.3 artifact twice: once as served (AOV = 0.0) and once with AOV = 42.0 through the artifact's own fitted imputer. If most flags disappear under 42.0, H1 explains the spike. If they stay, the users themselves look like churners and H3 is back.
3. **Parity test on real requests** (H1, H6, H7). Run about 1,000 raw production requests through `training_preprocessing.build_preprocessor()` and through the serving builder. Diffs should appear only where AOV is null.
4. **Shadow score v2.2 and v2.3 on identical requests** (separates model change from feature change). If v2.2 and v2.3 disagree only on null-AOV rows, the feature path is the cause.
5. **Daily series** for null-AOV rate by channel, predicted-positive rate, and mean score (H1, H2). Look for a change point and compare it with the app v3 release date and the deploy date.
6. **Label source review** (H4). Confirm the 30-day churn definition does not depend on AOV or on app order logging.
7. **Matured-label performance, weekly, by channel × AOV-null cell** (all). Stamp each chart with a "matured through" date. The latest 30 days are unlabelled.
8. **Encoder unknown-category counts** (H5). Log `plan_type` values outside the vocabulary.
9. **Config and artifact check** (H6). Diff the deployed config against v2.2 and confirm the model hash matches the registry.

## 7. Evidence-backed findings (sample only)

1. The regression is concentrated in v2.3 requests from the app channel with null AOV. All 4 matured ones are flagged, and only 1 churned (precision 0.25).
2. In those rows, the serving feature was 0.0, not the training median. Training never produced zeros.
3. Outside that cell, v2.3 is calibrated and behaves like v2.2.
4. The model's stated threshold and the logged predictions are consistent. No threshold change is involved.

**Not established:** that the metric drop is statistically significant, that H1 is the cause of the real decline, and that the real null rate or real base rates match these numbers.

## 8. Targeted fixes

**Immediate (hours):**

- Make serving load the fitted preprocessor from the model artifact, instead of re-implementing AOV imputation. Or, as a minimum, change the fill value to the training median (42.0). Validate with the parity test (check 3) before rollout.
- If a validated hotfix can't ship quickly, consider rolling back to v2.2. The sample shows v2.2 healthy on these inputs. **Rollback is a deploy action; I have not done it and you should decide.**

**Short term (1–2 weeks):**

- Fix the app v3 release so it records AOV, or define AOV as explicitly unknown for those users.
- Add a missing-value indicator feature. Retrain v2.4 with a training null rate that matches what production looks like, since v2.3 trained on 3% nulls and production has around 33%.
- Map unseen `plan_type` values to a known bucket and log them.

**Structural:**

- One feature code path shared by training and serving, so the fitted artifact is the only source of imputation values and encodings.
- Contract tests: schema, null policy per feature, and value ranges. Run them in CI against a sample of production requests.

## 9. Expected output of `check_investigation.py` on the sample (hand-computed, not verified by running)

- `rows=27 matured=24 immature(excluded)=3`; recomputed-vs-logged prediction mismatches: 0; duplicates: 0.
- Performance: v2.2 accuracy 0.833, precision 0.8, recall 0.8, pred-pos 0.417, observed 0.417, mean score 0.417; v2.3 accuracy 0.667, precision 0.5, recall 0.75, pred-pos 0.5, observed 0.333, mean score 0.506.
- Precision CIs: v2.2 (0.38, 0.96); v2.3 (0.19, 0.81).
- Cells: `v2.3 | app, AOV null` n=4, accuracy 0.25, observed 0.25, pred-pos 1.0, mean 0.79. `v2.3 | app, AOV present` n=2, accuracy 1.0. `v2.3 | other, AOV present` n=6, accuracy 0.833, observed 0.333, pred-pos 0.167.
- Raw nulls by version: `v2.2: 0, v2.3: 5`. Null-raw rows logged as 0.0: 1.000 (n=5); logged as 42.0: 0.000. Logged zero rate, all rows: 0.185; training zero rate: 0.0.
- Mix: v2.2 app share 0.333, null 0.0; v2.3 app share 0.533, null 0.333. App-channel null rate: `{v2.2: 0.0, v2.3: 0.625}`.
- Unseen categories: channel none; plan_type `{'trial_annual': 1}`.
- Immature (proxy only): n=3, pred-pos 0.333, mean score 0.447.

If the script's output differs from these, trust the script over this section and check the data.

## 10. Remaining uncertainties

- Sample size, as above. Everything here is illustrative until run on real data.
- Whether the real null-AOV population has a lower churn base rate (H3). The counterfactual rescore (check 2) is the test.
- Whether the app v3 release changed other features or the label source. Not in the sample.
- Timezone and event-time versus ingest-time behaviour: not visible.
- Selection bias in matured labels: depends on how churn is defined and whether churned users drop out of logging.
- No labels after Nov 24 are matured yet, so the most recent traffic can only be judged by proxies.

## 11. Monitoring to detect recurrence

Suggested thresholds are starting points. Set them from the last 30 days of healthy traffic.

- **Null rate per feature, per channel, daily.** Alert if a channel's AOV null rate exceeds the training null rate (3%) for more than a day, or if any channel moves by more than a set amount in a week.
- **Logged-value contract.** For every request with a null raw input, the logged feature value must equal the training imputation value. Alert on any mismatch. This check would have caught this bug on day one.
- **Feature ranges and zero rates.** Alert when a feature's zero rate or range departs from the training reference (AOV zero rate: 0% in training).
- **Unseen-category rate per categorical column.** Alert above a small threshold (e.g. 0.5%).
- **Predicted-positive rate and mean score, daily,** against a baseline band from healthy v2.2 traffic. Break the series down by channel × AOV-null cell so a single-cell failure is visible.
- **Matured-label performance, 30-day lag,** by the same cells. Show the "matured through" date. Require a minimum n before alerting.
- **Deploy gate:** the parity test on production samples, plus a shadow comparison. Block the release if predictions shift in any cell beyond the set limit.

## 12. Files delivered

- `report.md`: this report.
- `data/prod_predictions_sample.csv`: synthetic production log, 27 rows.
- `data/model_v2_3_metadata.json`: synthetic model metadata, including training imputation values.
- `src/training_preprocessing.py`: reference training pipeline.
- `src/serving_features.py`: suspect serving feature builder (planted bug).
- `src/check_investigation.py`: checks from section 9. Run with:
  `python src/check_investigation.py data/prod_predictions_sample.csv data/model_v2_3_metadata.json`

**Next step for real use:** give me the real production log, labels, model artifact, and training and serving code, and I'll run checks 1–9 against them.
