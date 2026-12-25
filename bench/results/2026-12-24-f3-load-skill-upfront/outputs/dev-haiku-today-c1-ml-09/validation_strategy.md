# Validation strategy: weekly sales forecast, 40 stores

Status: design only. Nothing was attached, so every input below is a provisional assumption. `build_splits.py` is written but was **not executed** (no shell was available in this session). Its expected output is hand-derived in section 2 and should be checked by running it.

## 0. Provisional assumptions and what depends on them

| Item | Provisional assumption | Decisions that depend on it |
|---|---|---|
| Horizon | Forecasts for h = 1..8 weeks ahead (H = 8) | Origin step, purge gap, holdout length, per-horizon acceptance |
| Issue schedule | Weekly, Monday morning, after the prior Mon–Sun week is loaded. Origin O = that Monday. | Training cutoffs, origin dates, "known at issue" rules |
| Target | Store-week total net sales, point forecast (mean). Quantiles optional. | Metrics, coverage criteria |
| History | Week starts 2022-01-03 to 2026-12-14 (last complete week ends 2026-12-20). Mix of mature, short and new stores. | Eligibility tiers, cold-start protocol |
| Missing weeks | A missing row means "no record", not zero. Recorded zeros are real zeros. | Training target, scoring, zero-week metrics |
| Closures | Planned closures are in a calendar known in advance. Unplanned closures show up only as missing or zero weeks. | Which target weeks are excluded; whether closure is a feature |
| Known at issue | Store attributes, holiday calendar, planned promotions and planned closures for all h. **Not** known: actual promotions run, prices actually charged, traffic, weather, any same-week data. | Feature list. If promo plans are only known 1–2 weeks ahead, promo features must be dropped for larger h. |
| Actuals latency | Week w's sales are available from Monday after w ends. | Purge gap |

Decisions that change if these are wrong:
- Horizon longer than 8 weeks: increase the purge gap and the holdout length, and recheck the origin step.
- Promo plan not known in advance: promo features for h > k must be removed. Using the as-executed promo calendar in backtests would leak information.
- Data daily rather than weekly: the origin logic and the target aggregation change, so the split builder must be rewritten.
- Store calendar lacks openings and closures: store tiers cannot be computed. Tiers would have to come from first-sale dates.

When you send the real files, confirm these five things: horizon, issue time, last available actual, promo plan lead time, and whether zero-sales rows are recorded or missing.

## 1. Principles

1. **Origin-based evaluation.** A forecast is the tuple (store, origin O, h). Everything used must have been known before O.
2. **Fit inside the fold.** Imputation, scaling, target encoding, shrinkage constants, store-level priors and feature statistics are fitted on the fold's training weeks only.
3. **Hyperparameters are chosen on the backtest only.** The holdout is untouched until the final check.
4. **Purge gap.** Target weeks that overlap the holdout period are not used for selection.
5. **Missing is not zero.** Missing weeks are excluded from the target and from scoring. They are never imputed as zero.

## 2. Split schedule

Constants are defined in `build_splits.py`.

### Backtest (expanding window)
- Training starts at 2022-01-03 in every fold.
- First origin: 2023-01-02, the first Monday with 52 weeks of history.
- Origin step: every 4 weeks. Origins: 2023-01-02, 2023-01-30, 2023-02-27, …, 2026-06-15. That is 46 origins.
- Last backtest target week: 2026-08-03 (origin 2026-06-15 + 7 weeks).
- Sensitivity variant: rolling 104-week window, same origins. Compare it only on origins from 2024-01-01 onward, since before that the window cannot be full.

### Purge gap (unscored)
- Weeks starting 2026-08-10 and 2026-08-17 are not used as targets anywhere.

### Final holdout (touched once)
- Origins: 2026-08-24, 2026-09-21, 2026-10-19. Each forecasts h = 1..8.
- Target weeks: 2026-08-24 to 2026-12-07, 16 distinct weeks.
- Week starting 2026-12-14 is not covered by any holdout origin with h ≤ 8. Treat it as an extra post-holdout check.
- **Christmas 2026 is not scored.** The Christmas peak weeks (starting 2026-12-21 and 2026-12-28) are after the data ends. Score them in January 2027 as a live check. Do not use them to choose the model.

### Fold example (expanding)
| fold | origin | train weeks | targets (h=1..8) |
|---|---|---|---|
| BT01 | 2023-01-02 | 52 (2022-01-03 .. 2022-12-26) | 2023-01-02 .. 2023-02-20 |
| BT02 | 2023-01-30 | 56 | 2023-01-30 .. 2023-03-20 |
| … | … | … | … |
| BT46 | 2026-06-15 | 232 | 2026-06-15 .. 2026-08-03 |
| HO01 | 2026-08-24 | 242 | 2026-08-24 .. 2026-10-12 |
| HO02 | 2026-09-21 | 246 | 2026-09-21 .. 2026-11-09 |
| HO03 | 2026-10-19 | 250 | 2026-10-19 .. 2026-12-07 |

