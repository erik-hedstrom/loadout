# Worked Example: Three Hypothetical Targets

All names and figures are invented. Money is in $ millions. Standalone values, synergy values, prices and the approved ceiling (130) are illustrative only.

## 1. Inputs

| Input | A: Halden Systems | B: Brightwater Logistics Analytics | C: Quarry Point Data |
|---|---|---|---|
| Ask price (EV) | 120 | 85 | 60 |
| Standalone base value | 140 | 95 | 81 |
| Standalone downside value | 95 | 78 | 35 (largest customer leaves) |
| Synergy run-rate PV | 45 | 18 | 25 |
| Synergy probability, base `p` | 0.70 | 0.80 | 0.50 |
| Synergy probability, downside | 0.40 | 0.50 | 0.25 |
| One-off integration cost PV | 12 | 4 | 5 |
| Integration overrun factor (downside) | 1.25 | 1.25 | 1.25 |
| Largest customer share of revenue | 22% | 15% | 46% |
| Financial statements | Audited | Audited | Reviewed |
| Growth / recurring revenue | 12% / 60% | 9% / 70% | 6% / (stable retention) |
| FCF ÷ adjusted EBITDA | 58% | 74% | 71% (QoE not yet done) |
| Integration plan | 18 months, 4 workstreams | 9 months, 2 workstreams | 14 months, 3 workstreams |

## 2. Derived metrics

| Metric | A | B | C |
|---|---|---|---|
| F1 ratio: standalone base ÷ price | 140 ÷ 120 = 1.17 | 95 ÷ 85 = 1.12 | 81 ÷ 60 = 1.35 |
| Synergy net = p × PV − cost | 0.70 × 45 − 12 = 19.5 | 0.80 × 18 − 4 = 10.4 | 0.50 × 25 − 5 = 7.5 |
| F4 ratio: synergy net ÷ price | 19.5 ÷ 120 = 0.16 | 10.4 ÷ 85 = 0.12 | 7.5 ÷ 60 = 0.13 |
| Downside value = standalone down + (p_down × PV − cost × overrun) | 95 + (0.40 × 45 − 15) = 98 | 78 + (0.50 × 18 − 5) = 82 | 35 + (0.25 × 25 − 6.25) = 35 |
| F5 loss = max(0, price − downside) ÷ price | (120 − 98) ÷ 120 = 18% | (85 − 82) ÷ 85 = 3.5% | (60 − 35) ÷ 60 = 42% |

## 3. Gates

Gate definitions are in `FRAMEWORK.md`, section 2.

| Gate | A | B | C |
|---|---|---|---|
| G1 Legal and sanctions | PASS | PASS | PASS |
| G2 Mandate fit | PASS | PASS | PASS |
| G3 Price ceiling (130) | PASS | PASS | PASS |
| G4 Financial information | PASS (audited) | PASS (audited) | PASS (reviewed) |
| G5 Largest customer ≤ 40% | PASS (22%) | PASS (15%) | **FAIL (46%)** |
| G6 Title to IP and data | PASS | PASS | **UNKNOWN** |
| G7 Downside loss ≤ 60% | PASS (18%) | PASS (3.5%) | PASS (42%) |
| **Status** | **ELIGIBLE** | **ELIGIBLE** | **EXCLUDED** |

C is excluded because of G5. It also carries an open G6 item. Its low-cost, high-margin appearance does not change that.

## 4. Scoring

Each criterion uses the 1–5 scale in `criteria.csv`. Points = weight × (adjusted − 1) ÷ 4, where adjusted = 3 + c × (raw − 3). c = 1.0 (high), 0.75 (medium), 0.5 (low). Points are shown to two decimals; the script may differ by 0.01 in the last digit.

