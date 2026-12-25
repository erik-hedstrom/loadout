# Assumptions Review and Test Plan (sample plan)

Inputs: `sample_plan_input.md` (invented for a test run). Register: `assumptions_register.csv`.

## How to read this

- **Impact (1–5):** how badly the business fails if the assumption is wrong.
- **Evidence (1–5):** 1 = belief only; 2 = interviews or secondhand claims; 3 = vendor quotes or documents; 4 = measured data from our own tests; 5 = observed purchasing or usage behavior.
- **Risk score** = Impact × (6 − Evidence). Higher means test sooner.

Stated interest, compliments, and "I'd definitely use it" are scored as evidence level 1. They show that people find the problem interesting. They do not show that anyone will pay.

## Key findings

1. **The plan has no purchase evidence.** Every top-ranked assumption (willingness to pay, access, retention) is a belief. The three "would pay" answers have not produced a signature or a deposit.
2. **Two top risks are cheap to test before any engineering.** Willingness to pay and customer access can both be tested with outreach and a refundable pilot deposit, with no product built.
3. **Distribution depends on a partner who has not committed.** The vendor email is not a partnership. Plan as if the CSV version is the only version for 6–12 months.
4. **The impact claim is not ours yet.** The 30% reduction is a vendor's self-reported figure. The pitch to clinics depends on a result we have not measured.
5. **Delivery cost is the best-supported assumption.** It is also the least likely to kill the business, so it can wait.

## Assumptions register (ranked)

| Rank | ID | Assumption | Impact | Evidence | Score | Current evidence | Test |
|---|---|---|---|---|---|---|---|
| 1 | A2 | Clinics will pay $149/month | 5 | 1 | 25 | 3 "would pay" comments, no commitment | T1 |
| 2 | A4 | We can reach clinics at an acceptable CAC | 5 | 1 | 25 | None | T1 |
| 3 | A8 | Clinics stay past month 6 (churn <3%/mo) | 5 | 1 | 25 | No customers | T5 |
| 4 | A1 | Clinics lose 15%+ of slots to no-shows | 5 | 2 | 20 | Owner estimates; one blog | T2 |
| 5 | A5 | A PMS vendor grants API access within 6 months | 4 | 1 | 20 | One non-committal email | T4 |
| 6 | A9 | We reduce no-shows by 20%+ vs control | 5 | 2 | 20 | Vendor case study (unverified) | T3 |
| 7 | A3 | The owner is the buyer and feels the pain | 4 | 2 | 16 | Mostly owner interviews | T2 |
| 8 | A6 | CSV MVP works reliably in 4 months, 1 engineer | 4 | 2 | 16 | No prototype | T4 |
| 9 | A10 | Built-in PMS reminders are not good enough | 4 | 2 | 16 | 4 of 12 say "fine" | T3 |
| 10 | A11 | Decision within 30 days, no committee | 3 | 1 | 15 | None | T1 |
| 11 | A7 | SMS and infra under $15/clinic/month | 3 | 3 | 9 | Vendor list prices | T6 |

## Recommended testing order

Run in this order. Each test is designed to be stopped early if it fails. Thresholds are proposals; set your own before running.

### T1. Paid-intent test: willingness to pay and access (A2, A4, A11). Start now.
- **Method:** Outbound email and phone to 150 clinics from the directory, owners by name. Offer a demo of a 3-month pilot at $149/month, with a **refundable** $149 deposit to hold a place. Do not take money for a product that does not exist without clear refund terms. Get a lawyer to check the wording.
- **Hypothesis:** At least 4 of 10 clinics that take a demo will pay the refundable deposit within 14 days.
- **Success threshold:** 10+ demos booked from 150 contacts (6.7%) and 4+ deposits from those 10 demos. Cost per demo under ~$150.
- **Kill / pivot threshold:** 0–1 deposits from 10 demos, or fewer than 5 demos from 150 contacts.
- **Next decision:** Pass → run T3. Mixed (2–3 deposits) → change price, segment, or the pitch, then re-run once. Fail → stop, or change customer segment before any build.

