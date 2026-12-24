# Assumptions review and test order (run on SAMPLE plan)

Input: `00_SAMPLE_business_plan_input.md`. Register: `assumptions_register.csv`.
Replace the sample with your real plan and re-score; the numbers below are placeholders.

## 1. How to read the evidence

Grade each claim by what it shows, not by how positive the response was.

| Strength | Meaning | Examples |
|---|---|---|
| 1 | Opinion, compliment, or stated interest with no price or commitment | "I'd pay for that," survey "would try" |
| 2 | Stated pain or indirect signal, or a sample that is biased toward you | 9/14 "painful" from your own network |
| 3 | Observed behavior in conversation | Asked for a demo, gave a referral, shared real call-out data |
| 4 | Commitment with money or a signed contract | Deposit, signed pilot order form, paid pilot |
| 5 | Observed use in a real workflow | Pilot agency fills shifts through the product |

A non-binding letter of intent is closer to grade 2 than grade 4.

**Current evidence is almost entirely grade 1–2.** The plan has no grade 4 or 5 evidence for any assumption.

## 2. Priority ranking

Priority = Impact if wrong (1–5) × (6 − evidence strength). Tiers: Critical ≥ 20, Important 12–19, Monitor < 12.

**Critical (8):**
1. **A2 Willingness to pay** (25). Only stated interest so far.
2. **A4 Caregivers respond and accept shifts** (25). This is the core mechanism and is untested. If it fails, the product does not work.
3. **A10 Month-2 retention** (25). Nothing measured. Revenue depends on it.
4. **A11 Caregiver density per metro** (25). Two-sided supply can kill fill rates even when owners want the product.
5. **A1 Problem value ≥ $1,000/month** (20). "Painful" is not the same as worth $149 + fees.
6. **A3 Status quo is inadequate** (20). Phone trees may be good enough, or existing software may already send group texts.
7. **A5 Acquisition at $600 CAC** (20). All evidence came from the founder's network, which overstates reachability.
8. **A8 Legal permission for credential checks and caregiver messaging** (20). A possible blocker and cheap to check.

**Important:** A6 partnership (15), A7 build cost and time (12), A13 competitor response (12).
**Monitor:** A12 $5 per-shift fee (10), A9 delivery cost (8). Both matter, but they are unlikely to kill the business on their own.

## 3. Tests, in order

Each test has a pre-committed threshold and a next decision. Write the thresholds down before running it. If a result falls between thresholds, that counts as "revise," not "pass."

### T0: Gating checks (weeks 1–2, about $1–2k)
Covers A8 and A9. Cheap, and A8 can stop the project outright.

- **A8 legal:** one 1–2 hour consult with a healthcare or employment lawyer in your state. Question: may the platform store caregiver credentials and text caregivers on the agency's behalf?
  - Pass: written OK or clear conditions. **Next:** keep the credential feature in scope.
  - Fail: **Next:** redesign so the agency holds the credentials, or stop.
- **A9 cost:** send 500 real test SMS through your provider and measure delivered cost and failure rate.
  - Pass: ≤ $0.04 per message delivered. **Next:** no change.
  - Fail: **Next:** re-price the product or change the channel.

### T1: Demand-to-pay smoke test (weeks 1–4; runs alongside T2)
Covers A2, A5, A6 (and tests A12 as a variant).

- **Setup:** a one-page offer and a 60-day paid pilot at $149/month with a $99 setup fee (refundable within 14 days). Reach 60 owners who are phone-verified to have 10+ caregivers in your metro, using outbound email, LinkedIn, and the association contact.
- **Hypothesis:** at least 5 of 60 contacted owners (about 8%) sign the pilot order form and put a card on file, and at least 25 hold a real call about the pilot.
- **Kill threshold:** fewer than 2 signed pilots, or fewer than 10 qualified calls after 60 contacts (the channel itself fails, A5).
- **Next decision:**
  - ≥ 5 signed: continue to T3 with those agencies.
  - 2–4 signed: change the segment or the offer, then rerun once.
  - < 2 signed: stop and re-examine the problem, the price, or the segment. Do not build.
