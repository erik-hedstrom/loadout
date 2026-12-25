# Validation strategy: weekly store sales, 40 stores

Status: design only. No real data was attached, so every number below rests on the provisional assumptions in section 1. Those assumptions drive the split dates, eligibility tiers and acceptance thresholds, so confirm or correct them before any model is run.

Files in this folder:

| File | Purpose |
|---|---|
| `validation_strategy.md` | This design |
| `split_schedule.csv` | The concrete backtest and holdout schedule (35 backtest folds + 1 holdout) |
| `make_splits.py` | Regenerates the schedule from its settings (stdlib only; not executed here, check it against the CSV) |
| `store_metadata_sample.csv` | Synthetic 40-store metadata: format, region, size, opening and closure dates, expected tier |
| `sales_weekly_sample.csv` | Synthetic rows showing the sales schema: zeros, missing weeks, closures, openings, promo as-of dates |

I could not run code in this session, so the sample files are hand-made and the 40-store weekly panel was not generated. The split dates were checked by hand against the weekday rules (every issue date is a Monday).

---

## 1. Provisional assumptions and what depends on them

Each row lists the assumption, why it is provisional, and the decisions it controls.

| # | Assumption (used now) | Decisions that depend on it |
|---|---|---|
| A1 | **Grain:** one row per store per calendar week; weeks run Monday to Sunday; target is **units sold**. | Metric denominators; the Monday origin rule. If the target is revenue, rerun every metric on revenue. |
| A2 | **Schedule:** the forecast is re-issued every **Monday** before the week opens, covering the next 4 weeks (h = 1..4). | Origin dates, the 4-week backtest cadence, the holdout's 13-week length. |
| A3 | **Data latency:** the last complete week (Mon-Sun) is loaded by **Tuesday** of the following week. So the Monday forecast can use actuals up to the week that ended the previous Sunday, which is `origin − 7 days`. | The "last observed week" in every fold. If latency is longer than a day, a gap must be added (see section 3.2). |
| A4 | **Horizon:** 4 weeks operational. A 13-week horizon is kept as a longer-range check (the holdout). | Non-overlapping target windows (4-week cadence with h = 4). |
| A5 | **History:** the panel starts **2022-01-03**. Of the 40 stores, 30 opened before 2022 (mature), 4 opened in 2023 (partial history), 6 opened in 2024–2026 (new). | Tier thresholds, the cold-start test set, and whether seasonal baselines apply to each store. |
| A6 | **Known at issue (Monday morning):** holiday calendar, planned promotions and planned price changes that were **announced by the origin date**, planned closures announced by the origin date, static store attributes. | Which features are allowed (section 6). |
| A7 | **Not known at issue:** actual weather, footfall or traffic for the target week, competitor events not yet dated, unannounced closures, current-week sales. | Excluded from all models. Weather can come back only as an archived forecast with its own issue timestamp. |
| A8 | **Output:** point forecast of the expected value (mean). Quantiles are optional and scored only if they are produced. | The metric set. Point forecasts use WAPE and MASE. Quantile forecasts would add pinball loss and interval coverage. |
| A9 | **Missing vs. zero vs. closed:** `status = open` with a number, `open` with 0 is a real zero, `missing` means no record (system gap), `closed` means a planned or temporary closure. | Training targets, lags, and metric exclusions. |

**What I need from you to firm these up:** the actual horizon and cadence; whether the forecast is units or revenue; the latency from week-end to data availability; the list of input feeds with their timestamps; and the closure and promo feeds with their announcement lead times.

---

## 2. Time structure

Three segments, each with a different job:

1. **Selection (folds BT01–BT27):** origins from 2024-01-01 to 2025-12-29. Used to compare candidate models and choose hyperparameters. Targets run to 2026-01-19.
2. **Confirmation (folds BT28–BT35):** origins from 2026-01-26 to 2026-08-10. Used once, to check that the single chosen candidate holds up on later data. Targets run to 2026-08-31.
3. **Final holdout (HO01):** one origin, 2026-09-21, with 13 weekly targets (2026-09-21 to 2026-12-14). The model is frozen and trained on data through 2026-09-14. It is scored once.

Between the confirmation and the holdout there is no gap, because the holdout targets start after every confirmation target ends (2026-08-31 < 2026-09-21). Nothing from the holdout period is used in any earlier decision.

### 2.1 Expanding-window backtest (primary)

