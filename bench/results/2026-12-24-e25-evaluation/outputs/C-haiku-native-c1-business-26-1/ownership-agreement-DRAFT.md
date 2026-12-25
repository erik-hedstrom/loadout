# Sales–Support Customer Ownership Agreement

**Status:** DRAFT v0.1, for discussion with the Sales lead and the Support/CS lead. Not in effect.
**Scope:** Every customer from first commitment through renewal or churn.
**Companion file:** `sample-churn-records.csv` (fictional sample data for the churn review).

Items marked **[tune]** are default numbers to adjust. Items marked **[confirm]** are assumptions the leads must agree to before adoption.

---

## 1. Purpose and principles

Goal: customers get the outcome they bought, we keep the revenue, and churn reviews produce fixes instead of blame.

1. **One accountable owner per stage.** Ownership changes at defined handoff points, not by informal drift.
2. **Sales owns what was promised. Support/CS owns what is delivered. Both own the outcome.**
3. **Surprises are the failure mode.** Raise risks early, in writing, in the shared log. Bad news early is a success.
4. **The domain owner decides.** Commercial terms belong to Sales. Delivery plans and support priorities belong to Support/CS.
5. **Review the system, not the person.** Churn reviews classify factors and fix process. They do not rank individuals.

---

## 2. Assumptions

| # | Assumption | Status |
|---|---|---|
| A1 | "Support" in this document means the post-sale team: Support plus Customer Success Managers (CSMs). If CSMs sit in a separate team, they are the Support-side owners for every row marked Support/CS. | [confirm] |
| A2 | **Renewals:** CS owns the renewal outcome (renewal plan, risk rating, gross retention) from go-live, or from day 30 after signature, whichever comes first. The AE owns pricing exceptions above deal-desk policy and all expansion deals. CS routes expansion signals to the AE. | [confirm] |
| A2-alt | If renewals must stay with AEs, swap A and R on the renewal rows in Section 3. CS still owns health ratings and risk flags, because they see usage and tickets first. | [confirm] |
| A3 | Every customer has a renewal date and ARR recorded in the CRM. | [confirm] |
| A4 | A health rating exists. v0 is a manual Red/Amber/Green rating by the CSM, with a written reason. | [confirm] |
| A5 | Both teams report to a common executive (COO, CRO, or GM). That executive is the final tiebreaker in Section 4.4. | [confirm] |
| A6 | Thresholds below (ARR, day counts) are starting values. | [tune] |

---

## 3. Stage ownership map

| Stage | Accountable (A) | Responsible (R) | Other team's main obligation |
|---|---|---|---|
| 1. Sales promises (pre-signature) | Sales lead | AE | Support gives feasibility answers within 2 business days |
| 2. Customer handoff | Sales until accepted; then Support/CS | AE prepares; CSM accepts | Support accepts or rejects within 2 business days |
| 3. Onboarding (signature to go-live) | Support/CS | CSM + implementation | Sales joins kickoff and answers promise questions in 1 business day |
| 4. Ongoing support | Support | Support engineer; CSM for account health | Sales routes requests through Support/CS and reports stakeholder changes in 1 business day |
| 5. Renewal risk | CS (per A2) | CSM | Sales supports pricing within deal-desk policy in 3 business days; Support supplies usage and open issues by T-90 |
| 6. Churn review | Neutral chair (RevOps/Ops) | Chair facilitates; both leads co-own actions | Both teams supply the timeline for their stages |

### Stage 1: Sales promises

- **Rule:** Any commitment beyond standard product (feature, date, custom SLA, implementation scope, pricing exception) must be logged in the **Commitments Register** before signature. Each item has one status: `Live` / `Committed (date)` / `Roadmap (no date)` / `Not supported`.
- **Sales must:** Log every commitment, including verbal ones, with the source (quote, email, or call note). Never describe roadmap items as committed.
- **Support must:** Answer feasibility requests within 2 business days. If unknown, say "unknown, will confirm by [date]." Do not guess yes.
- **Information exchanged:** Commitments Register entry: customer, promise, status, source, delivery owner, target date, approver.

### Stage 2: Customer handoff

- **Sales must, at signature:** Submit the handoff packet. It contains the Commitments Register, the stakeholder map (economic buyer, champion, technical contact, with roles and status), the success criteria agreed during the sale, known risks, and contract terms (term, renewal date, billing, discounts).
- **Support must:** Accept or reject within 2 business days. Rejection is allowed only for missing required fields, and the rejection must list them. Schedule kickoff within 5 business days of signature.
- **Done when:** CSM acceptance is recorded in the CRM. The AE stays on for commercial questions for 30 days (warm handoff).

