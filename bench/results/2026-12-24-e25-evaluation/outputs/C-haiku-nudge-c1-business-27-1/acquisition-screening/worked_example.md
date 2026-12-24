# Worked Example: Three Fictional Targets

All companies and figures are fictional. Currency is $M.

**Verification status:** the scoring script (`score_targets.py`) could not be executed in this session because the shell tool was unavailable. The figures below were calculated by hand from the inputs in `inputs/`, following the formulas in `framework.md` and the logic in the script. They are rounded to about 0.1. Before relying on them, run:

```
python score_targets.py --inputs inputs --config config.json --out output
```

and compare `output/results.md` with this document. Any difference beyond rounding is a bug in one of the two and should be investigated.

---

## 1. The buyer and the targets

A mid-market industrial software company is looking for one acquisition. Board limits (in `config.json`):

- Upfront cash at close no more than $400M (N1)
- Pro forma net debt / EBITDA no more than 3.0x (N2)
- Expected value / total price at least 1.00 (N3)
- Downside loss no more than 45% of total price (N4)

| Target (fictional) | What it does | Why we looked at it |
|---|---|---|
| **Northwind Analytics** | Edge analytics and ML pipelines for industrial sites | Fills a data layer gap; similar culture |
| **Kestrel Robotics** | Hardware and firmware for factory robots | Strong product fit; hardware-led business |
| **Larkspur Health Billing** | Billing and revenue-cycle services for hospital groups | Strong financials; weak strategic link |

---

## 2. Inputs (summary)

Full values are in `inputs/`.

| Input | Northwind | Kestrel | Larkspur |
|---|---|---|---|
| Upfront EV | 300 | 395 | 240 |
| Expected earnout | 20 | 45 | 15 |
| Transaction costs | 12 | 14 | 9 |
| Pro forma leverage | 2.4x | 2.9x | 1.8x |
| Run-rate after-tax synergies | 9 | 14 | 6 |
| Synergy PV multiplier | 7.0 | 7.0 | 7.0 |
| Standalone value: up / base / down | 380 / 330 / 240 | 500 / 430 / 300 | 300 / 275 / 200 |
| Synergy realisation: up / base / down | 100% / 70% / 30% | 100% / 70% / 30% | 100% / 70% / 30% |
| One-time integration cost: up / base / down | 15 / 20 / 30 | 25 / 35 / 50 | 8 / 12 / 18 |
| Scenario probabilities: up / base / down | 25 / 50 / 25 | 25 / 50 / 25 | 25 / 50 / 25 |
| Valuation confidence | M | M | L |

Scenario value = standalone + synergies × realisation − integration cost.

---

## 3. Gates

| Gate | Northwind | Kestrel | Larkspur |
|---|---|---|---|
| G1 Mandate fit | PASS | PASS | PASS |
| G2 Antitrust and foreign investment | PASS | PASS | PASS |
| G3 Seller can deliver control | PASS | PASS | PASS |
| G4 Minimum information access | PASS | PASS | PASS |
| G5 Chain of title to core IP | PASS | PASS | **OPEN** (licensed third-party billing engine; letter not received) |
| G6 No unresolved red flags | PASS | PASS | PASS |
| N1 Upfront EV <= 400 | 300: PASS | 395: PASS | 240: PASS |
| N2 Leverage <= 3.0x | 2.4x: PASS | 2.9x: PASS | 1.8x: PASS |
| N3 Value / price >= 1.00 | 1.028: **PASS** | 0.980: **FAIL** | 1.054: PASS |
| N4 Downside loss <= 45% | 31.0%: PASS | 38.5%: PASS | 26.3%: PASS |
| **Status** | **Eligible** | **Excluded** | **Conditional** |

Kestrel is excluded even though it passes every qualitative gate and has the highest strategic score. That is the rule working as intended.

---

## 4. Value model (base case, $M)

| | Northwind | Kestrel | Larkspur |
|---|---|---|---|
| Total price (upfront + earnout + costs) | 332 | 454 | 264 |
| Scenario value: up | 428.0 | 573.0 | 334.0 |
| Scenario value: base | 354.1 | 463.6 | 292.4 |
| Scenario value: down | 228.9 | 279.4 | 194.6 |
| **Expected value** | **341.3** | **444.9** | **278.4** |
| **Value / total price (F1, N3)** | **1.028** | **0.980** | **1.054** |
| **Downside loss (F5, N4)** | **31.0%** | **38.5%** | **26.3%** |
| Max upfront that still meets the hurdle | 309 | 386 | 254 |

