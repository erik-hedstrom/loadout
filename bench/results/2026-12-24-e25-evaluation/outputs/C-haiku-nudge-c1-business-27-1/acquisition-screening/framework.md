# Acquisition Target Screening Framework

A shortlisting method for ranking potential targets by strategic fit, integration difficulty and financial attractiveness. It is built for the initial shortlist, when information is thin and the goal is to decide which targets deserve deeper diligence, not to price a deal.

All numbers in the sample files are hypothetical.

---

## 0. How the pieces fit

| Stage | Question it answers | Output |
|---|---|---|
| 1. Gates | Can we do this deal at all? | PASS / OPEN / FAIL per gate |
| 2. Value model | What is it worth to us, risk-adjusted, against what we pay? | Expected value, value/price, downside loss |
| 3. Weighted score | Among targets that clear gates, which are most attractive? | 0-100 total, 3 dimension scores |
| 4. Sensitivity | Does the answer survive different priorities and assumptions? | Ranking under each scenario |
| 5. Shortlist | Which targets go to deeper diligence? | Eligible / Conditional / Excluded |

Gates come before scores. A target with a FAIL is excluded however high its score. A target with an OPEN gate is Conditional: it can be discussed and diligenced, but it cannot be shortlisted until the open item is resolved.

**Files in this folder**

| File | Purpose |
|---|---|
| `framework.md` | This document |
| `worked_example.md` | Three fictional targets, hand-checked figures, and sensitivity results |
| `config.json` | Weights, scoring anchors, gate thresholds, confidence factors, sensitivity scenarios |
| `inputs/gates.csv` | Qualitative gate results (one row per target) |
| `inputs/valuation.csv` | Price, scenario values, probabilities, synergy and integration inputs |
| `inputs/criteria.csv` | Raw criterion scores with confidence and evidence (long format) |
| `score_targets.py` | Standard-library Python that applies the rules and writes results |
| `output/` | Created when the script runs: `results.md` and `criterion_scores.csv`. Not yet generated (see worked_example.md for verification status) |

To reuse: copy `inputs/`, replace the three CSVs, and run `python score_targets.py`. The script refuses to score when a criterion row is missing, a score is out of range, or a confidence code is invalid. This is deliberate: a missing score should block the ranking, not silently default.

---

## 1. Screening gates (nonnegotiable)

Gates are yes/no tests set by the buyer's board or deal committee **before** any target is scored. They are not weighted, so no score can offset them.

### 1a. Qualitative gates

Each gate is recorded as **PASS**, **FAIL** or **OPEN**. OPEN means not yet known. It is not a pass.

| Gate | PASS means | FAIL means | OPEN means |
|---|---|---|---|
| G1 Mandate fit | Sector, geography, size and business model are within the approved mandate | Outside mandate, or needs a board exception | Mandate boundary not yet tested |
| G2 Antitrust and foreign-investment path | Counsel sees no blocking review, or a clear approval path with known timing | Likely prohibition, or a condition we would refuse | Counsel has not reviewed |
| G3 Seller can deliver control | Founders and holders with enough stake have signed, or drag-along exists | No route to majority or 100% control on acceptable terms | Cap table or shareholder agreements not seen |
| G4 Minimum information access | Reviewed or audited financials and a data room at least at stage 2 | Seller refuses financial access, or financials are unreliable | Access requested but not granted |
| G5 Chain of title to core IP | Assignments are in place for the code, models and data the business depends on | Core IP is licensed on terms that block the deal plan, or is unowned | Chain-of-title review incomplete |
| G6 No unresolved red flags | No material litigation, sanctions exposure or compliance failure that we cannot price or ring-fence | An unpriceable exposure (sanctions, fraud indicators, material pending litigation) | Searches or disclosure incomplete |

### 1b. Numeric gates

Thresholds are set in `config.json` under `buyer_limits`. They are computed from inputs, so they move automatically in sensitivity runs.

