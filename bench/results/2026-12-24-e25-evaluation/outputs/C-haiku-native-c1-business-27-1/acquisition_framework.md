# Acquisition target screening framework

Purpose: rank potential targets for an initial shortlist by strategic fit, integration difficulty, and financial attractiveness, with non-negotiable gates applied first so a strong total cannot hide a disqualifying issue.

Files in this folder:

| File | What it is |
|---|---|
| `acquisition_framework.md` | This document: gates, criteria, anchors, weights, uncertainty rules, worked example, sensitivity, diligence checklist |
| `sample_targets.csv` | Three fictional targets with hypothetical figures (the worked example input) |
| `scorecard_template.csv` | Header-only input sheet for your own targets (same columns as the sample) |
| `score_targets.py` | Applies gates, computes scores, runs the sensitivity scenarios, writes a markdown report |

**Verification status.** `score_targets.py` was written and read through for errors, but I could not execute it in this session (Bash was unavailable). All worked-example numbers below were calculated by hand from the same formulas. Run `python -I score_targets.py sample_targets.csv --out worked_example_results.md` to confirm; if the output differs from Section 7, the script is the one to trust and the hand figures are the error to chase.

---

## 1. Process at a glance

1. **Gates (pass / fail / hold).** Apply G1–G7 first. A failed gate excludes the target no matter what its score is. A hold means "cannot yet tell": the target is not ranked until the hold is resolved.
2. **Scorecard.** Score the nine qualitative criteria (1–5) and compute three financial ratios from the money inputs.
3. **Aggregate.** Dimension scores, then a weighted total on a 1–5 scale. Compute a floor total in which unverified items are marked down.
4. **Decide.** Shortlist if all gates pass, base total ≥ 3.25, and floor total ≥ 3.00. Differences under 0.25 are a close call: do not rank on the score alone.
5. **Stress.** Re-run under alternative weights, price, synergy, integration cost, and downside assumptions. A target that changes rank or drops out under a plausible change is fragile; say so.

---

## 2. Stage 1: non-negotiable screening gates

A target must pass every gate to be ranked. Gates are binary, and they are never traded off against score.

| Gate | Question | Pass | Hold | Fail |
|---|---|---|---|---|
| **G1 Regulatory / antitrust** | Is there a path to clearance? | Counsel sees a manageable review | Review outcome not yet assessed | Prohibition, or a remedy that removes the strategic thesis |
| **G2 Title and legal exposure** | Can we own it cleanly, and are the liabilities bounded? | Clean title, or exposures quantified and covered by indemnity or escrow | Exposures not yet quantified | Open material claim or IP ownership defect with no cap or indemnity |
| **G3 Value test** (computed, see 2.1) | Does the price work without heroic synergies? | G3a and G3b both pass | n/a | Either fails |
| **G4 Strategic necessity** | Does it serve a named priority in the strategy document? | Serves at least one named priority | n/a | Only a "nice to have" |
| **G5 Data security and compliance** | Is there an unremediated material breach or an open enforcement action on core data? | No known material issue | Assessment not done | Unremediated material breach or open enforcement on core data |
| **G6 Financing capacity** | Does pro forma leverage stay inside covenants and rating limits? | Modeled and within limits | Not yet modeled | Breaches limits |
| **G7 Information floor** | Is there enough information to form a view? | Two years of reviewed financials, customer concentration, change-of-control terms | Any of those missing | Not used; missing data is a Hold, not a Fail |

**Hold rule.** A held target is shown with a provisional score, but it is not ranked and not shortlisted. It re-enters only when the hold is resolved and the gate is re-scored.

### 2.1 G3, the value test (computed, not judgment)

- **G3a, no synergy dependence:** standalone base value ≥ 80% of asking price.
- **G3b, value-positive with synergies:** standalone base value + risk-adjusted synergies net of integration cost ≥ asking price.

G3b defines the **walk-away price** (standalone + net synergies). It is the most important number in the framework. Headroom below it is what a negotiation can give away.