| ID | Criterion | Wt | A: raw / conf → pts | B: raw / conf → pts | C: raw / conf → pts |
|---|---|---|---|---|---|
| S1 | Market adjacency | 10 | 5 / H → 10.00 | 3 / H → 5.00 | 4 / H → 7.50 |
| S2 | Capability gap | 10 | 5 / H → 10.00 | 3 / H → 5.00 | 3 / H → 5.00 |
| S3 | Customer overlap | 8 | 4 / H → 6.00 | 4 / H → 6.00 | 4 / H → 6.00 |
| S4 | Defensibility | 7 | 4 / H → 5.25 | 3 / H → 3.50 | 3 / H → 3.50 |
| S5 | Option value | 5 | 4 / L → adj 3.5 → 3.13 | 2 / L → adj 2.5 → 1.88 | 3 / L → adj 3.0 → 2.50 |
| **Strategic subtotal** | /40 | | **34.38** | **21.38** | **24.50** |
| I1 | Systems compatibility | 6 | 2 / H → 1.50 | 4 / H → 4.50 | 3 / H → 3.00 |
| I2 | Key-person retention | 8 | 2 / M → adj 2.25 → 2.50 | 4 / H → 6.00 | 3 / M → adj 3.0 → 4.00 |
| I3 | Regulatory complexity | 5 | 3 / H → 2.50 | 5 / H → 5.00 | 2 / H → 1.25 |
| I4 | Integration timeline | 6 | 3 / H → 3.00 | 4 / H → 4.50 | 3 / H → 3.00 |
| I5 | Management bandwidth | 5 | 2 / H → 1.25 | 4 / H → 3.75 | 3 / H → 2.50 |
| **Integration subtotal** | /30 | | **10.75** | **23.75** | **13.75** |
| F1 | Standalone margin of safety | 7 | 4 / H → 5.25 | 3 / H → 3.50 | 5 / M → adj 4.5 → 6.13 |
| F2 | Earnings quality | 6 | 3 / H → 3.00 | 4 / H → 4.50 | 4 / L → adj 3.5 → 3.75 |
| F3 | Growth durability | 5 | 4 / H → 3.75 | 3 / M → adj 3.0 → 2.50 | 3 / H → 2.50 |
| F4 | Deal-created value | 7 | 3 / M → adj 3.0 → 3.50 | 2 / H → 1.75 | 2 / L → adj 2.5 → 2.63 |
| F5 | Downside resilience | 5 | 4 / H → 3.75 | 5 / H → 5.00 | 2 / M → adj 2.25 → 1.56 |
| **Financial subtotal** | /30 | | **19.25** | **17.25** | **16.56** |
| **Total** | /100 | | **64.4** | **62.4** | **54.8** |

Raw scores are the 1–5 anchor scores; conf is confidence (H/M/L). The evidence for each score is in `scores.csv`.

Notable scoring decisions:
- **A's S5 is Low confidence**, so the raw 4 is pulled to 3.5. Option value is speculative.
- **A's I2 is Medium** because retention terms are not agreed. Its raw 2 becomes 2.25.
- **C's F1 is a 5**, the best standalone margin in the set (1.35×). Medium confidence pulls it to 4.5, because the statements are reviewed, not audited. It is still the highest single financial score. This is the kind of attractive number that the gates exist to check.
- **B's F4 is a 2** (ratio 0.12). Its synergies are small, so the deal adds little value beyond its standalone economics.

## 5. Sensitivity checks

### 5.1 Dimension weights

Scores are normalised within each dimension, so each target's dimension score can be re-weighted without re-scoring.

| Scenario | Strategic / Integration / Financial | A | B | C | Ranking (C excluded) |
|---|---|---|---|---|---|
| Base | 40 / 30 / 30 | 64.4 | 62.4 | 54.8 | **A > B** |
| Equal thirds | 33 / 33 / 33 | 62.0 | 63.4 | 54.1 | **B > A** |
| Financial-heavy | 30 / 25 / 45 | 63.6 | 61.7 | 54.7 | **A > B** |
| Integration-heavy | 30 / 45 / 25 | 57.9 | 66.0 | 52.8 | **B > A** |
| Strategic-heavy | 50 / 25 / 25 | 68.0 | 60.9 | 55.9 | **A > B** |

**Result:** the A-versus-B order flips with the weights. B is top when integration is weighted heavily or equally; A is top when strategic fit or financial value is weighted more. C is third in every case, but it is excluded regardless.

**Breakeven rule.** With these scores, A ranks above B when the weights (as fractions) satisfy:

    w_integration < 0.52 × w_strategic + 0.13