| Gate | Test | Sample threshold | Why it is nonnegotiable |
|---|---|---|---|
| N1 Budget | Upfront cash at close <= maximum | $400M | Financing capacity and board authority |
| N2 Leverage | Pro forma net debt / EBITDA <= maximum | 3.0x | Covenant and rating protection |
| N3 Value hurdle | Expected value / total price >= minimum | 1.00 | We should not pay more than the risk-adjusted value we expect to create |
| N4 Downside tolerance | Downside loss (price not recovered in downside case) <= maximum | 45% of price | Limits the capital that could be lost in a bad outcome |

**Total price** = upfront cash + expected earnout + transaction costs. Using total price, not headline EV, prevents an earnout from hiding the true cost.

### 1c. Gate rules

1. A single FAIL excludes the target. The status is "Excluded" and its score is shown only for reference.
2. Any OPEN with no FAIL makes the target "Conditional". It is not shortlisted until the open items are resolved.
3. Gate thresholds are set before scoring and are not moved after seeing the results. If a threshold must change, record who approved it and why.
4. Gates record facts. Do not mark a gate PASS on the strength of a high score.

---

## 2. Weighted criteria

### 2a. Dimension weights and rationale

| Dimension | Base weight | Why this weight |
|---|---|---|
| Financial attractiveness | 40 | Price discipline is the main protection for shareholders. This dimension is also the most exposed to optimistic inputs, so it carries the most weight and the strongest checks. |
| Strategic fit | 35 | Strategy is the reason to buy. It is also the easiest dimension to overrate, so it is scored on qualitative logic only and never on dollar synergies (see section 5). |
| Integration ease | 25 | Integration failure is a common cause of value loss, so it must count. Its weight is lower because the dollar cost of integration sits in the value model. This score covers the risks that are hard to cost. |

The weights are a starting point. Section 6 shows how the ranking changes under other weight profiles, which are defined in `config.json`.

### 2b. Criteria, measures and anchors

All criteria are converted to a **1-5 scale where 5 is always best**. Weights within each dimension sum to that dimension's total.

**Strategic fit (35 points)**

| ID | Criterion (weight) | Input | 1 | 3 | 5 |
|---|---|---|---|---|---|
| S1 | Capability complementarity (10) | Assessor score 1-5 | No overlap with roadmap | Useful capability we could build in about 2 years | Capability we cannot hire or build; proven in demo or code review |
| S2 | Customer and market overlap (8) | Assessor score 1-5 | No overlap or cross-sell path | 5-15% customer overlap with plausible cross-sell | Strong overlap and cross-sell demand confirmed by customer calls |
| S3 | Strategic option value (7) | Assessor score 1-5 | No new options | Opens one adjacent segment | Opens two or more segments, or a platform others depend on; option is credible |
| S4 | Talent and proprietary know-how (5) | Assessor score 1-5 | No distinctive team or IP | Good team; IP partly documented | Scarce talent or IP that is documented and hard to replicate |
| S5 | Defensive value vs competitors (5) | Assessor score 1-5 | No defensive effect | A rival would plausibly buy it | Blocks a named rival, with evidence (filings, customer or RFP activity) |

**Integration ease (25 points): direction matters**

Assessors enter **difficulty**, where **1 = least difficult** and **5 = most difficult**. The script converts it: **score = 6 − difficulty**. So a difficulty of 1 becomes a 5, and a difficulty of 5 becomes a 1. Lower integration difficulty always raises the score.

| ID | Criterion (weight) | Enter difficulty (1-5) | Difficulty 1 (score 5) | Difficulty 3 (score 3) | Difficulty 5 (score 1) |
|---|---|---|---|---|---|
| I1 | Systems and data compatibility (6) | 1-5 | Same stack; data mapping trivial | Middleware or partial migration, 6-12 months | Full re-platform or proprietary incompatible systems, over 18 months |
| I2 | Operating model and culture gap (5) | 1-5 | Similar size, model and pay | Known differences that leadership design can manage | Fundamentally different model with known conflict |
| I3 | Key-talent retention risk (6) | 1-5 | No retention plan needed | Some key people have offers; retention bonuses cover them | Critical people have competing offers or are unwilling to stay |
| I4 | Customer and contract disruption (4) | 1-5 | No consents or exclusivity issues | Some top contracts need consent or review | Material revenue at risk on change of control, or channel conflict |
| I5 | Regulatory and footprint complexity (4) | 1-5 | Same jurisdictions, no new licensing | One new jurisdiction or licence regime | Several regulated regimes, data residency or export controls needing structural change |