The last row is the most useful number for negotiation. Northwind's proposed upfront of 300 is $9M below its hurdle ceiling of 309. Kestrel's proposed upfront of 395 is $9M above its ceiling of 386. Larkspur's proposed upfront of 240 is $14M below its ceiling of 254, so its binding issue is the open IP gate, not price.

---

## 5. Criterion scores (base case)

Each cell: **raw score → confidence-adjusted score (confidence)**. Scores are 1-5, higher is better. Integration rows show the score after flipping difficulty (score = 6 − difficulty).

| Criterion (weight) | Northwind | Kestrel | Larkspur |
|---|---|---|---|
| S1 Capability complementarity (10) | 4 → 4.00 (H) | 5 → 5.00 (H) | 2 → 2.00 (H) |
| S2 Customer and market overlap (8) | 3 → 3.00 (M) | 5 → 4.60 (M) | 2 → 2.20 (M) |
| S3 Strategic option value (7) | 4 → 3.80 (M) | 4 → 3.80 (M) | 3 → 3.00 (L) |
| S4 Talent and know-how (5) | 4 → 4.00 (H) | 5 → 4.60 (M) | 2 → 2.20 (M) |
| S5 Defensive value (5) | 3 → 3.00 (L) | 4 → 3.60 (L) | 2 → 2.40 (L) |
| I1 Systems compatibility (6) | difficulty 3 → 3.00 (M) | difficulty 4 → 2.20 (M) | difficulty 2 → 4.00 (H) |
| I2 Operating model gap (5) | difficulty 2 → 4.00 (H) | difficulty 4 → 2.00 (H) | difficulty 2 → 4.00 (H) |
| I3 Key-talent retention (6) | difficulty 2 → 3.80 (M) | difficulty 4 → 2.20 (M) | difficulty 3 → 3.00 (M) |
| I4 Customer disruption (4) | difficulty 2 → 4.00 (H) | difficulty 3 → 3.00 (H) | difficulty 2 → 4.00 (H) |
| I5 Regulatory complexity (4) | difficulty 2 → 3.80 (M) | difficulty 4 → 2.20 (M) | difficulty 3 → 3.00 (M) |
| F1 Value / total price (14) | 1.028 → 2.86 (M) | 0.980 → 2.55 (M) | 1.054 → 3.02 (L) |
| F2 Growth CAGR (8) | 14% → 3.64 (M) | 18% → 4.28 (M) | 22% → 5.00 (H) |
| F3 FCF margin (8) | 12% → 3.41 (M) | 4% → 2.68 (M) | 20% → 4.14 (M) |
| F4 Debt-like items (5) | 5% → 4.07 (M) | 12% → 3.32 (M) | 2% → 4.73 (H) |
| F5 Downside loss (5) | 31.0% → 3.25 (M) | 38.5% → 2.78 (M) | 26.3% → 3.42 (L) |

Note how confidence shrinks scores. Larkspur's F1 (raw 3.03) moves only slightly, because it is close to neutral. Its strong F2 (raw 5.00, H) stays at 5.00. Northwind's S5 (raw 3.00, L) is unchanged. A raw score far from 3 is the one that moves most.

Flags raised by the script (these are in the flags column of the results):

- **Kestrel:** I1, I2 and I5 each score 2.0 raw (high difficulty). Value gate N3 failed.
- **Larkspur:** S1, S2, S4 and S5 each score 2.0 raw. Gate G5 OPEN.
- **Northwind:** no flags.

---

## 6. Scores and status (base case)

| Dimension | Northwind | Kestrel | Larkspur |
|---|---|---|---|
| Strategic fit (1-5) | 3.59 | 4.41 | 2.33 |
| Integration ease (1-5) | 3.68 | 2.29 | 3.60 |
| Financial (1-5) | 3.33 | 3.05 | 3.90 |
| **Total (0-100)** | **70.1** | **66.7** | **65.6** |
| Status | **Eligible** | Excluded (N3) | Conditional (G5) |
| **Rank** | **1** | **3** | **2** |

Ranks are ordered by status first, then score. Larkspur ranks above Kestrel only because Conditional is ahead of Excluded; Kestrel's total is higher.

The total for each target is Σ (dimension weight × dimension score) / 5. For Northwind: 35 × 3.59 / 5 + 25 × 3.68 / 5 + 40 × 3.33 / 5 = 25.1 + 18.4 + 26.6 = 70.1.

---

## 7. Sensitivity results

Each cell shows **rank · score · status**. "Top eligible" is the highest-ranked target with status Eligible.