- Origin: the Monday issue date `O`.
- Training cutoff: last observed week = `O − 7`. Training uses every week from `2022-01-03` to `O − 7`.
- Forecast window: targets `O, O+7, O+14, O+21`.
- Cadence: 4 weeks. Consecutive folds do not overlap in targets, so each store-week is scored once per horizon.
- Result: 35 backtest folds × 4 horizons = 140 forecast weeks per store, before closures and missing weeks are removed.

Training windows grow from 104 weeks (BT01) to 240 weeks (BT35). The first fold starts at 104 weeks so that every fold has at least two full years, which the seasonal baselines need.

### 2.2 Rolling-window sensitivity

Run the same folds with a fixed 104-week training window (`train_start = O − 728 days`). Report it next to the expanding results. If the two disagree by more than the acceptance margin in section 9, the series has a structural break, and the expanding window is not safe to use without investigation.

### 2.3 Holdout protocol

- Freeze every choice (features, hyperparameters, baseline, eligibility rules) before opening the holdout.
- Fit once on data through 2026-09-14. Predict 13 weeks. Score once.
- If the holdout fails, do not tune against it. The next candidate needs a new confirmation run, and the holdout is then spent. Record that.
- The holdout has no Christmas peak. Its targets end on 2026-12-14, so the Christmas week (2026-12-21) is out. Christmas behaviour is covered only by the selection folds BT13–BT14 and BT26–BT27. Thanksgiving falls in the holdout (week of 2026-11-23).

### 2.4 Leakage rules that apply to every fold

- Every feature and every preprocessing parameter is fitted on data with week ≤ `O − 7`, then applied to the targets.
- Global statistics (means, peer curves, seasonal indices, encodings, winsorising thresholds) are recomputed per fold. A global value computed on the full panel is a leak.
- A feature with an as-of timestamp later than `O` is rejected. Enforce this with an automatic check that reads each feature's as-of date and fails the run if any date is after the origin.

---

## 3. Inside each fold

### 3.1 What is fitted where

| Step | Fitted on | Applied to |
|---|---|---|
| Missing-week handling (missing stays NaN, not 0) | nothing | training and forecast rows |
| Outlier caps (winsorise at training 99.5th percentile per store) | training weeks only | training and targets |
| Categorical encodings (format, region, size band) | training weeks only | targets |
| Store level and peer curves (section 5) | training weeks only | targets |
| Seasonal indices (section 4) | training weeks only | targets |
| Hyperparameters | inner validation inside training (see 3.2) | refit on the full training window |
| Final model | full training window | targets |

### 3.2 Hyperparameter tuning without touching the target

Inside each outer training window, split time again:

- Inner-validation block = the last 13 training weeks (`O−7−12` to `O−7`), split into two rolling origins with h = 4. Tune on this only.
- Pick the setting with the lowest median MASE across the inner folds (section 8 defines MASE).
- Refit on the full training window and predict the outer targets.

A latency gap (A3): if loading takes longer than a day, drop that many weeks from the end of the training window so the inner and outer blocks stay strictly separated.

### 3.3 Candidates

- Per-store seasonal baselines (section 4).
- Per-store exponential smoothing with trend and seasonality (statsmodels), mature stores only.
- One global gradient-boosted model over all stores. Inputs: lags 1–8, lag 52 and its neighbours, rolling means of open weeks, holiday and calendar flags, planned promo flags, format/region/size, and the store's opening age. Store ID is **not** a feature, so the model can serve new stores. Target: log1p(units) or raw units, chosen in selection.

---

## 4. Baselines

All baselines use open weeks only. Missing and closed weeks are skipped (they are not zeros). If a lag falls on a missing or closed week, take the nearest valid week within ±1 and record the fallback rate.

| ID | Name | Forecast for target week `t` (origin `O`) | Needs |
|---|---|---|---|
| B1 | Recent level | mean of the last 4 open weeks | 4 open weeks |
| B2 | Seasonal naive | `y(t−52)` | 52 weeks + one prior year |
| B3 | Seasonal naive, smoothed | mean of `y(t−53), y(t−52), y(t−51)` (open weeks) | as B2 |
| B4 | Seasonal ratio | `L8 × y(t−52) / mean(y over the 8 weeks ending at t−52)`, where `L8` = mean of the last 8 open weeks | 60 weeks |
| B5 | Peer curve (cold start) | store level (section 5) × peer average at the same opening age | at least 8 peer stores at that age |
| B6 | Format-size average | mean of the open-week sales of stores with the same format and size band over the last 13 weeks | at least 3 peers |