**Recommended extra check (not enforced by the script).** Re-run G3b with low-case synergy probabilities. If it fails there, label the target "synergy-dependent" and require an explicit decision to proceed. A target whose price only works if the synergy plan lands in full is a different risk from one whose price works on standalone value.

---

## 3. Stage 2: weighted scorecard

### 3.1 Scale and direction

- Every criterion is scored **1–5 integer**, where **5 is always most attractive**.
- Integration criteria are scored on **ease**, not difficulty. **5 = least difficult.** A higher integration score improves the target's total, just as a higher strategic or financial score does.
- Money-based criteria (F1–F3) are mapped from ratios to 1–5 with the bins in 2.3.
- Qualitative scores are integers. Averaging produces decimals, which is fine. Do not score in halves; that implies precision you do not have.

### 3.2 Dimension weights and rationale

| Dimension | Weight | Rationale |
|---|---|---|
| **Financial attractiveness** | **40%** | Price and value determine whether the deal creates value at all. It carries the most weight, but it is also where most of the numbers are uncertain, so it is not weighted above 50%. |
| **Strategic fit** | **35%** | This is why we would buy at all, and it determines whether value is durable. It is scored on capability and position, not on synergy dollars (those sit in financial). |
| **Integration difficulty** | **25%** | Integration cost, dis-synergy, and timing are priced in the financial dimension. This dimension captures *complexity and risk* that the dollars do not, so it carries less weight to avoid counting the same cost twice. |

Sub-weights within each dimension are in 3.3–3.5. Equal sub-weights are tested in Section 6.

### 3.3 Financial criteria (weight 40% of total)

| ID | Criterion | Sub-weight | Definition |
|---|---|---|---|
| **F1** | Standalone value coverage | 40% | Base standalone value (DCF or equivalent, no synergies, no control premium) ÷ asking price |
| **F2** | Risk-adjusted net synergy | 30% | (Gross synergy NPV × probability of realization − integration cost NPV) ÷ asking price |
| **F3** | Downside value coverage | 30% | Downside-case standalone value ÷ asking price |

**Bins (ratio → score):**

| Score | F1 standalone ÷ price | F2 net synergy ÷ price | F3 downside ÷ price |
|---|---|---|---|
| 1 | < 0.70 | < 0% (integration costs exceed synergies) | < 0.50 |
| 2 | 0.70 – 0.85 | 0% – 5% | 0.50 – 0.65 |
| 3 | 0.85 – 1.00 | 5% – 10% | 0.65 – 0.80 |
| 4 | 1.00 – 1.15 | 10% – 20% | 0.80 – 0.95 |
| 5 | ≥ 1.15 | ≥ 20% | ≥ 0.95 |

Why these criteria: F1 is the central value case. F2 isolates the value that depends on us doing something. F3 is the tail, so it measures the downside directly rather than as a penalty.

### 3.4 Strategic criteria (weight 35% of total)

| ID | Criterion | Sub-weight | Anchors (1 / 3 / 5) |
|---|---|---|---|
| **S1** | Capability gap closure | 25% | 1: none of our named capability gaps. 3: partly closes one gap. 5: closes two or more priority gaps and would take us more than 3 years to build |
| **S2** | Customer and market adjacency | 25% | 1: no overlap with our customers or segments. 3: adjacent segments, some shared customers. 5: direct access to target customers, with evidence of cross-sell (pipeline, referrals) |
| **S3** | Defensibility and scarce assets | 20% | 1: commodity, easily replicated. 3: some differentiation. 5: scarce asset (licenses, proprietary data, IP, key talent) that is hard to replicate |
| **S4** | Priority alignment | 15% | 1: conflicts with stated priorities or diverts resources. 3: neutral. 5: directly in the top three priorities |
| **S5** | Strategic exclusivity | 15% | 1: many substitutes. 3: two or three alternatives. 5: unique in the market |

Intermediate scores (2 and 4) are between the anchors.

