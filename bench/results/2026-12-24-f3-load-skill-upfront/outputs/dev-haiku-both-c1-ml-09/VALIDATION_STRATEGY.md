# Validation strategy: weekly sales forecasts for 40 stores

Status: design only. No real data was attached, so every input below is a **provisional assumption**. Section 1 lists what must be confirmed, and which decisions change if it differs.

Files in this folder:
- `VALIDATION_STRATEGY.md`: this document.
- `split_schedule.csv`: the concrete split schedule (dev folds, supplementary holiday fold, holdout).
- `validation_harness.py`: sample data generator, split builder, baselines and metrics. **Not executed**: Bash was disabled in this session. Run `python validation_harness.py out` once and check the printed summary.

---

## 1. Provisional assumptions (confirm these first)

| # | Item | Assumed | Decisions that depend on it |
|---|------|---------|-----------------------------|
| A1 | Week convention | Monday start, Sunday end. One row per store-week. | Fold dates, lag-52 alignment, holiday flags |
| A2 | Data span | 2023-01-02 to 2026-12-14 (207 weeks). Last complete week is 12-14 to 12-20. | Number of folds, holdout length |
| A3 | Issue time | Forecasts issued on Tuesday after a week closes, using data through the last complete week. Reissued weekly. | Origin lag, whether the latest week is usable |
| A4 | Horizon | Weeks +1 to +4 ahead (h = 1..4). | Fold step, holdout blocks, which lag features are allowed |
| A5 | Prediction schedule | Weekly, every week. Validation uses origins every 4 weeks so each target week is scored once. | Dev fold count (22), holdout origins (4) |
| A6 | History per store | Most of the 40 stores have ≥ 3 years. Some opened in 2025 or 2026. | Eligibility tiers (Section 3), cold-start scope |
| A7 | Known at issue | Past sales through the origin. Planned calendar: holidays, promo calendar ≥ 4 weeks ahead, planned closures and reopenings, announced price changes. | Which features may use future values (Section 8) |
| A8 | Not known at issue | Realised promo uplift, weather, footfall, unplanned closures, staffing, inventory, competitor actions. | Exclude these from features unless a forecast of them is also validated |
| A9 | Closures | Explicit `is_open = 0` flag. Closed weeks are not zero sales. | Training masks and scoring exclusions |
| A10 | Missing weeks | Absent rows are data-pipeline gaps, not zero sales. | Must not be imputed as zero; masked in training and scoring |
| A11 | Target | Weekly sales, non-negative. Per-store, not per-SKU. No hierarchy reconciliation. | Metric scaling, clipping at 0 |

**If A4 is longer** (for example, 13-week plans), the fold layout changes and the holdout needs at least two full horizons to be meaningful. **If A3 is different** (for example, forecasts issued before the week closes), the latest observed week must be removed from the training data for that origin. **If promo calendars have lead time < 4 weeks**, the promo feature is unavailable for the later horizons and must be dropped or flagged "unknown" for them.

---

## 2. Time structure and split schedule

Three disjoint blocks, in time order:

```
|---------------- training history (expanding) ----------------|--- dev targets ---|--- holdout ---|
2023-01-02                                                  2026-09-14        2026-09-21 .. 2026-12-14
                                                             (dev ends 09-20)
```

### 2.1 Dev backtest (model selection only)

- **Expanding window**, training always starts at 2023-01-02. Minimum training is 106 weeks, roughly two years plus a week, so each dev fold has at least one full seasonal cycle of history.
- **22 folds** (F01–F22). Origins are every 4 weeks, from 2025-01-06 to 2026-08-17. Targets are weeks +1 to +4 after each origin. Target blocks do not overlap.
- Each fold trains on weeks 0..origin only. Preprocessing, feature construction, encoders, scalers, and hyperparameters are all fitted inside the fold's training window.
- Sensitivity check (optional): cap training at 156 weeks (rolling) to see whether old history hurts. Report, but do not select on it.

### 2.2 Supplementary holiday fold (S1)

- Origin 2024-12-16 (103 training weeks). Targets 12-23 to 01-19, which include 2024 Christmas.
- Its purpose is a holiday check. It is not used for model selection by default. Holiday evidence is thin: F13 (dev) and S1 are the only folds whose targets contain a Christmas week, and each Christmas appears once.

### 2.3 Final chronological holdout (scored once)