Choice of baseline by tier:

- **Mature:** B2, B3, B4 and B1 all apply. The benchmark is the best of them, judged on the selection folds.
- **Developing:** B1 and B6, plus B5 once peers exist. B2–B4 are invalid until 52 weeks exist.
- **Early and cold:** B5 and B6 only.

A model has to beat the best baseline for its tier, not just B1. Beating only B1 says little, because B1 is weak for seasonal stores.

Zero handling in baselines: B1–B4 take the observed zeros as they are. If the last 4 open weeks are all zero, B1 gives 0 and that is a valid forecast.

---

## 5. Eligibility rules and history tiers

### 5.1 Tiers (assigned per store per origin, not once per store)

Count the open weeks inside the training window at origin `O`. Call that `n_open(s, O)`.

| Tier | Rule | Allowed models | Scored in |
|---|---|---|---|
| Mature | `n_open ≥ 52` and at least one full prior year in the window | all | backtest and holdout |
| Developing | `26 ≤ n_open ≤ 51` | non-seasonal models, B1, B6, peer-adjusted models | backtest and holdout |
| Early | `8 ≤ n_open ≤ 25` | B5, B6, shrinkage (5.2) | backtest, reported separately |
| Cold | `n_open < 8` | B5, B6 only | cold-start protocol (5.3) only |

A store can move tiers over time. S031 (opened 2023-06-05) is developing in BT01 and mature from about 2024-06. S039 (opened 2026-03-02) is early at BT35 and developing at the holdout origin, with 29 open weeks through 2026-09-14.

Using the sample metadata at the key origins:

| Store | Opened | Tier at 2024-01-01 (BT01) | Tier at 2026-08-10 (BT35) | Tier at 2026-09-21 (HO01) |
|---|---|---|---|---|
| S001–S030 (30 stores) | before 2022 | mature | mature | mature |
| S031, S032, S033 | 2023 | developing | mature | mature |
| S034 | 2023-09-04 | early (16 weeks) | mature | mature |
| S035, S036 | 2024-09-02 | none yet (opens later) | mature | mature |
| S037, S038 | 2025-06-02 | none yet | mature | mature |
| S039, S040 | 2026-03-02 | none yet | early | developing |

S039–S040 are the only true cold stores in the holdout, and only S039 reaches developing by the holdout.

### 5.2 Per-target eligibility

A store-week is scored only if all of these hold:

1. `status = open` for the target week. Closed weeks are handled separately (section 7.2). Missing weeks are excluded from scoring.
2. The store's tier at the origin allows the model being scored (5.1).
3. Within a store-fold, no more than 20% of the target weeks are missing. A store-fold that fails this is dropped and logged.
4. The store has at least 13 scored weeks in a phase before a store-level metric is reported. Below that it goes into the pooled results only.

### 5.3 Information shared across stores (used for Early and Cold)

Store level, with shrinkage toward peers:

```
level_s = (n_s · ybar_s + k0 · m_peer) / (n_s + k0)
```

- `n_s` = open weeks observed, `ybar_s` = mean open-week sales so far, `m_peer` = average level of peers at the same opening age (or format-size mean if too few peers), `k0` = prior strength in store-weeks.
- Pick `k0` in the inner validation (3.2). Start from 13 as a placeholder.

Peer curve at opening age `a`: average over stores already open at least `a` weeks at origin `O`, of their open-week sales at age `a`, divided by their own level at age 13. Only data observed before `O` may be used.

Protocols for cold-start evaluation:

- **Age-matched pseudo cold start.** Take mature stores and pretend each opened `k` weeks before its origin, with `k ∈ {4, 8, 13}`. Give the model only the first `k` open weeks of that store and the peer data available at that point, then forecast the next 4 weeks. The actuals already exist, so the forecast can be scored. This is the main cold-start test because 40 stores give too few real openings.
- **Real new-store forward test.** S039, S040 (and S037, S038 for their early weeks) are scored on what they actually produce. The sample is too small for acceptance, so this result is reported only.
- Do not compare a cold store with a mature store's late-life forecast. Compare at the same opening age.

---

## 6. Inputs: what may be used when