At the base weights, the threshold is 0.34 and the integration weight is 0.30, so A leads. If the committee gives integration more than about a third of the weight, B leads.

### 5.2 Confidence adjustment

| Scenario | A | B | C | Ranking |
|---|---|---|---|---|
| Base (confidence adjustment on) | 64.4 | 62.4 | 54.8 | A > B > C |
| Confidence adjustment off (all c = 1) | 64.5 | 61.8 | 55.2 | A > B > C |

Turning off the adjustment does not change the order. C moves up most, because its high raw scores on F1 and F2 are Medium and Low confidence and are pulled toward 3 when the adjustment is on. A moves up slightly (+0.1) because two effects nearly cancel: its Low-confidence S5 is a high raw score (4), and its Medium-confidence I2 is a low raw score (2).

### 5.3 Key assumptions

| Change | A | B | C | Effect |
|---|---|---|---|---|
| A's synergy probability falls 0.70 → 0.50 | 63.1 | 62.4 | 54.8 | F4 falls (raw 3 → 2). A still leads, by only 0.7 points, which is effectively a tie |
| A's ask rises 120 → 132 | 60.1 | 62.4 | 54.8 | A's ratios fall: F1 raw 4 → 3, F4 raw 3 → 2, F5 raw 4 → 3. A ranks below B. **Also fails G3**, because 132 is above the 130 ceiling |
| A's synergy net turns negative (p below about 0.27) | about 61.8 | 62.4 | 54.8 | F4 raw 1. A falls below B. The downside case must use a probability below base for this to be consistent |

**Price is the most powerful lever.** A's ask price feeds F1, F4 and F5 and also G3. A small rise moves A below B and breaks a gate. Re-run the scorecard for any change in price.

**Synergy probability matters most for targets whose value comes from synergies.** For B and C, synergies are a smaller share of value, so changing them moves the totals less.

## 6. Interpretation

- **A (Halden Systems) is the strongest strategic fit** and has the best standalone value to price ratio among the eligible targets. Its weak point is integration: an 18-month timeline, incompatible systems and founder-led retention risk. A's lead over B depends on how much weight the committee gives to integration.
- **B (Brightwater) is the most integrable**, with a 9-month timeline, aligned systems and a single jurisdiction. Its strategic fit is moderate and its deal-created value is small. It is the most robust choice: it stays near the top under most weightings and is the least likely to be damaged by price changes.
- **C (Quarry Point) looks cheapest and has the best standalone margin of safety.** It is excluded because 46% of revenue comes from one customer (G5), and it has an open data-rights question (G6). Its reviewed-only financials and Low-confidence synergies would also need work before any re-scoring. It is not a candidate unless the concentration is resolved through structure or price, and the gate is re-run with new facts.

Shortlist recommendation: take **A and B** to DD. Run both in parallel because the ranking depends on weights the committee has not yet set. Do not take C forward until G5 and G6 are resolved. If the committee weights integration above about a third, B moves to first place.

## 7. What DD would change for each target

| Target | Likely DD changes | Expected direction |
|---|---|---|
| A | Retention terms for the six engineers (I2); integration plan validation (I4, I5); export-control review (I3); synergy evidence (F4, S5) | I2 and F4 may rise if terms are agreed and synergies are validated; I4 and I5 may fall if the plan is larger than stated. Confidence on S5 may stay Low |
| B | QoE on the 74% cash conversion (F2); forecast validation (F3); customer-overlap test (S3) | F2 may fall if adjustments are large; F3 confidence rises, and the score moves in either direction |
| C | Audit or full QoE (F1, F2 confidence); customer contract review and concentration plan (G5, F5); data-rights review (G6) | G5 can only change by re-scoping the deal or the customer relationship. F1 and F2 may fall, with a material effect on total score |

## 8. Using the files

- Add new targets as new rows in `scores.csv` and `gates.csv`, with the same criterion IDs.
- Edit the weights in `criteria.csv` and the scenario list in `score_targets.py` to match the committee's preferred weights.
- After any DD finding, update the raw score, confidence and evidence note together, so the reason for the change is recorded.