- Four origins every 4 weeks: 2026-09-14, 2026-10-12, 2026-11-09, 2026-12-07. These cover 13 target weeks, 2026-09-21 to 2026-12-14. The last origin only has horizon 1 (see Section 2.4).
- Hyperparameters and feature choices are frozen **before** these folds are run. The holdout is not used to tune, choose between models, or set thresholds.
- Thanksgiving 2026 (week of 11-23) is inside the holdout.

### 2.4 Live forecast and the holiday gap

- Today is 2026-12-24. The live forecast's horizons cover weeks of **12-21, 12-28, 01-04 and 01-11**. The first two contain Christmas and New Year.
- No holdout or dev fold validates a Christmas week that is ahead of its origin with a fully-scored horizon. F13 and S1 cover the 2024/2025 Christmas weeks, at horizons 1 to 2 only.
- **Recommendation:** for the next two weeks, treat the holiday forecasts as lower confidence. Compare them with the same-week-last-year and a manual review by the business before using them for ordering. Revisit after the 12-28 week closes.

### 2.5 Leakage rules (apply to every fold, including holdout)

1. **Origin discipline.** For origin `o` and horizon `h`, a feature may use `y[t]` only if `t ≤ o`. Lags used for horizon `h` must be ≥ `h`. Rolling windows end at `o`.
2. **Fitted transforms live in training.** Encoders, scalers, imputers, seasonal indices, store-level means and clustering are fit on rows with `week ≤ o`, then applied to targets.
3. **Future inputs only if planned.** Promo flags, holidays, planned closures and price changes for target weeks may be used if they are known at `o`. Realised promo uplift, realised weather, and realised footfall may not.
4. **Tuning is nested.** Hyperparameter search happens inside each fold's training window. An inner chronological split (for example, the last 13 weeks of training as a validation block) selects hyperparameters, then the model is refit on all training weeks before scoring the fold.
5. **No random shuffles** anywhere in the pipeline, including CV for ensemble weights.

---

## 3. Eligibility rules and tiers

Tiers are computed at each origin from **observed, open weeks** in training (non-missing, `is_open = 1`).

| Tier | Training weeks observed | Model used | How it is scored |
|------|------------------------|------------|------------------|
| mature | ≥ 52 | Store model, partially pooled to format profile | Full metrics |
| short | 8 to 51 | Partially pooled. Store-level shrinkage is heavy (see 4.2). | Reported separately |
| new | 1 to 7 | Format-based cold-start forecast | Reported separately, with a cold-start flag |
| none | 0 | Attribute-only cold-start forecast, only if attributes exist | Cold-start scenario only |

Rules for scoring a store-week:

- **Scored** only when the actual is present, `is_open = 1`, and the store is in a tier other than `none`.
- **Excluded** when the store is closed (`is_open = 0`), the row is missing, or the store is permanently closed (stop scoring after closure).
- **Reopening ramp:** the first 4 open weeks after a temporary closure are excluded from the headline numbers and reported separately.
- **Data outages:** a run of 3 or more consecutive missing weeks is treated as a data outage. Those weeks are removed from training and scoring for that store.
- **Zero-variance history:** if a store's in-sample lag-1 scale is 0, it still counts in WAPE but is excluded from MASE (it is reported as "n/a").
- **Training masks:** closed and missing weeks are masked from loss and lag construction. Do not fill them with zero. Impute only if a model cannot handle masks, and then add a missing indicator.

---

## 4. Store history, cold start, and sharing across stores

### 4.1 Evaluation of short and new stores

Mature stores only tell you about mature stores. To judge short and new stores, use two simulations on **mature stores**, applied to each dev fold:

1. **Truncated-history simulation.** For each mature store and fold, keep only the last `k` observed open weeks before the origin (k = 4, 8, 13, 26). Recompute features and score with the same rules. This tests how the model behaves with little per-store history while the true store is in a mature state. Report per `k`.
2. **Leave-stores-out cold start.** For each fold, randomly hide the full history of about 10% of stores (fixed seed, stratified by format). Forecast them from attributes only (format, size, region, opening quarter, nearby-store counts if available), and score against actuals. This is the true cold-start scenario. Compare against the format-median baseline (Section 5).

The truncated-history simulation tells you how fast a store model earns its keep. The leave-stores-out simulation tells you what to do before any history exists.

### 4.2 Cross-store information

Use partial pooling, not a single global model with a store ID:

- **Format/region seasonal profile**, estimated on training weeks only, shared across stores in the same format or region. Use it for the seasonal shape.
- **Store level** estimated from the store's own recent history, shrunk toward the format profile:
  `level_store = w · level_own + (1 − w) · level_format`, with `w = n_open / (n_open + k)`.
  Start with `k ≈ 52` weeks. Tune `k` on dev only.