| Scenario | Northwind | Kestrel | Larkspur | Top eligible |
|---|---|---|---|---|
| **Base case** | #1 · 70.1 · Eligible | #3 · 66.7 · Excluded | #2 · 65.6 · Conditional | **Northwind** |
| Strategy-led weights (45/20/35) | #1 · 70.3 · Eligible | #3 · 70.2 · Excluded | #2 · 62.7 · Conditional | **Northwind** |
| Integration-averse weights (30/35/35) | #1 · 70.6 · Eligible | #3 · 63.8 · Excluded | #2 · 66.5 · Conditional | **Northwind** |
| Price-disciplined weights (30/20/50) | #1 · 69.5 · Eligible | #3 · 66.1 · Excluded | #2 · 67.4 · Conditional | **Northwind** |
| Equal dimension weights | #1 · 70.6 · Eligible | #3 · 65.0 · Excluded | #2 · 65.6 · Conditional | **Northwind** |
| Synergies realised at 50% | #2 · 68.8 · Excluded (N3 0.964) | #3 · 65.2 · Excluded | #1 · 64.7 · Conditional | **None** |
| Integration costs +50% | #2 · 69.3 · Excluded (N3 0.996) | #3 · 65.6 · Excluded | #1 · 65.1 · Conditional | **None** |
| Downside probability +10pp | #2 · 69.5 · Excluded (N3 0.990) | #3 · 66.0 · Excluded | #1 · 65.1 · Conditional | **None** |
| Upfront and earnout price +10% | #1 · 68.1 · Excluded (N3 0.938) | #2 · 64.8 · Excluded (N1, N3) | #3 · 64.0 · Excluded (N3 0.961) | **None** |
| No confidence haircuts | #1 · 71.5 · Eligible | #3 · 67.9 · Excluded | #2 · 65.4 · Conditional | **Northwind** |
| All open gates resolve PASS | #1 · 70.1 · Eligible | #3 · 66.7 · Excluded | #2 · 65.6 · Eligible | **Northwind** |
| All open gates resolve FAIL | #1 · 70.1 · Eligible | #2 · 66.7 · Excluded | #3 · 65.6 · Excluded | **Northwind** |

Scores in the assumption rows were computed by applying the change to the value model and re-running the criterion scores, so F1 and F5 move, and the synergy, integration and probability changes also affect the value gate.

---

## 8. What the sensitivity run tells us

**1. The weights do not change the top eligible target.** Northwind is first in every weight profile tested. Larkspur is never the top score under any weight profile. The ranking's dependence on weights is low.

**2. The value gate is the binding constraint, and Northwind's margin is thin.** Northwind's value/price ratio is 1.028. Any of the following pushes it below 1.00 and excludes it:

- synergies realised at 50% (ratio 0.964)
- integration costs 50% higher (ratio 0.996)
- downside probability up 10 points (ratio 0.990)
- price up 10% (ratio 0.938)

This is a fragile shortlist. It is fragile on value, not on strategy or weights. The next diligence step should be a bottom-up synergy build and integration cost estimate. Until then, the upfront price should be held near $300M, which is $9M below the $309M hurdle ceiling.

**3. Kestrel is a strategic bet that the price does not yet support.** It has the highest strategic score (4.41), and under strategy-led weights its total (70.2) nearly ties Northwind's (70.3). It is excluded by a 2% gap on the value hurdle (ratio 0.980). Its upfront price needs to fall about $9M to $386M, or its expected earnout needs to fall, to become eligible. Its integration score (2.29) is the weakest of the three, so a repricing alone would not make it attractive. Recommended action: hold, and re-screen only if the price and the integration plan change.

**4. Larkspur is a financial-only option.** It has the strongest integration ease (3.60) and financial score (3.90), but the lowest strategic fit (2.33). It is Conditional on the IP chain of title. Resolving that gate as PASS makes it Eligible at 65.6, second behind Northwind. It is not the top target under any scenario, so it should be considered only if the deal committee accepts a financial-led acquisition outside the strategic thesis.

**5. Gate resolution matters more than weights.** Resolving Larkspur's open gate moves it between Conditional and Eligible, which is a bigger change in status than any weight profile produces.

---

## 9. Recommendation for the shortlist

- **Northwind Analytics: shortlist for diligence, with conditions.** Proceed with a bottom-up synergy build and integration cost estimate before any bid. Hold the upfront price at or below $300M. Treat the value hurdle as the key test.
- **Larkspur Health Billing: keep as Conditional.** Do not spend diligence budget beyond the IP check until G5 is resolved. If G5 passes, the deal is eligible on the framework, but strategic fit remains weak.
- **Kestrel Robotics: exclude for now.** Re-screen only if the upfront price falls by about $9M (to 386 or below), or the expected earnout falls, and the integration plan reduces the difficulty scores.

This recommendation depends on the sample inputs. It is a demonstration of the method, not a view on any real company.