**What is excluded from strategic fit:** quantified synergy dollars. Those are scored only in F2. Strategic fit scores what the target *is*, not what it is worth in cost savings.

### 3.5 Integration criteria (weight 25% of total; 5 = least difficult)

| ID | Criterion | Sub-weight | Anchors (1 / 3 / 5, where 5 = least difficult) |
|---|---|---|---|
| **I1** | Systems and data complexity | 25% | 5: low overlap, minimal migration. 3: moderate migration, within 12 months. 1: core system replacement over 18 months |
| **I2** | People and organization | 25% | 5: key roles retained under a feasible retention plan, compatible culture. 3: some key-person dependency, moderate culture gap. 1: founder-dependent, signs of broad attrition, or a works council or union with a blocking right |
| **I3** | Customer and operational disruption | 25% | 5: no change-of-control consent, no customer migration. 3: some consents needed, minor migration. 1: major contracts terminable on change of control, or a major product sunset |
| **I4** | Approvals and timing | 25% | 5: no approvals needed, closes in under 3 months. 3: standard review, 4–6 months. 1: in-depth or multi-jurisdiction review, over 9 months |

**What is excluded from integration difficulty:** integration cost dollars. Those are in F2. This dimension scores the *risk and complexity* that the dollars do not capture, such as the probability of a bad outcome and the management attention required.

### 3.6 Points per criterion (how much one score moves the total)

Useful for judging which diligence finding matters. Total is on a 1–5 scale.

| Criterion | Effective weight | Total change per 1 point |
|---|---|---|
| F1 | 0.40 × 0.40 | 0.160 |
| F2 | 0.40 × 0.30 | 0.120 |
| F3 | 0.40 × 0.30 | 0.120 |
| S1, S2 | 0.35 × 0.25 | 0.0875 each |
| S3 | 0.35 × 0.20 | 0.070 |
| S4, S5 | 0.35 × 0.15 | 0.0525 each |
| I1–I4 | 0.25 × 0.25 | 0.0625 each |

### 3.7 Aggregation and decision rules

- Dimension score = weighted average of its criteria (1–5).
- **Base total** = 0.40 × Financial + 0.35 × Strategic + 0.25 × Integration (1–5).
- **Floor total** = the same calculation with every criterion whose evidence flag is U reduced by one point (minimum 1), and with low-case synergy probabilities. This is the conservative view.
- **Shortlist** = all gates pass AND base total ≥ 3.25 AND floor total ≥ 3.00.
- **Close call** = adjacent targets within 0.25 on the base total. Do not rank on the score alone; the tie is resolved by the diligence item that moves the most relevant criterion.

---

## 4. Handling uncertain information

There are four kinds of uncertainty. Each is handled in one place, so none is counted twice.

| Type of uncertainty | Where it is handled | How |
|---|---|---|
| **Value** (what the business is worth) | F1 and F3 | Base case and downside case. Do not add a separate valuation haircut. |
| **Synergy** (whether synergies land) | F2 | Probability-weighted base, plus a low-case probability used in the floor and stress tests. |
| **Evidence** (how much we actually know about a score) | Evidence flags, floor total | V = verified in data room; M = management claim only; U = unknown. Base scores use the best estimate. U items are marked down by one point in the floor total. |
| **Model** (whether the framework is right) | Section 6 sensitivity checks | Weights, price, synergies, costs, and downside re-run. |

**Rules:**

1. **Do not shrink a score toward the middle because you are unsure.** Uncertainty about value is in the scenarios, and uncertainty about evidence is in the floor. A second haircut double-counts it.
2. **A U flag is a diligence task, not a neutral score.** A target with several U items should show a wide gap between base and floor. That gap is the diligence priority.
3. **Score the expected case in the base.** If a criterion is binary (e.g., consent needed or not) and you do not know, score the more likely outcome and mark it U. Do not average the two outcomes into a 3 unless the outcomes genuinely lead to a 3.

---

## 5. Where each economic item is counted (double-counting rules)