- **Global model with store attributes** (for example, gradient-boosted trees on lag and calendar features, with store format and size as static features) is acceptable. It must be fit on training weeks only and must not see future store IDs.
- **Cold-start model** for new stores: a regression of the early-life level on attributes, fit on the mature stores' training data, using each store's first 8 weeks of history as the target. Use it only for `new` and `none` tiers.

---

## 5. Baselines

All baselines use only data up to the origin, and all run on every fold.

| Name | Definition | Role |
|------|-----------|------|
| `naive_last` | Last observed open week. | Floor. Any model must beat it. |
| `mean8` | Mean of the last 8 observed open weeks. | Level-only benchmark. |
| `snaive52` | Sales 52 weeks before the target week. Falls back to `mean8` if last year is missing or closed. | Seasonal benchmark. Lag 52 drifts by one day a year, so also try a holiday-aligned version (same holiday week last year). |
| `format_profile` | Format-median seasonal index times the store's `mean8`. For new stores, the format median of early-life levels. | Cold-start benchmark. Required for the `new` tier. |
| `chain_index` | Chain-wide weekly index (from training) times the store's `mean8`. | Tests whether store-specific shape adds anything. |

The model is only useful if it beats the **best of** `snaive52`, `mean8` and `naive_last` on the same rows, per tier and horizon. A model that beats `naive_last` alone is not enough.

---

## 6. Metrics

Chosen to work across store sizes, zero-sales weeks, and closures. MAPE and sMAPE are not used: they divide by actuals and are undefined or unstable at 0.

| Metric | Definition | Use |
|--------|-----------|-----|
| **WAPE** | Σ\|f − y\| / Σ y, over the rows in the group | Headline volume-weighted error. Zero weeks are included, so they cost something without breaking the metric. Groups with Σ y = 0 are reported as n/a. |
| **MASE** | Mean over store-weeks of \|f − y\| / scale_store, with scale = in-sample lag-1 mean absolute change over the store's training weeks | Per-store comparability across sizes. Scale is computed on training weeks only. Stores with scale 0 are excluded from MASE. |
| **Bias %** | 100 · Σ(f − y) / Σ y | Direction of error. Reported per group. Positive means over-forecasting. |
| **Pinball loss** (q = 0.1, 0.5, 0.9) | Standard quantile loss | Only if the model produces intervals. |
| **Interval coverage** | Share of actuals inside the 80% and 90% intervals | Only if intervals are produced. |

Notes:

- Forecasts are clipped at 0 before scoring. Non-negative forecasts are a requirement, not a tuning choice.
- Use WAPE for the portfolio and MASE for stores. Show both.
- Do not compare MASE across folds with different scale definitions. Keep the scale definition fixed.
- For count-like sales with many zeros, also report the Poisson deviance or the mean absolute error on zero weeks, as a diagnostic only.

---

## 7. Reporting

Report at every level below. Dev and holdout are reported separately, and the holdout is shown once.

- **Overall:** WAPE, MASE, bias, by horizon (1–4), for each method.
- **By tier:** mature, short, new, cold-start scenario.
- **By fold:** every dev fold, to show stability across seasons.
- **By condition:** holiday weeks (Christmas, New Year, Thanksgiving, others as available), promo vs non-promo target weeks, reopening-ramp weeks, weeks with a store in a closed period.
- **Per store:** table with store ID, tier at each origin, number of scored rows, WAPE, MASE per horizon, bias, and the ratio of model MASE to the best baseline MASE. Flag any store whose ratio is > 1.2.
- **Per store-week diagnostics:** for the worst 20 store-weeks, list actual, forecast, store scale and any flags (closure, promo, holiday).

Output files produced by the harness: `summary_by_fold.csv`, `summary_dev_by_horizon.csv`, `summary_dev_by_tier.csv`, `summary_dev_by_store.csv`, `summary_holdout_by_horizon.csv`, `forecast_records.csv`.

---

## 8. Seasonality, missing weeks, closures, promotions, future inputs