- **Optional price split:** to test A12 and A2 together, show half the owners $99 and half $149. Treat it as directional only, since the sample is too small for a firm answer.

### T2: Problem value and status quo (weeks 2–4; 12–15 owners)
Covers A1, A3, A13.

- **Method:** ask owners to log every call-out for 2 weeks: hours spent calling, shifts left unfilled, and billed visits lost or delayed. Ask what they use today.
- **Hypothesis:** for most agencies, lost or overtime-costly shifts plus staff time exceed $1,000/month, and at least 2 of 3 use phone trees or no tool.
- **Success:** at least 60% of diarists show ≥ $1,000/month, and at least 2 of 3 have no shift-fill tool.
- **Next decision:**
  - Pass: keep the problem definition and continue.
  - Value is high but most owners already use a tool: research switching cost and whether the tool's text feature is enough before continuing.
  - Value < $500/month for most agencies: the price does not fit the problem. Stop or re-price.

### T3: Caregiver response, manual version (weeks 4–8; needs 2–3 agencies from T1)
Covers A4, A11. The most important technical test, and it needs no software.

- **Method:** for 6 real call-outs at pilot agencies, the agency's own staff send the messages from its roster to consenting caregivers. You track responses, time to first acceptance, and how many caregivers respond. Do not contact caregivers directly.
- **Hypothesis:** at least 60% of call-outs are filled within 2 hours, with a median of at least 5 caregiver responses per shift.
- **Kill threshold:** under 40% filled, or a median under 3 responses. Either shows the network is too thin or caregivers do not respond to SMS.
- **Next decision:**
  - ≥ 60%: continue to T4.
  - 40–60%, or responses come only from a few caregivers: redesign (incentive, timing, pool size) and rerun 6 call-outs.
  - < 40%: caregiver supply or response fails. Pivot to a different segment or an owner-facing tool rather than a marketplace. Do not build the two-sided product.

### T4: Concierge pilot retention and conversion (weeks 6–12; 3+ agencies)
Covers A10, and tests A2 once more with real usage.

- **Method:** run the pilot with spreadsheets and manual dispatch. No software build beyond what T3 used.
- **Hypothesis:** at least 2 of 3 pilot agencies still use the service at week 6 (at least 1 call-out per week), and at least 2 agree to pay $149/month after the pilot.
- **Caveat:** three agencies is a small sample. Treat the result as strong evidence only if it is clearly positive or clearly negative.
- **Next decision:**
  - Pass: commit to a fixed-scope MVP build (A7) for the validated workflow.
  - Usage is high but conversion is low: test price and value framing before building.
  - Usage drops after week 2: the product is not a habit. Investigate why before building anything.

## 4. Build gate

Do not spend on the full product until all of these hold:

- [ ] A8 legal answer is written and acceptable (T0)
- [ ] A9 delivery cost is within the threshold (T0)
- [ ] T1 reaches the signed-pilot threshold (≥ 5 of 60)
- [ ] T2 shows problem value at or above $1,000/month for most diarists
- [ ] T3 fills at least 60% of call-outs within 2 hours
- [ ] T4 shows usage at week 6 and at least 2 paying conversions

A missed gate means "revise and retest," not "build anyway." Spending before the gates pass is what the test sequence is meant to prevent.

## 5. Notes on the sample plan

- The sample's strongest-sounding evidence ("9 of 14 painful," "41% would try," "3 would pay") counts as grade 1–2. It justifies running the tests, but it does not justify building.
- The biggest risk is not any single number. It is that two-sided supply (A4, A11) and retention (A10) are both untested and both score 25.
- Replace the sample input with your real plan, re-score the CSV, and reapply the tiers and gates. Tell me the real numbers and I'll redo the register.