### T2. Pain baseline (A1, A3). Run in parallel with T1.
- **Method:** Ask 5 clinics to log all unfilled and late-cancelled slots for 4 weeks in a shared spreadsheet. Ask the owner, not the front desk, to sign off on the numbers. Cost: almost nothing.
- **Hypothesis:** Unfilled and late-cancelled slots are at least 15% of booked slots.
- **Success threshold:** At least 4 of 5 clinics are at or above 15%, and the owner states a monetary value for the loss.
- **Kill / pivot threshold:** Median below 8%, or the owner does not know or care about the number.
- **Next decision:** Pass → strengthens the T3 case. Fail → the problem may be too small to pay for; revisit before any build.

### T3. Concierge impact pilot (A9, A10). Start after T1 passes.
- **Method:** With 2–3 clinics from T1, send reminders and confirmations manually by SMS (from a shared phone or tool) for 4 weeks. Compare with the 4 weeks before. Include one clinic that uses built-in PMS reminders. **Patient data:** get written consent and check privacy rules (for example HIPAA business-associate status in the US) before any patient phone numbers are handled.
- **Hypothesis:** Manual confirmations reduce no-show and late-cancel rate by 20% or more against the baseline period.
- **Success threshold:** 20%+ reduction at 2 of 3 clinics, and at least one clinic already using PMS reminders shows a gain over them.
- **Kill / pivot threshold:** Under 10% reduction, or no gain over existing PMS reminders.
- **Next decision:** Pass → build the CSV MVP. Fail → either the product does not work, or it needs a different mechanism (for example, rebooking rather than confirmation). Do not build until this is answered.

### T4. Distribution and feasibility (A5, A6). Run in parallel with T3.
- **Method:** Send a formal API-access request to the vendor with a concrete integration spec and named use case. In parallel, build the smallest CSV-import version (about 2 weeks) to test the SMS flow.
- **Hypothesis:** The vendor will respond with written terms within 30 days, and the CSV flow runs end-to-end without manual fixes.
- **Success threshold:** Written response with a path to access within 30 days; the CSV MVP sends and logs 500 messages with under 2% error.
- **Kill / pivot threshold:** No response after 45 days (treat distribution as unavailable and plan on direct sales only); or the CSV flow needs repeated manual work.
- **Next decision:** Pass → plan integration as a later milestone. Fail → reprice the plan on direct-sales CAC only.

### T5. Retention (A8). Runs from the first paid pilots onward.
- **Method:** Track paid pilot clinics for 3 months, recording monthly active use and whether they convert to a paid plan.
- **Hypothesis:** Pilot clinics that stay for 3 months will continue at month 6 at under 3% monthly churn.
- **Success threshold:** At least 70% of pilot clinics still active at 3 months, with usage in the last 2 weeks.
- **Kill / pivot threshold:** Under 50% active at 3 months.
- **Next decision:** Only after T1–T3 pass. Retention data decides whether to scale outbound spending.

### T6. Delivery cost (A7). Run anytime, cheaply.
- **Method:** Get written SMS and infrastructure quotes. Send 1,000 test messages through the chosen provider to confirm the real per-message cost and delivery rate.
- **Hypothesis:** All-in cost stays under $15 per clinic per month at 200 messages per clinic.
- **Success threshold:** Under $15 per clinic on measured cost, delivery rate over 95%.
- **Kill / pivot threshold:** Over $25 per clinic (the $149 price would not leave room for margin and support).
- **Next decision:** Pass → no change. Fail → re-price or change provider before building.

## Spending gates (suggested)

| Gate | Requires | Spend allowed |
|---|---|---|
| Now | T1, T2, T6 | Outreach time, a landing page, ~$500 for test messages and tools |
| Gate 1 | T1 passes | Concierge pilot costs; the CSV MVP (2 weeks) |
| Gate 2 | T3 passes and T4 responds | Full 4-month build with one engineer |
| Gate 3 | T5 meets threshold | Scale outbound and any paid acquisition |

## Caveats

- This is a test run on an invented plan. The numbers and thresholds are sample values; replace them with your real figures.
- Thresholds are judgment calls, not statistical tests. Sample sizes are small (5 clinics, 10 demos). The results will show direction, not precision.
- Refund terms, patient-data handling, and any deposit-taking should be reviewed by a lawyer before use.