### Stage 3: Onboarding

- **Support/CS owns** the mutual onboarding plan: milestones, owners, and dates, published within 5 business days of kickoff.
- **Sales must:** Attend kickoff for deals at or above $50k ARR **[tune]** or any deal with open commitments. Answer promise questions within 1 business day. Make no new commitments during onboarding without CS sign-off.
- **Support must:** Flag any milestone more than 5 business days late to Sales within 1 business day.
- **Information exchanged:** Onboarding plan, weekly status note, and updates to Commitments Register status.
- **Metric:** Time to first value (TTFV) and on-time milestone rate.

### Stage 4: Ongoing support

- **Support owns** ticket resolution and the account's support health.
- **Sales must:** Route customer requests and complaints through the support channel or the CSM. Do not resolve tickets directly. Report stakeholder changes, new buyers, and executive complaints to the CSM within 1 business day.
- **Support must:** Meet response SLAs. Notify the CSM of any P1 within 1 hour. Notify the CSM when 3 or more tickets share a theme within 30 days.
- **Information exchanged:** Ticket theme tags, weekly account health note (rating plus reason).

### Stage 5: Renewal risk

- **CS owns** the renewal plan and risk rating (per A2).
- **Renewal checkpoints:** T-120 days (plan), T-90 (risk review), T-60 (commercial positions), T-30 (close or escalate).
- **Sales must:** Join renewal planning at T-120 for accounts at or above $50k ARR **[tune]**. Approve pricing within deal-desk policy within 3 business days. Share competitor signals heard in deals.
- **Support must:** Provide usage data and the open-issue list by T-90. Report stakeholder changes as they happen.
- **Information exchanged:** One-page renewal plan, risk rating with dated evidence, decision-maker map.

### Stage 6: Churn review

- **Chair (neutral)** runs the review and owns the churn record. **Both leads** co-own the action items.
- **Sales must:** Provide the original sale context for each churned account.
- **Support must:** Provide the onboarding and support timeline.
- **Output:** One churn record per account (see Section 8) with classification, evidence references, and actions.

---

## 4. Escalation

### 4.1 Triggers

Any one trigger opens an escalation. Log it in the shared escalation log the same day.

- Written cancellation or non-renewal notice, or a legal or termination threat
- Stated intent to evaluate competitors, made by the customer
- Health rating moves to Red, or two consecutive Ambers
- Committed promise at risk of missing its date (Commitments Register status changes to "at risk")
- P1 ticket open more than 24 hours, or 3 or more P2 tickets on the same theme in 30 days
- Onboarding milestone more than 5 business days late
- Champion or economic buyer leaves, with no named replacement within 10 business days
- Renewal within 90 days with no renewal plan, or within 60 days with an open risk
- Billing or contract dispute above $5k **[tune]**

### 4.2 Severity levels and response targets

Use the highest severity that applies. Severity 1 is most urgent.

| Sev | Example | First response (acknowledge) | Owner named | Coordinator | Update cadence | Executive involvement |
|---|---|---|---|---|---|---|
| **1** | Written cancellation notice; legal threat; security or data incident; outage affecting a top-tier account; exec sponsor escalation | 1 business hour (outage: per incident process) | 1 hour | CS lead | Daily | Joint Sales lead + CS lead call within 1 business day |
| **2** | Red health; promise at risk of missing its date; Champion gone with no replacement; renewal within 60 days with open risk; P1 open more than 24 h | 4 business hours | Same day | CS manager | Twice weekly | Informed; decision-maker if the tiebreak in 4.4 is needed |
| **3** | Amber health; 3+ P2 tickets on one theme; onboarding milestone slip; renewal 61–120 days with no plan | 1 business day | 2 business days | CSM | Weekly | Informed on request |
| **4** | Single weak signal (low CSAT, usage dip) | 2 business days | Logged only | Account CSM | At next weekly review | None |

- **Response time** means the first substantive reply from the coordinator, not an auto-acknowledgement.
- Two Sev-4 signals within 14 days become Sev 3.
- Escalations are not failures. Early escalation is the behavior we want to reward (see Section 6).

### 4.3 Coordinator rule

- The **coordinator runs the resolution**: keeps the plan current, sets the updates, and drives the decision.
- The **owner of each open item closes that item**. A Sales promise gap is closed by Sales (commercial answer) and Support/CS (delivery answer) together.
- Coordinator is the CSM-side role (CSM, CS manager, or CS lead by severity) **unless** the open question is purely commercial. In that case the AE or Sales lead coordinates.
- Sales-originated problems are **not** handed back to Sales by default. The CSM coordinates, and Sales owns the promise.