**Financial attractiveness (40 points)**

Measured criteria use linear anchors: the **worst** value scores 1 and the **best** scores 5, clipped at both ends.

| ID | Criterion (weight) | Measure | Worst (score 1) | Best (score 5) | Source |
|---|---|---|---|---|---|
| F1 | Risk-adjusted value vs total price (14) | Expected value / total price | 0.80 | 1.30 | Value model |
| F2 | Growth quality (8) | 3-year organic revenue CAGR, audited | 0% | 20% | Financial diligence |
| F3 | Cash conversion (8) | Normalised FCF margin | -10% | 25% | Financial diligence |
| F4 | Debt-like items (5) | Debt-like items as % of EV (lower is better) | 30% | 0% | Price bridge |
| F5 | Downside loss severity (5) | Downside loss as % of total price | 60% | 10% | Value model |

Note on F1: a ratio of 1.00 (just clears the hurdle) scores about 2.6, not 3. That is intentional. A target that only just clears the hurdle should score below the midpoint.

---

## 3. Scoring scale and combination

1. **Raw score** for each criterion, 1-5 (5 = best). Difficulty is flipped as above. Measured criteria are interpolated linearly.
2. **Confidence adjustment** (section 4): each raw score is pulled toward 3 according to how well it is evidenced.
3. **Dimension score** = weighted average of the adjusted criteria in that dimension. Range 1-5.
4. **Total score (0-100)** = Σ over dimensions of (dimension weight × dimension score) / 5.

Example: a dimension score of 4.0 on a 35-point dimension contributes 35 × 4.0 / 5 = 28.0. A perfect 5 on every criterion totals 100.

**Why 1-5 and not 1-10 or 0-100?** Assessor judgement is not precise enough to justify finer resolution. Five anchored levels are easier to defend, and anchors make disagreement between assessors visible.

---

## 4. Handling uncertain information

There are two different kinds of uncertainty. Keep them apart. Each has one home.

| Kind | Example | Where it goes |
|---|---|---|
| **Business uncertainty**: the future may differ from the plan | Growth could slow; a synergy could fail; a customer could leave | Scenario values and probabilities (section 5) |
| **Information uncertainty**: we may not know the facts yet | QoE not finished; IP chain of title unverified; synergy estimate is a management claim | Confidence rating, and gates G4 and G5 |

Putting the same uncertainty in both places double-counts it. For example, do not reduce the base-case growth in the value model because the financials are unaudited, and then also shrink the growth score for low confidence. Choose the home that matches the nature of the uncertainty.

### 4a. Confidence ratings

| Code | Meaning | Examples |
|---|---|---|
| **H** High | Verified by an independent source or a test | Audited accounts; code reviewed by our engineers; signed contracts |
| **M** Medium | Provided by the target or management and partly checked | Management accounts reconciled to bank data; customer list matched to our CRM |
| **L** Low | Assertion or single source, unverified | Management's view of competitor interest; claimed synergy |

### 4b. Confidence adjustment

Each adjusted score is:

> adjusted = 3 + k × (raw − 3)

with k = 1.00 for H, 0.80 for M, and 0.60 for L (set in `config.json`).

- Unverified high scores are pulled down, and unverified low scores are pulled up. Both are shrunk toward neutral.
- A verified score keeps its full weight.
- The script can run with all k = 1.00 ("No confidence haircuts"). The gap between that run and the base case shows how much the ranking depends on unverified claims.

