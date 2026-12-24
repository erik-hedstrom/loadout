# Regional sales growth: MoM and YoY, with unusual-change flags

**Data:** `sample_monthly_sales.csv` (synthetic test data; 4 regions, Jan 2025 to Nov 2026)
**Script:** `analyze_growth.py` (standard library only)

> **Verification note:** Bash was unavailable in this session, so the script was not executed. Every number below was calculated by hand from the CSV, and the key z-scores were checked twice. To reproduce: `python analyze_growth.py sample_monthly_sales.csv output`.

## 1. Data checks (run before any growth calculation)

| Check | Result |
|---|---|
| Date coverage | 2025-01 to 2026-11, 23 months, same range for all 4 regions. Dec 2026 is not in the data (the latest complete month is Nov 2026). |
| Sales units | Whole, non-negative integers. Units are assumed to be physical units, not revenue. |
| Missing values | 1: South 2025-07 (blank cell). MoM for South Jul and Aug 2025 is therefore not computed. |
| Duplicate region-month records | 1: East 2026-03 appears twice with identical values (640). One copy is kept. |
| Zero values | 1: West 2025-02 = 0. This is a zero *result* (MoM −100%) and also a zero *baseline* for the following month (West 2025-03) and for YoY in 2026-02. |
| Missing rows | None. |
| Small baselines | West is below 50 units every month, so no West percentage is scored. |

## 2. Flagging rule

1. **Scope.** Score MoM only where the prior month exists, is non-zero, and is at least 50 units.
   - *Zero baseline:* the percentage is undefined. Report the absolute change only and mark it for review.
   - *Small baseline (<50 units):* show the percentage but do not score it. Small bases make percentages unstable.
2. **Each region's typical variation.** Centre = median of that region's scored MoM % changes. Scale = 1.4826 × MAD (median absolute deviation from that median). Using the median and MAD keeps the outliers from inflating the yardstick they are measured against.
3. **Robust z-score:** z = (MoM % − region median) / scale.
4. **Flag as "unusual"** when |z| ≥ 3 **and** |change| ≥ 25 units. The unit floor stops low-volume regions from flagging small moves.
5. **YoY** is reported for context and not flagged. It is scored the same way (≥50 base, zero-baseline handling).

Region parameters from the MoM distribution (22 scored changes for North and East, 20 for South):

| Region | Median MoM % | Scale (≈σ) % | Scored changes |
|---|---|---|---|
| North | +1.81 | 4.03 | 22 |
| South | +1.17 | 1.91 | 20 |
| East | +1.60 | 1.17 | 22 |

## 3. Comparison table: latest month (Nov 2026)

| Region | Oct 26 | Nov 26 | MoM abs | MoM % | Nov 25 | YoY abs | YoY % | Flag |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| North | 1,160 | 1,200 | +40 | +3.45 | 1,150 | +50 | +4.35 | none (z +0.4) |
| South | 1,150 | 930 | −220 | −19.13 | 900 | +30 | +3.33 | **unusual** (z −10.6) |
| East | 470 | 480 | +10 | +2.13 | 700 | −220 | −31.43 | none on MoM (z +0.5); **YoY decline** |
| West | 9 | 7 | −2 | −22.22 | 22 | −15 | −68.18 | not scored (small base) |

**Year-to-date (Jan to Nov) YoY**, with the same months in both years:

| Region | 2026 YTD | 2025 YTD | Abs | % |
|---|---:|---:|---:|---:|
| North | 12,180 | 11,520 | +660 | +5.73 |
| South | 9,100 | 8,305 | +795 | +9.57 (July excluded in both years: missing in 2025) |
| East | 6,858 | 6,955 | −97 | −1.39 |
| West | 128 | 134 | −6 | −4.48 (not scored: tiny base) |

## 4. Flagged region-months

| Region | Month | MoM % | MoM units | z | Flag |
|---|---|---:|---:|---:|---|
| North | 2026-01 | −20.00 | −260 | −5.4 | unusual |
| South | 2025-12 | +11.11 | +100 | +5.2 | unusual |
| South | 2026-01 | −15.00 | −150 | −8.5 | unusual |
| South | 2026-10 | +25.00 | +230 | +12.5 | unusual |
| South | 2026-11 | −19.13 | −220 | −10.6 | unusual |
| East | 2025-11 | +6.06 | +40 | +3.8 | unusual |
| East | 2025-12 | +8.57 | +60 | +5.9 | unusual |
| East | 2026-01 | −18.42 | −140 | −17.1 | unusual |
| East | 2026-10 | −31.88 | −220 | −28.5 | unusual |

**Suppressed by the unit floor:** East 2025-04 (−2.4%, z −3.4) and East 2025-08 (−2.3%, z −3.4). Both are −15 units.

**Borderline, not flagged:** North 2025-12 (+13.0%, z +2.8, +150 units).

**Not scored (small or zero baseline):**
- West, every month. Examples: 2025-02 −100% (12 to 0); 2025-03 undefined (0 baseline, +9 units); 2026-02 YoY undefined (0 baseline, +13 units); 2026-08 −80% (20 to 4).

## 5. Summary

**Observed patterns**

1. **December spike, January drop.** North, South, and East all rose in Dec 2025 (+13%, +11%, +9%) and fell in Jan 2026 (−20%, −15%, −18%). The January drops are flagged; the December rises are borderline or flagged.
2. **South: a one-month spike.** Oct 2026 rose +25% to 1,150, then fell −19% to 930 in Nov. The level is back in line with trend (+3.3% YoY).
3. **East: a sustained drop.** Oct 2026 fell 32% to 470 and stayed there in Nov (480). Nov is −31% YoY, and the YTD decline is small only because the drop began in Oct.
4. **North: the most stable region.** Median MoM +1.8%, with 2026 YTD +5.7% over 2025. Nov 2026 is not flagged.
5. **West: too small to judge by percentage.** The region runs at 4 to 22 units a month. Its YTD change is −6 units, but percentages swing by 50% or more on one unit.

**Possible explanations (not verified; the data cannot confirm them)**

- *December and January:* holiday demand followed by a post-holiday dip. There is only one December in the data, so this cannot be separated from a one-off. Check against 2024 data before treating it as seasonal.
- *South, Oct 2026 spike:* a one-off bulk order, a promotion, or a double-counted entry. A duplicate would show up as a spike that reverses, which is the pattern here. Check the source transactions.
- *East, Oct 2026 drop:* the most material finding. Possible causes include a store or outlet closure, loss of a channel or customer, a product being delisted, or a change in how sales are recorded. A recording change would also explain a sudden level shift. Confirm with the region's team before acting on it.
- *West:* small-number volatility, and the zero months may be genuine closures or missing reports.

**Recommended next steps:** Confirm the East Oct 2026 change first, since it is a persistent decline. Confirm whether the South Oct 2026 entry is a real order. Obtain Dec 2024 data to test whether the December pattern is seasonal.

## 6. Limitations

- With 20–22 MoM changes per region, the median and MAD are rough estimates. Treat z-scores as a ranking, not a probability.
- The rule does not adjust for seasonality. YoY is the better comparison where the data supports it, but there are no 2025 YoY comparisons for December.
- Thresholds (50-unit baseline, 25-unit floor, z ≥ 3) are judgment calls. They are constants at the top of `analyze_growth.py`.
- The data is synthetic, built to exercise each edge case: a blank cell, a duplicate, a zero, a small base, and several large moves.