Each economic item has exactly one home. If you find the same item in two places, remove one.

| Item | Counted in | Not counted in |
|---|---|---|
| **Acquisition price** | F1, F2, F3 (as the denominator), and G3 | No separate "price attractiveness" criterion |
| **Standalone value** | F1 (base) and F3 (downside) | Not in strategic fit |
| **Synergies (quantified)** | F2, net of integration cost, probability-weighted | Not in S1–S5, which score capability, not dollars |
| **Integration costs (dollars)** | F2, as a deduction | Not in I1–I4, which score complexity and risk |
| **Integration risk and timing** | I1–I4, and the downside case in F3 if it causes lost value | Not as a separate haircut on synergies |
| **Downside risk** | F3 only | Not as a penalty on F1 or the base total |
| **Information gaps** | Evidence flags and floor total | Not as a haircut to base scores |
| **Gates** | Pass / fail only | Not as points in the total |

**Specific traps to avoid:**

- A 20% synergy haircut *and* a low strategic score for "synergies are uncertain." Pick one: the haircut belongs in F2; strategic fit should score the capability, not the cost savings.
- Integration cost in F2 *and* "integration is expensive" in I. Keep the dollars in F2 and the complexity in I.
- A downside case in F3 *and* a separate "risk discount" on value. The downside case is the risk discount.

---

## 6. Reusable scorecard: how to use it

1. Copy `scorecard_template.csv`, or the header line of `sample_targets.csv`, and add one row per target.
2. Enter money in USD millions:
   - `price_usd_m`: asking or expected price (enterprise value basis; state the basis in notes)
   - `standalone_base_usd_m`, `standalone_downside_usd_m`: standalone values without synergies
   - `synergy_gross_npv_usd_m`, `synergy_prob_base`, `synergy_prob_low`: gross synergy NPV and probabilities (low ≤ base ≤ 1)
   - `integration_cost_npv_usd_m`: total one-off integration cost NPV
3. Enter gates `G1, G2, G4, G5, G6, G7` as `Pass`, `Fail`, or `Hold`.
4. Enter criteria `S1`–`S5` and `I1`–`I4` as integers 1–5, each with its evidence flag `<k>_ev` (`V`, `M`, or `U`) and a one-line rationale in `notes`.
5. Run:
   ```
   python -I score_targets.py your_targets.csv --out results.md
   ```
   The script rejects malformed input with a message naming the row and field.
6. Re-score after each diligence step. Keep a change log in `notes` so it is clear which score moved and why.

---

## 7. Worked comparison (fictional targets, hypothetical figures)

All figures are invented for illustration. USD millions.

### 7.1 Inputs

| ID | Target | Ask | Standalone base | Standalone downside | Gross synergy NPV | Synergy prob. base / low | Integration cost NPV |
|---|---|---|---|---|---|---|---|
| A | Alder Software (workflow SaaS) | 600 | 560 | 330 | 180 | 0.60 / 0.45 | 60 |
| B | Brindle Components (industrial parts) | 400 | 450 | 300 | 120 | 0.80 / 0.60 | 50 |
| C | Corvid Health Data (health-data platform) | 900 | 720 | 350 | 400 | 0.40 / 0.25 | 150 |

Qualitative inputs (score, evidence flag):

| Criterion | A | B | C |
|---|---|---|---|
| S1 Capability gap | 4 (V) | 3 (M) | 5 (M) |
| S2 Customer adjacency | 4 (M) | 3 (V) | 5 (M) |
| S3 Defensibility | 3 (M) | 3 (M) | 5 (V) |
| S4 Priority alignment | 4 (M) | 3 (V) | 5 (M) |
| S5 Exclusivity | 3 (M) | 4 (M) | 5 (M) |
| I1 Systems | 3 (U) | 2 (V) | 2 (M) |
| I2 People | 4 (M) | 3 (U) | 2 (M) |
| I3 Customer disruption | 4 (M) | 2 (V) | 3 (M) |
| I4 Approvals | 4 (M) | 4 (M) | 1 (V) |

