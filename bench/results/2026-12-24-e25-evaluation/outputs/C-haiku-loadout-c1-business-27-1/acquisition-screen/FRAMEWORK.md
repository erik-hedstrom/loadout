# Acquisition Target Screening Framework

A method for building an initial shortlist of acquisition targets, ranking them on strategic fit, integration difficulty and financial attractiveness, and showing how due diligence (DD) changes the ranking.

All names and figures in the accompanying files are hypothetical. The worked example is in `WORKED_EXAMPLE.md`.

## Files

| File | Purpose |
|---|---|
| `FRAMEWORK.md` | This document: method, gates, weights, rules |
| `criteria.csv` | The scorecard: 15 criteria, weights, measures, and 1/3/5 scoring anchors |
| `gates.csv` | Pass/fail screen results per target (sample) |
| `scores.csv` | Raw 1-5 scores, confidence and evidence per target and criterion (sample) |
| `score_targets.py` | Computes gate status, confidence-adjusted scores and sensitivity ranks |
| `WORKED_EXAMPLE.md` | Three fictional targets, scored by hand, with sensitivity results |

To use it on your own targets, copy `scores.csv` and `gates.csv`, replace the rows, and run `python -I score_targets.py <folder>`. The script writes `shortlist_results.md`.

## 1. Process

1. **Gates.** Apply seven pass/fail screens. A target that fails any gate is excluded, whatever its score. A target with an unresolved gate is OPEN and is not shortlisted until the item is resolved.
2. **Score.** Score the remaining targets on 15 weighted criteria using the anchors in `criteria.csv`.
3. **Adjust for confidence.** Shrink each score toward neutral when the evidence is weak (section 4).
4. **Rank and shortlist.** Rank eligible targets by total score. Treat totals within about 3 points as a tie and decide them with the sensitivity checks and DD.
5. **Stress-test.** Check whether the ranking survives different dimension weights, confidence settings and key assumptions (`WORKED_EXAMPLE.md`, section 5).
6. **Re-score after DD.** Update the affected criteria and confidence levels as evidence arrives (section 7).

## 2. Stage 1: Nonnegotiable screens (gates)

Gates are not scored and are not traded off against each other. They protect against an attractive total hiding a disqualifying problem.

| Gate | Rule | Why it is a gate, not a score |
|---|---|---|
| G1 Legal and sanctions | No sanctions, prohibited-party or blocking regulatory issue identified | Cannot be compensated by any other strength |
| G2 Mandate fit | Enterprise value (EV) within the approved size band; sector and geography permitted | Outside mandate means we should not be looking at it |
| G3 Price ceiling | Ask price at or below the approved maximum EV | Above the ceiling we cannot transact without a new approval |
| G4 Financial information | Audited, or reviewed, financial statements for the last two fiscal years plus the trailing twelve months | Without it we cannot value the business |
| G5 Customer concentration | Largest customer at or below 40% of revenue | A single loss can reverse the investment case; price cannot fully fix it |
| G6 Title to IP and data | Ownership of core IP and customer data confirmed, with no unresolved claim | Unclear title means the asset may not be ours to buy |
| G7 Downside cap | Downside loss at or below 60% of price | Beyond this, the deal depends on the upside case |

Rules:
- Any FAIL excludes the target.
- Any UNKNOWN marks the target OPEN. An UNKNOWN is not a pass.
- G7 and criterion F5 both use the downside case. The gate is a hard veto at an extreme level. F5 grades the outcome within the acceptable range. The two serve different purposes and are not double-counting the same benefit.
- Set thresholds before you look at targets, and record any change to them.

## 3. Stage 2: Weighted scorecard

### Scoring scale and direction

- Every criterion is scored from **1 to 5**, with **5 always the best outcome**. Anchors at 5, 3 and 1 are given in `criteria.csv`. Use 2 and 4 when the evidence falls between anchors.
- **Integration criteria are reversed in meaning:** a 5 means easiest, fastest, lowest risk or lightest load. A lower integration difficulty therefore raises the score. The direction is stated in the `direction` column for each I-criterion.
- Each criterion contributes `weight × (adjusted score − 1) / 4`, so a 1 earns zero and a 5 earns the full weight.
- Total score = sum of contributions, from 0 to 100.

### Dimension weights (40 / 30 / 30)

- **Strategic fit, 40.** This is the reason to buy. It gets the largest weight but is capped at 40 because strategic stories are the easiest part of a deal to overstate.
- **Integration difficulty, 30.** Most acquisitions lose value in integration, and the difficulty is not reflected in price. A weight of 30 ensures a target that looks good on paper cannot rank highly if it will be hard to absorb.
- **Financial attractiveness, 30.** Price and quality decide what we actually get. Its weight is kept below strategic fit because several financial risks (G4, G5, G7) are already handled as gates.