### 4.4 Disagreement resolution

1. **Level 0, account owners (within 1 business day):** The AE and CSM meet for 30 minutes and record the decision in the escalation log. **Default rule:** a customer-protective action that is within policy proceeds while the discussion continues. Status quo is not a reason to leave the customer waiting.
2. **Level 1, team leads (within 2 business days):** The Sales lead and CS lead decide together.
3. **Level 2, executive tiebreaker (within 5 business days):** The common executive (A5) decides. Their decision is final for that account.

Rules that apply at every level:
- **Domain rule:** Sales decides commercial terms and promises. CS decides delivery plans and support priority. If a disagreement spans both, the decision goes to the owner of the contested item.
- **No withholding:** Neither team withholds information, access, or actions while a disagreement is open.
- **Written decisions:** Every decision is logged with its rationale. Decisions are reviewed monthly for patterns.

---

## 5. Sample customer-risk scenario

*Fictional. All names and figures are illustrative.*

**Account:** Bluebird Logistics. ARR $84,000. Three-year term. Renewal date 2027-02-28.
**Scenario date:** 2026-12-01 (89 days before renewal).

**History**

- **March (sale):** The AE verbally promised SSO through Okta "live at go-live." The Commitments Register was not updated, and the handoff packet omitted the item. Product status at the time: roadmap, no date.
- **April (handoff):** CSM accepted the handoff on day 2 with no flags. Kickoff took place on day 9.
- **May:** SSO was not available. Onboarding milestone 3 slipped 3 weeks. The team did not raise it with Sales.
- **June:** The champion (operations director) left. The new contact had not been introduced to the team.
- **June–August:** Four P2 sync-failure tickets. Two were reopened. Response SLAs were met, but no one owned root cause.
- **1 December:** Health moved to Red. In the QBR, the customer's new director asked, "What happens if we don't renew?" This is a stated risk, not a written notice.

**Response**

| Time | Action | Owner |
|---|---|---|
| 1 Dec (day 0) | Escalation logged. Triggers: Red health, promise at risk, champion gone, renewal within 90 days with open risk. Severity **Sev 2**. Coordinator: CS manager. | CSM logs; CS manager coordinates |
| 1 Dec, within 4 business hours | First reply sent to the team. | CS manager |
| 2 Dec (day 1) | 30-minute Level 0 session. AE confirms the SSO promise was verbal and never registered. CSM confirms the onboarding gap. **Decision:** no new date is promised. Support engineering confirms a manual SSO workaround by 3 Dec. CSM sends a written, accurate update to the customer by 2 Dec. | AE, CSM |
| 3 Dec (day 2) | Level 1 decision, Sales lead and CS lead. **Decision:** no discount. Offer a 90-day success plan at no charge, a written roadmap statement (no date) from Product, and a named support engineer. Sales owns the commercial answer. | Sales lead, CS lead |
| 3–12 Dec | Root cause on sync failures traced to a known bug. Fix scheduled for the December release. CSM identifies the new director and the COO, and holds an exec call on 12 Dec. | CS manager, support engineer, CSM |
| 19 Dec (day 18) | Health moves to Amber. Usage recovering. Renewal plan drafted for review on 15 Jan. | CSM |

**Hypothetical outcome:** The customer churned on 2026-02-28, a one-year renewal was declined, and the account went to churn review.

**Churn review classification (see Section 8):**
- **Primary factor:** Promise made in sale, not logged, not in handoff. Owner: Sales. Classification: **Preventable**.
- **Contributing:** Onboarding slip not escalated (May). Owner: Support/CS. Root cause not owned for 3 months. Owner: Support.
- **Contributing:** Champion left, with a single-threaded account. Owner: Customer-external with a preventable element. Multithreading was the team's responsibility.

---

## 6. Shared metrics

Every metric has a named guardrail, so no team can win by moving the number the other team controls.