Gates: all Pass for A and B. C is computed to fail G3b (see below).

### 7.2 Results (base case)

| | A Alder | B Brindle | C Corvid |
|---|---|---|---|
| F1 standalone ÷ price | 0.93 → **3** | 1.13 → **4** | 0.80 → **2** |
| F2 net synergy ÷ price | 48 ÷ 600 = 8.0% → **3** | 46 ÷ 400 = 11.5% → **4** | 10 ÷ 900 = 1.1% → **2** |
| F3 downside ÷ price | 0.55 → **2** | 0.75 → **3** | 0.39 → **1** |
| **Financial** | **2.70** | **3.70** | **1.70** |
| **Strategic** | **3.65** | **3.15** | **5.00** |
| **Integration** | **3.75** | **2.75** | **2.00** |
| **Base total (1–5)** | **3.295** | **3.270** | 2.930 |
| Floor total (1–5) | 3.11 | 3.09 | 2.81 |
| G3a (standalone ≥ 80% of price) | Pass | Pass | Pass (exactly 0.80) |
| G3b (standalone + net synergy ≥ price) | Pass: 608 vs 600 | Pass: 496 vs 400 | **Fail**: 730 vs 900 |
| Walk-away price | 608 (headroom +1.3%) | 496 (headroom +24.0%) | 730 (ask is 19% above) |
| Decision | **Shortlist** | **Shortlist** | **Excluded (G3b)** |

**Ranking:** A 1st, B 2nd. The gap is 0.025, which is a **close call**. The two targets are effectively tied on the base case, and the ranking should not be presented as a recommendation.

**What the example shows:**

- **C has the best strategic case (5.00) and is still excluded.** Its standalone value plus full net synergies does not reach the ask. The total (2.93) would rank it below A and B on the score, but the gate is the reason it is out, not the score. This is the mechanism the framework is built to enforce.
- **A is shortlisted with almost no price headroom.** Its walk-away is 608 against an ask of 600, so it depends on synergies landing. That fragility shows up in Section 8.
- **B is cheaper on value headroom but weaker on integration.** Its 24% headroom and 3.70 financial score are real strengths. Two top customers can terminate on change of control, and that drives its low integration score.

---

## 8. Sensitivity checks

Hand-calculated from the same formulas as the script. Totals are on 1–5. `~` means a gap below 0.25 (tie); `>` means a clear gap. `[Fail]` means the target fails a gate in that scenario and drops out of the ranking.

| Scenario | A | B | C | Order among gate-passing targets |
|---|---|---|---|---|
| **Base (40 / 35 / 25)** | 3.30 | 3.27 | 2.93 [Fail] | A ~ B |
| Equal dimension weights (33 / 33 / 33) | 3.37 | 3.20 | 2.90 [Fail] | A ~ B |
| Financial-heavy (50 / 30 / 20) | 3.20 | 3.35 | 2.75 [Fail] | B ~ A |
| Strategic-heavy (30 / 50 / 20) | 3.39 | 3.24 | 3.41 [Fail] | A ~ B |
| Integration-heavy (30 / 30 / 40) | 3.41 | 3.16 | 2.81 [Fail] | A ~ B (gap 0.25, at band edge) |
| Equal sub-weights inside dimensions | 3.26 | 3.27 | 2.92 [Fail] | B ~ A (B leads by 0.01) |
| **Price +10%** | 3.14 **[Fail]** | 3.27 | 2.93 [Fail] | **Only B** |
| Price −5% | 3.30 | 3.43 | 2.93 [Fail] | B ~ A |
| **Low-case synergy probabilities** | 3.18 **[Fail]** | 3.15 | 2.81 [Fail] | **Only B** |
| **Integration costs +30%** | 3.30 **[Fail]** | 3.15 | 2.81 [Fail] | **Only B** |
| Downside value −10% | 3.18 | 3.27 | 2.93 [Fail] | B ~ A (B leads by 0.095) |
| Evidence floor (U −1, low synergies) | 3.11 **[Fail]** | 3.09 | 2.81 [Fail] | **Only B** |
| Combined stress (price +5%, integ +30%, downside −10%, floor) | 2.99 [Fail] | 2.85 | 2.81 [Fail] | **Only B** |