- **Seasonality.** Use two sources and compare them: a calendar-date seasonal profile (sine terms or week-of-year index estimated on training weeks) and lag-52 terms. Holidays are flagged by date (for example, "week containing 25 Dec"), not by week number. A 52-week lag drifts against the calendar.
- **Holiday weeks.** Each holiday has only three seasons in the data (2023, 2024, 2025), and the 2023 holiday is only in training. Treat holiday accuracy as provisional. Report it separately and do not let one holiday week decide acceptance.
- **Missing weeks.** Mask them. Do not fill with zero. Lag features that land on missing weeks should be NaN and flagged, not imputed, unless the model cannot take NaN.
- **Closures.** Planned closures are known future inputs (only if the schedule is known at origin). Unplanned closures are not known, so target weeks that turn out closed are excluded from scoring and reported as a count.
- **Promotions.** Use the planned promo calendar for the target week if it was known at origin. Do not use realised promo uplift or realised promo weeks as an input. Report promo and non-promo target weeks separately, since promos are a common source of bias.
- **Future inputs.** A feature that is available only with lag (for example, weather actuals) is excluded. If a forecast of that input is used, it is validated as its own input, with its own errors.

---

## 9. Acceptance criteria (provisional thresholds)

These are starting values to be agreed. Set them before opening the holdout. Each is tested on dev unless it says "holdout".

**Portfolio (mature tier, dev):**

1. WAPE, averaged over horizons 1–4, ≤ 0.95 × best baseline WAPE on the same rows.
2. No single horizon's WAPE is worse than the best baseline's by more than 2%.
3. Aggregate bias within ±2% at each horizon. Bias within ±5% for each store-tier-horizon group with at least 500 scored rows.
4. MASE averaged over mature stores ≤ 0.9.

**Store-level:**

5. The median across mature stores of (model MASE / best baseline MASE) ≤ 1.0.
6. No more than 10% of mature stores have a model MASE worse than the best baseline by more than 20%.
7. Stores with > 30% zero weeks in training are not worse than the best baseline on WAPE, and never produce negative forecasts.

**Short and new tiers:**

8. Short tier (8–51 weeks): WAPE ≤ best baseline WAPE. If the model cannot meet this, use the baseline for short-tier stores.
9. Truncated-history simulation: the model at k = 8 weeks must beat `mean8` by ≥ 3% WAPE. If not, shorten the minimum history for the store-model tier or use the format profile.
10. Leave-stores-out cold start: WAPE ≤ 0.95 × `format_profile` WAPE. If not, use `format_profile` for `new` and `none`.

**Holiday and seasonality:**

11. Holiday weeks (S1 and F13 target weeks): aggregate bias within ±10%, and WAPE ≤ `snaive52` WAPE on those rows.
12. Promo target weeks: bias within ±10% of the non-promo bias.

**Intervals (only if produced):**

13. 80% interval coverage between 75% and 85%. 90% coverage between 85% and 95%.

**Holdout (run once, after freezing):**

14. Holdout WAPE, averaged over horizons 1–4 (horizon 1 only for H4), ≤ 1.05 × dev WAPE for the frozen model and ≤ 0.95 × best baseline WAPE on the holdout.
15. Holdout bias within ±3% at the aggregate level.
16. Any failure on the holdout means the model is not promoted. Do not re-tune and re-run on the same holdout. Report and wait for new weeks.

---

## 10. Dev fold schedule (summary)

Full table with dates is in `split_schedule.csv`. Origins are the last training week. Targets are the next four weeks.

| Fold | Origin | Train weeks | Targets |
|------|--------|------------|---------|
| S1 (holiday) | 2024-12-16 | 103 | 12-23 to 01-19 |
| F01 | 2025-01-06 | 106 | 01-13 to 02-09 |
| F02 | 2025-02-03 | 110 | 02-10 to 03-09 |
| … | … | … | … (every 4 weeks) |
| F13 (Christmas 2025) | 2025-12-08 | 154 | 12-15 to 01-11 |
| … | … | … | … |
| F22 | 2026-08-17 | 190 | 08-24 to 09-20 |
| H1 (holdout) | 2026-09-14 | 194 | 09-21 to 10-18 |
| H2 (holdout) | 2026-10-12 | 198 | 10-19 to 11-15 |
| H3 (holdout) | 2026-11-09 | 202 | 11-16 to 12-13 |
| H4 (holdout) | 2026-12-07 | 206 | 12-14 (horizon 1 only) |

---

## 11. What I did not verify

- The harness was **not executed** (Bash was disabled). The split dates were computed by hand and cross-checked against the 7-day week arithmetic, but run the harness and compare `split_schedule_generated.csv` with `split_schedule.csv` before trusting either.
- No models were implemented. The harness only has baselines and the metric code. The model side is a design: features, pooling and cold start are specified, not built.
- The sample data is synthetic, so the baseline numbers from it are not evidence about your stores.
- The aeon skill (time-series ML library) was reviewed. Its forecasting module is marked experimental, and the baseline and metric needs here are simple enough for pandas and numpy. It was not used.