**Caution:** shrinkage is symmetric. It pulls an unverified "great" toward the middle, and it also pulls an unverified "terrible" toward the middle. Bad news that is unverified should be caught by a gate, not left to shrinkage. If a claimed red flag is unverified, mark the gate OPEN.

### 4c. What confidence does not do

- It does not change the value model. Scenario probabilities describe business outcomes, not information quality.
- It does not replace gates. A target with many L ratings is not excluded by score alone. Its gates are the place to check whether it is disqualified.

---

## 5. Price, synergies, integration costs and downside: one home each

### 5a. Value model

For each target, with scenarios up, base and down:

- **Scenario value** = standalone value + (run-rate after-tax synergies × PV multiplier × realisation factor) − one-time integration cost
- **Expected value** = Σ probability × scenario value
- **Total price** = upfront cash + expected earnout + transaction costs
- **Value / price** (F1, N3) = expected value / total price
- **Downside loss** (F5, N4) = max(0, (total price − downside value) / total price)

Realisation factors (sample): up 100%, base 70%, down 30%. Probabilities (sample): 25 / 50 / 25.

### 5b. Where each item lives

| Item | Counted in | Must NOT also appear in |
|---|---|---|
| Purchase price (upfront, earnout, costs) | F1 denominator; N1 (upfront only) | Any other criterion |
| Standalone value | Scenario values (F1, N3, F5, N4) | Financial growth score, which uses history only |
| Dollar synergies | Scenario values, via PV × realisation | Strategic fit. S1-S5 score the logic, not the dollar amount |
| Integration one-time cost | Scenario values | Integration ease. I1-I5 score the difficulty and risk, not the cost |
| Growth | F2: historical, audited CAGR; forecast growth only in scenario values | Both F2 and the forecast should not reward the same growth twice. F2 uses evidence to date, forecast uses plan |
| Downside | F5: depth of the downside loss; N4: hard limit | The probability of the downside is already in expected value. F5 measures how deep the loss is, not how likely. This is a deliberate, bounded use of the same case |
| Information quality | Confidence ratings; gates G4, G5 | Scenario probabilities |
| Debt-like items | F4; also deducted in the price bridge | Standalone value, if it is already deducted there (check for this) |

### 5c. Double-counting checks

Before accepting a scorecard, check:

1. Does any S-criterion mention a dollar synergy or revenue uplift? If yes, move it out.
2. Does any I-criterion mention integration cost in dollars or months of cost? Cost belongs in the value model. Difficulty and risk stay in I.
3. Is the same uncertainty in both the scenario probabilities and a low confidence rating? If yes, choose one home.
4. Is any debt-like item deducted in the standalone value and also in the price bridge? Count it once.
5. Does F2 (history) reward the same growth that the base case assumes? Base-case growth should be plausible relative to history, not an extrapolation of the best year.

---

## 6. Sensitivity checks

The script runs these automatically (scenarios are set in `config.json`).

**Weight profiles**

| Profile | Strategic / Integration / Financial | Question it tests |
|---|---|---|
| Base | 35 / 25 / 40 | Default |
| Strategy-led | 45 / 20 / 35 | Would we prefer a strategic bet? |
| Integration-averse | 30 / 35 / 35 | Would we prefer an easier deal? |
| Price-disciplined | 30 / 20 / 50 | Would we prefer the cheapest value? |
| Equal | 33 / 33 / 34 | Are the weights doing the work? |

**Assumption shocks**

| Scenario | What changes |
|---|---|
| Synergies at 50% | All synergy realisation halved |
| Integration costs +50% | One-time integration costs up 50% |
| Downside probability +10pp | Base probability moves to downside |
| Price +10% | Upfront cash and earnout up 10% |
| No confidence haircuts | All k = 1.00 |

**Gate resolution**

| Scenario | What changes |
|---|---|
| All open gates resolve PASS | Conditional targets become Eligible |
| All open gates resolve FAIL | Conditional targets become Excluded |

### How to read the results