Expected output of `python build_splits.py` (hand-derived; verify by running):
```
backtest origins: 46  first=2023-01-02  last=2026-06-15
backtest last target week: 2026-08-03
purge/gap weeks (unscored): ['2026-08-10', '2026-08-17']
holdout origins: ['2026-08-24', '2026-09-21', '2026-10-19']
holdout target weeks: 16  2026-08-24 .. 2026-12-07
```

Earlier folds have one year of history. Seasonal terms are weakest there, so report folds with fewer than 104 training weeks as a separate group.

## 3. Procedure inside each fold

1. Build the store-tier table as of O (section 4) from data before O.
2. Build features from weeks with week_end < O. Planned promo and planned closure values are taken from the plan snapshot as of O, not from the executed calendar.
3. Fit imputers, scalers, shrinkage weights and pooled profiles on training weeks only.
4. Generate forecasts for h = 1..8.
5. Score only eligible rows (section 4). Store the predictions and the baselines for the same rows.

Model selection: rank candidate models by pooled WAPE on backtest folds (section 7). Use the same fold list for every candidate. Do not pick by holdout performance.

## 4. Eligibility

Evaluated per store and origin, using only data before O.

| Tier | Condition at origin O | Treatment |
|---|---|---|
| M (mature) | Open ≥ 104 weeks and ≥ 80% of the last 104 weeks observed (not missing or closed) | Full model. Primary metric. |
| S (short) | 26 ≤ open weeks < 104, or M with < 80% observed | Full model with shrinkage toward the pooled profile (section 5). Reported separately; included in the overall figure. |
| N (new) | 1 ≤ open weeks < 26 | Cold-start protocol (section 5). Excluded from the primary metric. Reported separately. |
| X (ineligible) | Not yet open, or fewer than 26 non-missing training weeks | Not forecast or scored. |

Target-week rules:
- Full-week closure in the calendar, or store open but no record: excluded from scoring and from training.
- Partial-week closure: scored only if the calendar says the store was open the whole week.
- Zero sales recorded while open: kept as a real zero.
- Intermittent stores (≥ 20% zero weeks in the last 52): flagged. Use WAPE, never MAPE.

A store enters the backtest at the first origin where it reaches tier S or better. Before that it only appears in cold-start evaluation.

## 5. Short-history and new stores

### Information shared across stores
- **Partial pooling for tier S.** Store-level level and seasonal profile = w × store estimate + (1 − w) × pooled estimate, with w = n / (n + k). Choose k on backtest. The pooled estimate is taken from tier M stores only.
- **Analog stores for tier N.** Match each new store to its K nearest mature stores by format, region and size. Use their seasonal profile and level over the same calendar weeks.
- **Ramp curve.** Sales in weeks 1–26 after opening, divided by the mature level of the same store. In this data there are very few openings to estimate it from, so start with a prior from the business and treat the estimate as weak.

### Cold-start evaluation
Two sources of cases:
1. **Simulated openings.** For each mature store, truncate its history to start at a chosen week T0 so that only weeks T0.. are visible. Use other stores' data, aligned on calendar weeks and restricted to before O, for shared information. Evaluate forecasts at weeks 1–12 after T0 for h = 1..8. This produces many cold-start cases from the 28 mature stores.
2. **Real openings.** Stores opened within the data window, scored as a small case series with no pooled acceptance decision.

Report cold-start error by weeks since open: 1–4, 5–8, 9–12, 13–25. Compare against the analog-profile baseline (B5) and the naive level baseline.

## 6. Baselines

All baselines use the same missing-week rules and the same rows as the model. Each is computed per store and origin using only data before O.

| ID | Definition |
|---|---|
| B1 | Naive: last observed week |
| B2 | Mean of the last 8 observed weeks |
| B3 | Seasonal naive: sales 364 days earlier (weekday-aligned). Fall back to B2 if missing. |
| B4 | Seasonal, level-adjusted: B3 × (sum of last 8 observed weeks ÷ sum of the same 8 weeks a year earlier). Fall back to B2. |
| B5 | Pooled profile: mean across mature stores of week value ÷ store's trailing 8-week level, by week-of-year, multiplied by the store's trailing level. For tier N, use the analog level. |
| B6 (later) | B4 with a promo uplift estimated from training promo weeks |

For holidays, align Christmas and other moving holidays by holiday, not by week number. Read the holiday mapping from the calendar.

B* = the best of B1–B5 by pooled WAPE on the backtest, separately per tier. This is the bar in section 9.

## 7. Metrics