| Input | Available as of | Allowed at origin `O` |
|---|---|---|
| Actual units, open/closed/missing status, through `O − 7` | week-end + latency | yes |
| Holiday calendar (fixed and moving holidays, with week-of-year alignment) | known in advance | yes |
| Planned promo flag and depth for target weeks | announcement date | yes, only if announced on or before `O` |
| Planned price changes | announcement date | yes, same rule |
| Planned closures and refurbishments | announcement date | yes, same rule (predict 0 for known closures) |
| Static store attributes (format, region, size, opening date) | static | yes |
| Actual weather, traffic, footfall for target weeks | after the target week | **no** |
| Archived weather forecasts | forecast issue time | yes, only if archived with its own timestamp |
| Competitor events | date of announcement | yes, only if announced by `O` |
| Target-week sales in any form | after the target week | **no** |

Promo handling: run each candidate with and without planned promo features. Report both. Keep the promo features only if they reduce WAPE on promo-flagged target weeks in the confirmation folds (section 9, A8).

---

## 7. Seasonality, missing weeks, closures, promotions

### 7.1 Seasonality

- Align weeks by holiday anchor (Thanksgiving, Christmas, Easter, and the New Year week), not only by ISO week number. Otherwise Christmas drifts by 1–2 weeks across years.
- Check for 53-week years. Lag-52 is then one week off the calendar, and the holiday alignment is what fixes this.
- Selection folds include two Christmas-New Year periods (BT13–BT14 and BT26–BT27) and Easter (BT04, BT17). Read holiday weeks separately in the reports.

### 7.2 Closures

- **Temporary or permanent closure, known at origin:** the forecast for those weeks is 0. Score it separately as "known closure accuracy". It is excluded from WAPE and MASE.
- **Closure not known at origin:** exclude the week from scoring and report the count as "unforecastable".
- **Closed weeks in training:** excluded from the target and from lags. They are not zeros.
- Sample: S012 was closed 2024-07-01 to 2024-08-31. Folds whose targets fall in that range score it as known closure only when the closure was announced before the origin.

### 7.3 Missing weeks

- Missing stays NaN in training. It is never filled with zero.
- Imputation for model inputs only, if at all: lags can fall back to the nearest valid week (section 4). Report the fallback rate per store.
- A store-fold with more than 20% of its targets missing is dropped (5.2).

### 7.4 Zero-sales weeks

- Real zeros in open weeks are kept in training and scoring. They are real demand information.
- Store-weeks with zero units show up in WAPE (denominator is the sum of actuals, so zeros add only error). Scale-invariant metrics stay defined.
- Metrics that break on zeros (MAPE, sMAPE for a zero/zero pair, relative error per store) are not used.
- For stores with more than 30% zero weeks, add a zero-week diagnostic: mean forecast on actual-zero weeks, and the share of those weeks forecast above 0.5 units. Both should be lower than or equal to the best baseline.

---

## 8. Metrics

Let `y` be actual units, `ŷ` the forecast, `G` a group of store-weeks, and `q_s` the scale for store `s`. Use `q_s = mean(|y_t − y_{t−1}|)` over the store's open training weeks (non-seasonal scale, comparable across tiers). Use the seasonal scale (lag 52) only as a sensitivity for mature stores.

| Metric | Formula | Why |
|---|---|---|
| WAPE (group) | `Σ|y − ŷ| / Σy` over `G` | Scale-free, defined with zeros, weights big stores by their volume. This is the business metric. |
| MASE (store) | `mean(|y − ŷ|) / q_s` over the store's scored weeks | Scale-free across stores, defined with zeros, comparable across tiers. Average across stores with equal weight. |
| Bias (group) | `Σ(ŷ − y) / Σy` | Systematic over- or under-forecast. |
| Zero-week diagnostic | mean `ŷ` on `y = 0` weeks; share with `ŷ > 0.5` | Matters for intermittent stores. |
| MAE (degenerate stores) | `mean(|y − ŷ|)` | Used where `q_s = 0` (a store with no change in open-week sales). Such stores leave MASE and are reported by MAE. |

Not used: MAPE and sMAPE (undefined or unstable at zero, and they reward forecasts that are too low), and RMSE on the raw scale (dominated by the largest stores).

Levels of reporting:

- **Overall, per phase:** volume-weighted WAPE and bias; store-equal median and mean MASE; share of stores whose MASE beats the best baseline.
- **Per horizon:** h = 1, 2, 3, 4 (backtest), and h = 1..13 (holdout).
- **Per tier:** mature, developing, early, cold.
- **Per size band:** terciles of trailing 52-week volume.
- **Per store:** scored weeks, WAPE, MASE, bias, zero share, tier, and a flag when WAPE is more than 1.5× the store's best baseline.
- **Per holiday window** and **promo / non-promo** weeks.

Per-store results are for diagnosis. They are not the acceptance test, because most stores have too few scored weeks for a stable estimate.

---

## 9. Acceptance criteria

These thresholds are proposals. Set them before the run and do not adjust them after results come in.

| ID | Criterion | Phase | Pass condition |
|---|---|---|---|
| G0 | Leakage check: no feature with an as-of date later than `O`; preprocessing refit per fold | all | 0 violations; a violation fails the run |
| A1 | Mature tier, volume-weighted WAPE | confirmation (BT28–BT35) | ≤ 0.95 × best baseline for the tier |
| A2 | Mature tier, store-median MASE | confirmation | ≤ best baseline |
| A3 | Mature tier, folds where model beats B2 | confirmation | at least 6 of 8 folds |
| A4 | Overall bias | confirmation | within ±2% |
| A5 | Per-store bias, mature stores | confirmation | at least 90% within ±10% |
| A6 | Developing tier, WAPE | confirmation | ≤ 1.00 × best non-seasonal baseline |
| A7 | Cold start, age-matched test, MASE at ages 4 and 8 | pseudo-cold start | ≤ 0.95 × B5 |
| A8 | Cold start, MASE at age 13 | pseudo-cold start | ≤ 1.00 × B1 |
| A9 | Promo features | confirmation | keep them only if promo-week WAPE improves; otherwise drop |
| A10 | Guardrail: stores with WAPE > 1.5× their best baseline | confirmation, mature | ≤ 5% of eligible mature stores |
| A11 | Known-closure weeks | confirmation | 0 forecasts above 0 for known closures |
| H1 | Holdout overall WAPE | holdout (HO01) | ≤ 1.00 × best baseline |
| H2 | Holdout bias | holdout | within ±3% |
| H3 | Holdout worst-store guardrail | holdout, mature | ≤ 10% of stores with WAPE > 1.5× their best baseline |

Decision rules:

- Deploy only if G0, A1–A5, A10 and H1–H3 pass. Cold-start rules (A7, A8) decide whether the cold path is switched on for new stores. If they fail, new stores use B6 only.
- A failure in confirmation sends the work back to selection with a new candidate. The confirmation phase is then spent for that candidate.
- A failure in the holdout ends this candidate. Do not retune against the holdout. Record the failure.
- Report every number, including failures. Do not drop a fold from the summary because it looks bad. If a fold is dropped for data reasons (for example a feed outage), record why.

---

## 10. Concrete split schedule

Full table: `split_schedule.csv`. Summary:

| Phase | Folds | Origins (Mondays) | Targets | Train weeks |
|---|---|---|---|---|
| Selection | BT01–BT27 | 2024-01-01 to 2025-12-29 (every 4 weeks) | 2024-01-01 to 2026-01-19 | 104 to 208 |
| Confirmation | BT28–BT35 | 2026-01-26 to 2026-08-10 (every 4 weeks) | 2026-01-26 to 2026-08-31 | 212 to 240 |
| Holdout | HO01 | 2026-09-21 (one origin) | 2026-09-21 to 2026-12-14 (13 weeks) | 246 |

Rules that produced it: origins are Mondays; `train_last_observed_week = origin − 7`; a fold is kept only if all its horizon targets end before the holdout origin (2026-09-21). BT35 is the last backtest fold, because its targets end 2026-08-31.

---

## 11. Work order

1. Confirm assumptions A1–A9 (section 1), especially the horizon, latency and the feed timestamps.
2. Regenerate `split_schedule.csv` with `make_splits.py` and diff it against the committed file.
3. Build the panel with status and as-of columns. Run G0 before any model.
4. Compute B1–B6 across all folds. These are the benchmarks, so set them before any model is trained.
5. Run candidates on selection folds, tuning only inside each training window (3.2).
6. Choose one candidate. Run confirmation once. Record the result.
7. Freeze the candidate. Run the holdout once. Apply H1–H3.
8. Run the cold-start protocol (5.3) and report it separately.
