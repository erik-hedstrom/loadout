# Regional Sales Growth Comparison

**Input:** `sales_monthly_sample.csv`. Nothing was attached in this run, so this is a synthetic sample (3 regions, 2025-01 to 2026-06) built with deliberate data problems to exercise the checks.

**How the numbers were produced:** the shell tool was unavailable in this session, so no script was run. Every figure was calculated by hand from the CSV and checked by re-reading. Re-run on the real file before relying on any figure.

**Full table:** `comparison_table.csv` (one row per region-month, 54 rows, with MoM/YoY absolute and percentage changes, robust z-scores, and flags).

---

## Summary

- **North** grew steadily. H1 2026 is **+7.1% YoY** (6,090 → 6,520 units), with monthly YoY between +4% and +10%. Its two flagged moves are a December 2025 lift (+12.2%) and a January 2026 reversal (−13.3%); January returned to trend.
- **West** is flat to down. H1 2026 is **−4.6% YoY** (1,830 → 1,745 units). A single April 2026 dip (240 units, −17.2% MoM) rebounded in May (+25.0%). Excluding April, monthly YoY ranges from −6% to +3%. The dip is a **WATCH**, not a flag, because West's own history is volatile.
- **South** is too small for percentage growth to mean much: typical months are 9–13 units. Three events are flagged: a drop to **zero** in April 2025, a spike to **32** in May 2026 (+256% MoM, +23 units), and its reversal to 11 in June. The H1 2026 increase of +33 units (48 → 81) is driven by 24 units from the May spike alone.
- **Priority:** the South May 2026 spike and June reversal are the most unusual moves in the file. The North December/January pair is the largest move in units among the regions with a stable base.

---

## Data checks (run before any calculation)

| Check | Result |
|---|---|
| **Date coverage** | 2025-01 to 2026-06: 18 consecutive months for all three regions, no missing months. The file ends **six months before today (2026-12-24)**; Jul–Nov 2026 are absent. Confirm whether that is a cut-off or a missing extract. |
| **Sales units** | The file has no unit column. All values are whole-number counts with no negatives or decimals. Confirm they are units and not thousands, revenue, or a mix. |
| **Missing values** | 1 blank: South 2025-09. The row exists but has no value. No MoM is computed for South 2025-09 or for South 2025-10 (its prior month is missing). |
| **Zero values** | 1 zero: South 2025-04 (0 units after 11 in March). Verify whether this is a true zero or a missing value recorded as zero. |
| **Duplicates** | 1 exact duplicate: West 2025-06 (300 twice). Removed. No conflicting duplicates. 55 raw rows → 54 unique region-months (18 × 3). |
| **Small baselines** | All South months are below 20 units (median 10). Percentages move by 10–25% on a single unit, so South is measured in units. |

---

## Method and flag rule