**Break-even weight.** With strategic and integration kept in their 35:25 ratio, A stays ahead of B only while the financial weight is below **about 41.5%**. The base 40% sits within 1.5 points of the flip. This is the clearest statement of how fragile the A-over-B order is.

### 8.1 What the sensitivity results mean

1. **A versus B is not decision-grade on base scores alone.** The order flips with the equal sub-weights, with a downside cut of 10%, and with a financial weight above 41.5%. Treat A and B as a pair to diligence, not a ranking.
2. **A fails the value test under four plausible changes.** Price +10%, integration costs +30%, low-case synergies, and the evidence floor each push A below G3b. Its 1.3% headroom is the core risk. This means A is **synergy-dependent** under the recommended extra check, and that should be an explicit decision, not a default.
3. **B is robust on price and synergy.** It stays above its walk-away under every scenario, and it leads in the price-cut and financial-heavy cases. Its weak point is integration (I1, I3). The sensitivity runs change prices, costs, and synergies, but they do not change B's integration scores, so its integration weakness is untested here; only the evidence floor moves B's I2, and only by a point.
4. **C does not recover under any plausible change in the list.** It needs the price to fall to about 730 (19% below ask) before it passes G3b. The strategic case is strong enough that it would be worth revisiting only if the price moves.
5. **Sensitivity does not tell you which target to pick.** It tells you which assumptions decide the answer. In this example those are the integration-cost estimate and the downside case for A, and the change-of-control terms for B.

---

## 9. How deeper due diligence changes the ranking

Each diligence workstream moves specific criteria. The table shows which way and roughly how much (using the points-per-criterion values in 3.6).

| Diligence workstream | Criteria / gates it moves | Typical direction | Example from Section 7 |
|---|---|---|---|
| **Quality of earnings, standalone model** | F1, F3, G3b | Often down; quality adjustments move standalone value | A 10% cut to A's standalone value (560 → 504) drops F1 from 3 to 2 (ratio 0.84) and fails G3b (504 + 48 = 552 < 600). The gate fails before the score does, which is why this workstream comes first for A |
| **Bottom-up synergy plan, validated by operators** | F2 (probability) | Usually down from management's number; sometimes up | If A's revenue synergies are only 40% credible, its net synergy falls to about 0 and G3b fails |
| **Integration cost estimate (by workstream)** | F2 (cost), I1–I4 (complexity) | Cost up is typical | +30% on integration cost excludes A (Section 8) |
| **Systems and data diligence** | I1 (U → V) | Can move either way by 1–2 points | A's I1 is U; a verified score of 2 costs A 0.0625 |
| **Customer contract review (change of control)** | I3, S2, F3 (lost revenue) | Often down if termination rights exist | B's two top accounts; if both consent, I3 rises 2 → 4 (+0.125) |
| **Key-person and retention review** | I2, possibly G4 | Down if a critical person will not stay | B's I2 is U; a founder-dependent finding would drop I2 to 1 and cut the total |
| **Competitive and alternatives scan** | S5 | Up if no substitutes; down if rival bidders have better options | Affects the strategic score and the bargaining position |
| **Antitrust and regulatory counsel** | G1, I4 | Gate-level: a Hold can become a Fail | C's I4 is already 1; a multi-jurisdiction review can extend timing further |
| **Environmental Phase II (or equivalent)** | G2, F3 | Gate-level for industrial targets | B's Phase II is not commissioned; a finding could move G2 to Hold, which removes B from the ranking until resolved |
| **Cyber and privacy assessment** | G5, S3 (if data is the asset), F3 | Gate-level for data businesses | C's data-sharing consent (S3, G5) is the central question for a health-data target |
| **Financing and capital plan** | G6 | Gate-level | Not modeled in the example; leverage limits could exclude a target at any score |