| # | Metric | Definition | Primary owner | Guardrail / anti-gaming rule |
|---|---|---|---|---|
| 1 | Gross revenue retention, 12-month cohort | ARR retained from cohort, excluding expansion | Shared | Churn counts when the contract ends or notice is given, not when a discount is agreed |
| 2 | Net revenue retention | Cohort ARR including expansion | Shared | Expansion attribution rules fixed in advance; no changes mid-period |
| 3 | Promise accuracy (first 90 days) | Share of commitments delivered by the stated date | Sales | Any post-sale escalation citing a promise **not** in the Commitments Register counts as a miss. This stops hidden promises. |
| 4 | Handoff acceptance without rework | Share of handoffs accepted within 2 business days with no reopen | Support/CS | Track rejection rate too. Rejection counts only for missing required fields, so rejecting everything does not help. |
| 5 | Time to first value (TTFV) | Median days from signature to agreed first-value milestone | Support/CS | Milestone definition is set in the handoff packet and cannot be redefined later |
| 6 | Escalation SLA attainment | Share of escalations meeting response targets | Shared | Report escalations opened **and** time to resolution. Closing early or not raising issues becomes visible. |
| 7 | Early-warning lead time | Share of churned or at-risk accounts flagged 90+ days before renewal | Support/CS | Measures how early risk is raised, so late flagging shows up |
| 8 | Churn record quality | Share of churn records with dated evidence and a classification | Chair | Quarterly audit of a sample of 10 records |

**Rules for shared metrics:**
- Metrics are reviewed at team level and jointly. This agreement does not produce individual scorecards.
- Changing a metric definition requires both leads' sign-off.
- Health rating overrides require a written reason.
- Compensation linkage is out of scope for v0.1. If leadership wants it, design it separately, because it can increase blame pressure.

---

## 7. Review cadence

| Forum | Frequency and length | Attendees | Covers | Output |
|---|---|---|---|---|
| At-risk review | Weekly, 30 min | CS manager, AE lead or delegate | All Sev 1–2 escalations; renewals within 90 days | Action log with owners and dates |
| Operating review | Monthly, 45 min | Both leads, chair | Escalation log, SLA attainment, sample of 10 Commitments Register entries, decisions log | Pattern notes; any definition changes |
| Churn review | Quarterly, 60 min | Both leads, chair | Every churned account in the quarter; metrics 1–8 | Classified churn records; process fixes with owners |
| Agreement review | Day 30, day 60, day 90, then every 6 months | Both leads, executive sponsor | Assumptions, triggers, thresholds, metric results | Version update |

**Pilot:** Two weeks on accounts renewing in the next 90 days. Review at day 30.

---

## 8. Preventable versus external churn

### 8.1 Categories

| Classification | Meaning | Examples |
|---|---|---|
| **Preventable** | At least one contributing factor was in our control, and a team following this agreement would probably have changed the outcome | Unsupported promise; missed onboarding milestone not escalated; P1 unresolved for days; early warning raised late or not acted on |
| **Partly preventable** | A factor in our control existed, but the outcome probably would have happened anyway, or an external factor was dominant | Champion left, but a second contact existed and was not engaged; price exceeded value the customer had realized |
| **External** | After evidence review, no factor in our control is identified | Customer acquired or closed; documented budget freeze from customer finance; mandated vendor consolidation; regulatory change |
| **Unknown** | Insufficient evidence | Recollection only; no dated artifacts |

**Default:** Unknown until evidence exists. Do not default to External.

### 8.2 Tests

- **Counterfactual test:** "If the handoff, onboarding, and risk steps had run exactly as this agreement describes, would this customer probably still have churned?" Yes: External or Partly preventable. No: Preventable.
- **Evidence standard:** Each claim needs at least one dated artifact (CRM entry, ticket, email, Register line, call note). Verbal recollection alone yields Unknown.
- **Factor ownership:** Each churn record names one primary factor and up to three contributing factors. Each factor is tagged with an owner (Sales, Onboarding, Support, Product, or Customer-external).

### 8.3 Decision

- **Panel:** Sales lead, CS lead, and chair. The chair has a tiebreaking vote, decided on the evidence.
- **Appeal:** Either lead may appeal one classification per quarter, with new evidence.
- **Purpose:** A preventable classification triggers a process fix with an owner and a date. It is not a performance finding.

---

## 9. Open questions for the team leads

1. Do we accept A2 (CS owns renewals), or should AEs own them? (See A2-alt.)
2. What are the ARR thresholds for kickoff attendance and renewal planning? Defaults are $50k.
3. Is there an existing health score? If not, who owns building v0?
4. Who is the neutral chair? RevOps or Operations is recommended.
5. Who is the executive tiebreaker (A5)?
6. Who approves pricing exceptions, and does deal desk have a written policy?
7. Is a shared Commitments Register feasible in the current CRM, or does it need a field and a view?

---

## 10. Adoption steps

1. Leads review this draft separately, then together.
2. Confirm A1–A6 and close the open questions in Section 9.
3. Build the CRM fields: Commitments Register, handoff packet, escalation log, churn record.
4. Run the two-week pilot on accounts renewing in the next 90 days.
5. Review at day 30. Adjust thresholds, then adopt v1.0.