1. **Changes.** Absolute change Δ = current − prior. Percentage change = Δ ÷ prior, only when prior > 0. YoY uses the same month one year earlier; with data starting in January 2025, YoY exists only for January–June 2026.
2. **Gaps.** A blank in either month means no MoM is computed. The month after a gap is not compared with the month before it.
3. **Zero baseline (prior = 0).** Percentage change is undefined, so it is shown as "n/a" with Δ only. Flag **REVIEW** if |Δ| ≥ floor.
4. **Small baseline (prior 1–19 units).** Use Δ in units as the measure, not %. Robust z is computed on Δ.
5. **Otherwise (prior ≥ 20).** Use % change.
6. **Typical variation.** Robust z = 0.6745 × (x − median) ÷ MAD, computed over each region's own 17 MoM changes. Median and MAD resist the spikes being tested, unlike mean and standard deviation.
7. **Materiality floor.** Floor = max(5 units, 5% of the region's median monthly units). North 52.75, West 15.25, South 5. Stops small moves from being flagged just because the region is quiet.
8. **Flags.**
   - **FLAG:** |z| ≥ 3.5 and |Δ| ≥ floor.
   - **WATCH:** 2.5 ≤ |z| < 3.5 and |Δ| ≥ floor.
   - **REVIEW:** zero baseline and |Δ| ≥ floor.

**Typical variation per region (robust sigma):** North ≈ 1.6 percentage points, West ≈ 7.4 points, South ≈ 1.5 units.

---

## Comparison table

Units; MoM and YoY shown as % (South MoM in % with the unit change in brackets).
Markers: ⚑ FLAG · ◆ WATCH · ◊ REVIEW (zero baseline).

| Month | N units | N MoM | N YoY | W units | W MoM | W YoY | S units | S MoM | S YoY |
|---|---|---|---|---|---|---|---|---|---|
| 2025-01 | 1,000 | – | – | 300 | – | – | 10 | – | – |
| 2025-02 | 1,020 | +2.00% | – | 310 | +3.33% | – | 9 | −10.00% (−1) | – |
| 2025-03 | 990 | −2.94% | – | 295 | −4.84% | – | 11 | +22.22% (+2) | – |
| 2025-04 | 1,010 | +2.02% | – | 305 | +3.39% | – | 0 | −100.00% (−11) ⚑ | – |
| 2025-05 | 1,040 | +2.97% | – | 320 | +4.92% | – | 8 | n/a, zero base (+8) ◊ | – |
| 2025-06 | 1,030 | −0.96% | – | 300 | −6.25% | – | 10 | +25.00% (+2) | – |
| 2025-07 | 1,050 | +1.94% | – | 330 | +10.00% | – | 9 | −10.00% (−1) | – |
| 2025-08 | 1,020 | −2.86% | – | 325 | −1.52% | – | 10 | +11.11% (+1) | – |
| 2025-09 | 1,060 | +3.92% | – | 310 | −4.62% | – | blank | missing | – |
| 2025-10 | 1,080 | +1.89% | – | 300 | −3.23% | – | 11 | n/a (gap) | – |
| 2025-11 | 1,070 | −0.93% | – | 320 | +6.67% | – | 12 | +9.09% (+1) | – |
| 2025-12 | 1,200 | +12.15% ⚑ | – | 340 | +6.25% | – | 13 | +8.33% (+1) | – |
| 2026-01 | 1,040 | −13.33% ⚑ | +4.00% | 300 | −11.76% | 0.00% | 10 | −23.08% (−3) | 0.00% |
| 2026-02 | 1,060 | +1.92% | +3.92% | 305 | +1.67% | −1.61% | 9 | −10.00% (−1) | 0.00% |
| 2026-03 | 1,090 | +2.83% | +10.10% | 290 | −4.92% | −1.69% | 10 | +11.11% (+1) | −9.09% (−1) |
| 2026-04 | 1,100 | +0.92% | +8.91% | 240 | −17.24% ◆ | −21.31% | 9 | −10.00% (−1) | n/a, zero base (+9) |
| 2026-05 | 1,120 | +1.82% | +7.69% | 300 | +25.00% ◆ | −6.25% | 32 | +255.56% (+23) ⚑ | +300.00% (+24) |
| 2026-06 | 1,110 | −0.89% | +7.77% | 310 | +3.33% | +3.33% | 11 | −65.63% (−21) ⚑ | +10.00% (+1) |

**Region-level growth**

| Measure | North | West | South |
|---|---|---|---|
| H1 2025 total (Jan–Jun) | 6,090 | 1,830 | 48 |
| H1 2026 total (Jan–Jun) | 6,520 | 1,745 | 81 |
| H1 YoY change | **+430 (+7.1%)** | **−85 (−4.6%)** | +33 (+68.8%), but 24 units come from May 2026 |
| Median MoM change | +1.92% | +1.67% | not meaningful (small base) |
| Typical monthly variation | ~1.6 pts | ~7.4 pts | ~1.5 units |
| Flags | 2 FLAG | 2 WATCH | 3 FLAG, 1 REVIEW |

---

## Observed patterns vs possible explanations

These are kept separate on purpose. The first list is what the data shows. The second is hypotheses that the data cannot confirm.

**Observed**
- North's Dec 2025 lift (+130 units) reverses in January (−160 units). January (1,040) is within the normal range and sits about 3% below November.
- North's YoY growth stays positive in every 2026 month and is higher in March–April than in January–February.
- West's April 2026 dip (240) is the lowest value in the file. May returns to 300 and June to 310.
- West's April move is about −2.5 robust sigma against its own history (z = −2.55), which is why it is WATCH and not FLAG.
- South's April 2025 value of zero falls between 11 and 8 units. South's May 2026 value (32) is roughly 3× its typical level and reverses to 11 the next month.
- South's H1 2026 total exceeds H1 2025 by 33 units, and 24 of those units come from May 2026.

**Possible explanations (not confirmed)**
- *North December spike:* seasonal holiday demand, a promotion, or stock pulled forward from January. A December 2024 comparison would test this, but the file has no 2024 data.
- *West April dip:* stockout, supply disruption, a store or channel closure, or a reporting cut-off. The May rebound fits a recorded delay that was partly caught up, but it does not confirm one.
- *South April 2025 zero:* a stockout, or a data gap coded as zero. Check with the source system.
- *South May 2026 spike:* a one-off bulk or B2B order, a one-off promotion, or a keying error (for example, a decimal shift). The June reversal to normal suggests a one-off event rather than a trend change.
- *South September 2025 blank:* a pipeline or extract gap. It is not a sales event.

---

## Limitations

- **Hand calculation, not script output.** The shell tool was unavailable, so all figures were calculated by hand. Re-run on the real file with a script before using any number. The hand-computed values were checked by re-reading, not by independent recalculation.
- **Short history.** 17 MoM changes per region is enough for median/MAD but thin for judging a rule. The rule uses the full history including the event being tested; this is acceptable for a first pass but should be revisited as data accumulates.
- **No prior-year data.** YoY covers only January–June 2026. Seasonality (for example, the December lift) cannot be separated from one-off effects.
- **Stale extract.** The data stops at June 2026. If the real extract should contain Jul–Nov 2026, growth figures for the latest months are missing.
- **South is too small for %.** Its results are reported in units. Any percentage figure for South, including the +256% and −66%, reflects small counts and should not be compared with North or West percentages.
- **Threshold choice.** A 3.5 cutoff is a common convention for robust z-scores, not a fact about this business. Lowering FLAG to 2.5 would promote West's April dip (z −2.55) and May rebound (z +3.15) to FLAG. North's March and August moves (z about −3.1) would not be added, because their −30-unit changes are below the 52.75-unit floor.