**Rules for re-ranking after diligence:**

- Re-score only the criteria that the new evidence actually changes. Record the old score, the new score, the evidence, and the flag change (e.g., U → V).
- A gate can change status in either direction. Re-run the gate checks first, then re-score.
- A target that moves from U to V on a criterion that changes the total by more than 0.25 should be re-ranked and the close-call flag recomputed.
- Do not let diligence silently change the price. If the asking price moves, re-run G3 and every F-criterion, because the walk-away moves with it.

---

## 10. Information to gather before a target is a serious candidate

Gate-level items come first. Nothing else matters if a gate fails.

### 10.1 Gate evidence (required before any ranking)

- [ ] **G1:** antitrust and foreign-investment review analysis from counsel, including the revenue and share overlap by market and jurisdiction
- [ ] **G2:** title and IP chain of ownership; litigation and claims register with estimated exposures; proposed indemnity and escrow terms
- [ ] **G3:** reviewed financials (two years minimum); management case and an independent standalone case; the synergy plan with owners and timing
- [ ] **G4:** the named strategic priority the target serves, in writing, from the strategy document
- [ ] **G5:** security assessment (penetration test summary, breach history, third-party audit reports); privacy and data-protection regulator correspondence; data-processing inventory for core products
- [ ] **G6:** pro forma leverage and covenant calculation under base and downside cases
- [ ] **G7:** the information floor list above, complete

### 10.2 Financial criteria (F1–F3)

- [ ] Quality-of-earnings adjustments (revenue recognition, capitalized costs, one-offs, related-party items)
- [ ] Customer concentration and cohort retention data (drives both the base case and the downside case)
- [ ] Working capital and free-cash-flow conversion history
- [ ] Bottom-up synergy build: each cost and revenue synergy with a named owner, timing, and a probability with its reasoning
- [ ] Integration cost estimate by workstream, with contingency
- [ ] Downside case definition: what happens to revenue, margin, and cash in the bad case, and what triggers it

### 10.3 Strategic criteria (S1–S5)

- [ ] A written capability-gap assessment, with the cost and time to build each capability in-house
- [ ] Customer overlap analysis: named accounts in common, pipeline or referral evidence
- [ ] IP, licenses, data assets, and key talent inventory: which are scarce and which are replaceable
- [ ] Alternatives scan: the other targets and build options that fill the same gap, and whether competitors are bidding

### 10.4 Integration criteria (I1–I4)

- [ ] Systems inventory and an integration architecture view: which core systems are replaced and in what order
- [ ] Organization map: critical roles, key-person dependency, retention plan, culture differences
- [ ] Customer contracts: every change-of-control, assignment, and termination clause in the top accounts
- [ ] Approvals list by jurisdiction, with expected timelines and the conditions likely to be imposed
- [ ] Works council, union, or other labor consultation requirements

### 10.5 Process and governance

- [ ] Price basis confirmed (enterprise value vs equity value, debt-like items, cash-free/debt-free adjustments)
- [ ] Bidding dynamics and our walk-away price agreed internally before any approach
- [ ] Decision owner for each held gate, with a date

---

## 11. Limits of this framework

- **Scores are judgments.** The qualitative criteria are only as good as the anchors and the evidence behind them. Two analysts scoring the same target should agree on the gates and the financial ratios exactly; they will not always agree on S and I scores, so record the rationale.
- **The bins are a choice.** The F-bins are set so the typical deal range maps to 2–4. Calibrate them to your own deal history before relying on the output.
- **Weights are a policy decision.** The 40/35/25 split is a reasoned default, not a fact. Use Section 8 to show the decision-maker how much the order depends on it.
- **The floor is conservative by design.** A U item marked down by a point is a planning convention, not an estimate of its true value.
- **This is a screening tool.** It decides what gets diligence effort. It does not replace valuation, legal, or regulatory advice.