### Criteria and weights

| ID | Criterion | Weight | Scored on |
|---|---|---|---|
| **Strategic (40)** | | | |
| S1 | Market and product adjacency | 10 | Share of revenue in segments we serve or plan to serve |
| S2 | Capability gap filled | 10 | Priority capabilities we could not build within 24 months |
| S3 | Customer overlap and cross-sell | 8 | Overlap with our customers plus a validated cross-sell plan |
| S4 | Competitive defensibility | 7 | Protected IP, data advantage, switching costs, position |
| S5 | Strategic option value | 5 | Platform for follow-on deals or new markets |
| **Integration (30), 5 = easiest** | | | |
| I1 | Systems and data compatibility | 6 | Platform compatibility and data-migration effort |
| I2 | Key-person and culture retention | 8 | Commitment of top staff; cultural fit |
| I3 | Regulatory and geographic complexity | 5 | Jurisdictions, licences, consents, data transfers |
| I4 | Integration timeline | 6 | Months to full integration under our plan |
| I5 | Management bandwidth | 5 | Parallel integration workstreams needing our leaders |
| **Financial (30)** | | | |
| F1 | Standalone margin of safety | 7 | Standalone value (no synergies) ÷ price |
| F2 | Earnings quality and cash conversion | 6 | FCF ÷ adjusted EBITDA after quality-of-earnings adjustments |
| F3 | Growth durability | 5 | Revenue growth with net revenue retention |
| F4 | Deal-created value | 7 | Synergy net value ÷ price (section 5) |
| F5 | Downside resilience | 5 | Downside loss ÷ price (section 5) |

Weight logic within dimensions:
- S1 and S2 carry the most strategic weight because they answer "why this company, and could we build it ourselves?"
- I2 carries the most integration weight because losing key people is the most common and most expensive integration failure.
- F1 and F4 carry the most financial weight because they measure the two sources of value we are paying for. F4 is the only place synergies count.

Weights are judgment, not fact. Section 5 of the worked example shows how much the ranking depends on them.

## 4. Handling uncertain information

Each score carries a **confidence label** based on the quality of the evidence, not on how good the business looks:

| Label | Meaning | Multiplier c |
|---|---|---|
| High | Audited data, tested in DD, or verified by a third party | 1.00 |
| Medium | Management data reviewed but not verified, or a credible estimate | 0.75 |
| Low | Assumption, unvalidated plan, or no direct evidence | 0.50 |

Adjusted score:

    adjusted = 3 + c × (raw − 3)

- Neutral is 3, not zero. Weak evidence pulls a score toward the middle. It does not make the score a fail.
- A high raw score on weak evidence is pulled down more than a low raw score on weak evidence, which is the intended effect.
- Confidence is about evidence quality only. Do not reduce confidence to represent risk the score already reflects. Downside risk belongs in F5 (scenario-based), not in the confidence label.
- Record the evidence behind every score in `scores.csv`. A score with no evidence note should be Low confidence by default.

## 5. Price, synergies, integration costs and downside: avoiding double-counting

Each economic quantity is used in exactly one place. Price is the only item that moves three criteria, because it is the denominator for each of them. This makes price the most powerful lever in the scorecard, so test it explicitly.

| Item | Where it is used | Rule |
|---|---|---|
| **Standalone value** | F1 only | Value of the target without any deal effects, using a base case (DCF or comparable-transaction midpoint) |
| **Price** | F1, F4, F5 as denominator | Price is a cost, not a benefit. It is used only to convert value into a ratio. Test price sensitivity separately |
| **Synergies (revenue and cost)** | F4 only | Probability-weighted present value: `p × PV(run-rate synergies)`. The S-criteria describe the capability and market qualitatively and must not restate synergy dollars |
| **Integration costs (one-off)** | F4 only | Present value of cost to achieve, netted against synergies. I-criteria measure time, people and complexity, not dollars |
| **Downside** | F5 (score) and G7 (gate) | Downside value = standalone downside + downside synergy net, where the downside uses a lower synergy probability and a higher integration cost |

Definitions:

- **Synergy net** = `p × PV(run-rate synergies) − PV(one-off integration costs)`
- **F4 ratio** = synergy net ÷ price
- **Downside value** = standalone downside value + (`p_down × PV(synergies)` − `PV(integration costs) × overrun factor`)
- **F5 loss** = max(0, price − downside value) ÷ price