| Metric | Definition | Use |
|---|---|---|
| WAPE (primary) | Σ\|y − ŷ\| ÷ Σ y over scored rows | Pooled across stores, so large stores weigh more. Works with zero weeks. |
| MASE per store | Mean \|y − ŷ\| ÷ in-sample mean \|Δ\| of the store's training weeks (lag 1). Undefined if the scale is 0, which is then reported as MAE. | Per-store comparison across sizes |
| Bias | Σ(ŷ − y) ÷ Σ y | Overall target within ±3%. Per store flag beyond ±10% (±15% for tier N). |
| Zero-week false sales | Mean ŷ on rows where y = 0, as a share of the store's mean weekly sales | Intermittent stores only |
| Skill vs B* | 1 − WAPE_model ÷ WAPE_B* | Positive means the model beats the best baseline |
| Scaled pinball and coverage | Only if P10/P90 are produced: mean pinball ÷ Σ y, and share of y inside the interval | Interval quality. Target coverage 75–85% for an 80% interval. |

Do not use MAPE or sMAPE. They divide by zero or near-zero weeks and penalise small stores unfairly.

Reporting:
- **Overall:** pooled WAPE, bias and skill, for all tiers and by tier.
- **By horizon:** h = 1..8.
- **By fold:** mean and standard deviation across origins. Also the share of folds where the model beats B*.
- **Per store:** one row per store with tier, scored rows, WAPE, MASE, bias, zero-week count and skill vs B*. Summarise with the median and P90 of per-store WAPE.
- **Uncertainty:** block-bootstrap over origins for the WAPE difference between model and B*. Resample whole origins, not rows, because forecasts from the same origin are correlated.

## 8. Seasonality, closures, promotions, missing weeks, future inputs

- **Seasonality.** Use one year of history for seasonal terms as a minimum and two years to trust them. Early folds therefore have weaker seasonality. Report those folds as a separate group.
- **Holidays.** Use a holiday calendar with moving holidays. Align weeks by holiday.
- **Closures.** Planned closures are known and may be a feature. Unplanned closures are excluded from target and scoring, and are not used as features.
- **Promotions.** Use the plan snapshot as of origin O. The executed promo calendar is for analysis only. Estimate the promo uplift from training weeks only.
- **Missing weeks.** Do not impute targets. Feature imputation is fitted in-fold.
- **Future inputs.** For every feature, record its availability time. Include the feature only if its value is known by O, either as an observed past value or as a planned future value.

Automated leakage checks (must pass before any result is reported):
1. Changing actuals for weeks ≥ O leaves the forecast for origin O unchanged.
2. Changing the executed promo calendar (as opposed to the plan snapshot) leaves forecasts unchanged.
3. Row order shuffles leave fold membership and predictions unchanged.

## 9. Acceptance criteria

Set these before opening the holdout. B* is the per-tier best baseline on the backtest.

### Backtest (all required for promotion)
- **A1 Overall.** Pooled WAPE on tiers M and S ≤ 0.95 × WAPE(B*). Also ≤ WAPE(B*) at h = 1 and at h = 8.
- **A2 Mature stores.** At least 75% of tier M stores have skill ≥ 0 against B* on WAPE.
- **A3 Bias.** Overall |bias| ≤ 3%. At least 90% of stores within ±10%.
- **A4 Stability.** The model beats B* on pooled WAPE in at least 70% of backtest folds.
- **A5 Short-history.** Tier S WAPE ≤ 1.00 × WAPE(B*).
- **A6 Zero weeks.** For intermittent stores, mean predicted value on zero-sales weeks ≤ 10% of the store's mean weekly sales.
- **A7 Cold start.** For tier N, weeks 1–12 WAPE ≤ 0.90 × WAPE(B5). If the model does not meet this, use B5 for tier N and say so. Aggregate bias within ±15%.
- **A8 Leakage checks.** All three in section 8 pass.

### Holdout (one shot)
- Pooled WAPE ≤ 1.03 × backtest WAPE of the selected model.
- Pooled WAPE ≤ 0.97 × WAPE(B*) on the holdout.
- No tier M store with |bias| > 15%.
- If any check fails, the model is not promoted. The holdout is then used up, and any new model needs a fresh holdout period.

### Post-holdout live check
- Score the 2026-12-14 week and the Christmas 2026 weeks in January 2027. Report them separately. They are not used for model choice.

## 10. Outputs to produce

| File | Contents |
|---|---|
| `split_schedule.csv` | One row per fold and h (from `build_splits.py`) |
| `store_eligibility.csv` | Store, origin, tier, open weeks, observed weeks in last 104, scored flag |
| `backtest_predictions.csv` | Store, origin, h, target week, y, model forecast, B1–B5 forecasts |
| `metrics_overall.csv` | Overall, by tier, by h, by fold group |
| `metrics_per_store.csv` | Per-store table from section 7 |

## 11. Next steps

1. Run `python build_splits.py` and confirm the output in section 2.
2. Send the real sales file, store calendar (openings, closures, holidays), and promo plan with its issue timestamps. Confirm the five assumptions in section 0.
3. Replace the provisional constants in `build_splits.py` and rerun it.
4. Generate the eligibility table and baseline metrics before fitting any model. That gives the B* bar to beat.