1. **Robust shortlist:** the same top eligible target across all weight profiles and assumption shocks. The shortlisting decision is stable.
2. **Fragile shortlist:** the top eligible target changes under one plausible shock. Find out more about that assumption before diligence spend. This is the most useful output of the sensitivity run.
3. **Boundary crossings:** a target moving between Eligible, Conditional and Excluded matters more than a rank swap inside one status.
4. **Weight-only changes:** if a target wins only under one weight profile, treat that as a priority question for the deal committee, not a scoring error.
5. **Breakevens:** the script reports "max upfront at hurdle" for each target. This is the most important number for negotiation: the largest cash price that still meets the value hurdle.

Do not use weights to rescue a target. If a target only ranks well under one weight profile, say so explicitly in the shortlist paper.

---

## 7. How deeper diligence changes the ranking

Diligence can change a ranking in three ways: by resolving a gate (the largest effect), by changing an input value, or by changing a confidence rating (which changes how far a score is shrunk). Use the table below to plan which workstream moves which score.

| Diligence workstream | Gates affected | Criteria and inputs affected | Typical direction of change |
|---|---|---|---|
| Counsel: antitrust and foreign-investment review | G2 | None directly | Can turn OPEN into FAIL. Timing can also affect value |
| Counsel: IP chain-of-title review | G5 | S4 confidence | OPEN to PASS or FAIL. A FAIL is often the most decisive outcome |
| Corporate and cap table review | G3 | None directly | Can make a deal impossible or add cost |
| Quality of earnings (QoE) | G4 | F2, F3, F4 values; valuation confidence; base-case value | Normalised EBITDA often falls. Can move value/price below 1.00 |
| Customer calls and cohort analysis | None | S2 and I4 scores; F2 confidence | Can raise or lower overlap scores. Often reveals churn that the data room hides |
| Technical and architecture review | None | I1 and S1 scores; confidence on both | Typically moves I1 to a higher difficulty than management claims |
| Talent and retention assessment | None | I2, I3, S4 scores | Often reveals more flight risk than the plan assumes |
| Bottom-up synergy build | None | Run-rate synergies, realisation factors, scenario values | Usually lower than top-down estimates. Watch the N3 ratio |
| Integration planning and cost estimate | None | One-time integration cost in each scenario | Often higher than first estimate. Costs are usually understated by 20-50% |
| Regulatory and licensing review | G6 (if red flags); I5 | I5 score | Can add a new jurisdiction or licence regime |
| Price bridge and net debt analysis | None | F4; total price | Debt-like items and working capital adjustments can add a large amount to price |

**Rules for re-scoring after diligence**

1. Record every changed input with its source document and the date.
2. Change confidence ratings when evidence arrives. Do not change raw scores to match a desired outcome.
3. Re-run the script with versioned inputs. Keep the previous version for comparison.
4. Do not move a gate to PASS without the evidence that supports it, and record who verified it.
5. Expect the largest ranking changes when an OPEN gate resolves. Score changes alone usually move ranks less than gates do.

---

## 8. Information to gather before treating a target as a serious candidate

Use this list as a precondition for moving a target from the shortlist into the diligence budget. Each item should have a named owner and a date.

**Gates (must be resolved before shortlisting)**

- [ ] Mandate check against the approved investment criteria, with the board exception route if needed (G1)
- [ ] Antitrust and foreign-investment view from counsel, including timing (G2)
- [ ] Cap table, shareholder agreements and drag-along or tag-along terms; seller's authority to sign (G3)
- [ ] Reviewed or audited financials (three years) and a data room access letter (G4)
- [ ] Chain-of-title confirmation for core code, models, patents and data, including third-party licences (G5)
- [ ] Litigation search, sanctions and export screening, compliance history, and any regulator correspondence (G6)

**Financial inputs (needed for F1 to F5 and the value model)**