Key rules:
- Use one probability `p` for each synergy stream, not a separate haircut layered on top. Put the haircut inside `p`.
- Use the same `p` in the base case and in F4. Use a lower `p` in the downside case.
- Show integration costs both as a dollar figure in F4 and as a time figure in I4. This is not double-counting: the dollar figure reduces value, and the time figure measures execution risk.
- If a synergy is already in standalone value (for example, a cost reduction that the target could make alone), remove it from one of the two.

## 6. Shortlist rule

- Eligible targets (no FAIL, no UNKNOWN) are ranked by total score.
- Move the top three to five targets to DD, or any target within 3 points of the top target.
- A total above 75 with any Low-confidence score on a top-three criterion is a warning sign. The score is driven by weak evidence and should not be trusted until DD confirms it.
- A target whose lead is less than 3 points over another is effectively tied. Decide the order by the criteria where the two differ most, using DD evidence.

## 7. How due diligence changes the ranking

DD changes two things: the raw scores, and the confidence labels. Confidence changes can move a ranking as much as new facts.

| DD workstream | Criteria most affected | Typical effect |
|---|---|---|
| Quality of earnings | F2, F1, F5, confidence on F1 and F2 | Moves cash conversion; may change standalone value and downside |
| Customer calls and contract review | S3, F3, G5, F5 | Confirms or cuts overlap, retention and concentration |
| Technology and data review | I1, I3, G6 | Sets migration effort and IP and data title |
| Management and retention interviews | I2, I5, S2 | Confirms key-person risk and whether the team stays |
| Legal and regulatory review | G1, G6, I3 | Can convert a score into a gate failure |
| Synergy validation (commercial and operational) | F4, F5 | Sets realistic `p` and cost to achieve; often lowers F4 |
| Valuation and deal-structure work | F1, F4, G3 | Changes standalone value and the price that counts |

Expected patterns:
- Targets with many Low-confidence scores often fall after DD, because the raw scores were optimistic. Expect the largest moves in F4 and S5.
- Targets with High-confidence, mostly verified scores move less, and the ranking becomes more reliable.
- A single FAIL found in DD excludes a target regardless of score. Re-run the gates after every DD workstream.
- Price moves can change three criteria at once. Re-run the price sensitivity after any change to ask price or the approved ceiling.

## 8. Information to gather before treating a target as a serious candidate

**Gate evidence**
- [ ] Sanctions, export-control and prohibited-party screening results (G1)
- [ ] Approved mandate parameters: EV band, sector and geography list, price ceiling (G2, G3)
- [ ] Last two fiscal years and trailing-twelve-month financials, with audit or review status (G4)
- [ ] Revenue by customer for the last 24 months (G5)
- [ ] IP register, employee and contractor IP assignments, and customer data processing rights (G6)

**Financial and valuation**
- [ ] Quality-of-earnings report: revenue recognition, one-offs, capitalised costs, working capital, net debt and debt-like items
- [ ] Monthly revenue and gross margin trend; cohort or net revenue retention data
- [ ] Standalone valuation with a downside case, and the assumptions behind it (F1, F5)
- [ ] Synergy build-up: each synergy stream, its probability, timing and cost to achieve (F4)

**Strategic and commercial**
- [ ] Market size and growth for the target's segments; share and competitor set
- [ ] Customer interviews covering a representative sample, including churned customers
- [ ] Evidence of cross-sell demand from our own customers (S3)
- [ ] Capability map: what we would need to build, and how long that would take (S2)

**Integration**
- [ ] Systems inventory for both companies; data-migration estimate (I1)
- [ ] Key-employee list with tenure, role, compensation and flight risk; proposed retention terms (I2)
- [ ] Regulatory map: licences, consents, data transfer rules, export controls (I3)
- [ ] Integration plan with workstreams, owners and timeline; our capacity to run them (I4, I5)

**Deal and process**
- [ ] Seller's willingness to proceed on our timetable, and the process (auction or bilateral)
- [ ] Change-of-control clauses in key contracts, leases and licences
- [ ] Known litigation, warranties and indemnities

## 9. Limitations

- Scores are structured judgment. The framework makes judgment consistent and visible; it does not remove it.
- Weights and thresholds are starting points. Set them with your investment committee before scoring real targets, and write them down before seeing results.
- Linear weighted scores can hide interactions, such as an integration problem that makes a strategic gain worthless. The gates and the downside case are the main protection against this.
- The sample figures in this folder are invented for illustration. The worked example has been checked by hand; `score_targets.py` has not been run in this session because the environment could not execute Python.