- [ ] Three years of audited accounts and the latest management accounts
- [ ] Quality of earnings report, or at least a normalisation schedule (add-backs, founder costs, one-offs)
- [ ] Revenue by customer, cohort retention and concentration (top 10 customers' share)
- [ ] Net debt and debt-like items schedule: deferred revenue, customer deposits, warranty reserves, leases, unpaid tax
- [ ] Working capital history and a normal level for the price mechanism
- [ ] Management forecast with its assumptions, plus our own base, upside and downside cases with probabilities
- [ ] Price expectation from the seller and any earnout terms

**Strategic and synergy inputs (needed for S1 to S5 and the synergy estimate)**

- [ ] Product or technical demonstration reviewed by our own engineers
- [ ] Customer overlap analysis against our CRM, and a sample of customer calls
- [ ] Bottom-up synergy build by line (revenue, cost, capital) with owners and timing
- [ ] Evidence for any defensive claim: rival interest, lost bids, customer switching

**Integration inputs (needed for I1 to I5 and the integration cost)**

- [ ] Systems inventory and an architecture review of both sides
- [ ] Organisation chart, key-person list, compensation bands, and retention exposure
- [ ] Customer contracts with change-of-control, assignment and exclusivity terms
- [ ] Regulatory map: licences, data residency, export controls, and any sector regulator
- [ ] One-time integration cost estimate by workstream, with contingency

**Risk**

- [ ] Downside case built with the same rigour as the base case, and the reason it is plausible
- [ ] Earnout and escrow structure, and the expected cost of each
- [ ] Key risks listed with mitigations and owners

---

## 9. Limits of this framework

- **It is a screening tool, not a valuation.** The value model is deliberately simple. A deal decision needs a full DCF or comparable analysis.
- **Scores are judgements.** Anchors reduce disagreement but do not eliminate it. Have two assessors score independently and reconcile differences above one point.
- **Gate thresholds are the most important assumptions.** Their values are sample values. Replace them with your board-approved limits.
- **Synergies are the most sensitive input.** In the worked example, a 50% synergy haircut removes the only eligible target. Build the synergy case bottom-up before trusting the ranking.
- **Small target lists produce unstable ranks.** With three targets, a single swap is easy to get. The gates and breakeven values are more informative than the rank order.

---

## Appendix A: Blank scorecard (for manual use)

Copy this table per target. Enter the raw input, the confidence code, and the evidence. Compute the adjusted score with the formula in section 4b, and the weighted contribution by multiplying by the weight.

| ID | Criterion | Weight | Raw input | Raw score (1-5) | Confidence | Adjusted score | Contribution | Evidence / source |
|---|---|---|---|---|---|---|---|---|
| G1-G6 | Qualitative gates | n/a | PASS / OPEN / FAIL | n/a | n/a | n/a | n/a | |
| N1 | Upfront EV within budget | gate | | | | | | |
| N2 | Pro forma leverage | gate | | | | | | |
| N3 | Expected value / total price | gate | | | | | | |
| N4 | Downside loss | gate | | | | | | |
| S1 | Capability complementarity | 10 | | | | | | |
| S2 | Customer and market overlap | 8 | | | | | | |
| S3 | Strategic option value | 7 | | | | | | |
| S4 | Talent and proprietary know-how | 5 | | | | | | |
| S5 | Defensive value vs competitors | 5 | | | | | | |
| I1 | Systems and data compatibility (difficulty) | 6 | | | | | | |
| I2 | Operating model and culture gap (difficulty) | 5 | | | | | | |
| I3 | Key-talent retention risk (difficulty) | 6 | | | | | | |
| I4 | Customer and contract disruption (difficulty) | 4 | | | | | | |
| I5 | Regulatory and footprint complexity (difficulty) | 4 | | | | | | |
| F1 | Value / total price | 14 | | | | | | |
| F2 | Growth quality (CAGR) | 8 | | | | | | |
| F3 | Cash conversion (FCF margin) | 8 | | | | | | |
| F4 | Debt-like items (% EV) | 5 | | | | | | |
| F5 | Downside loss severity | 5 | | | | | | |
| | **Total (0-100)** | **100** | | | | | | |
| | **Status (Eligible / Conditional / Excluded)** | | | | | | | |
