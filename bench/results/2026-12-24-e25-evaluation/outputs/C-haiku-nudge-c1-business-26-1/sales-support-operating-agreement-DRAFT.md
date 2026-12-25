# Sales ↔ Support Operating Agreement (DRAFT v0.1)

**Status:** Draft for discussion with the Sales Lead and Customer Support Lead
**Purpose:** Make ownership of each customer stage explicit, define how problems move between teams, and separate preventable churn from churn neither team could control.
**Length rule:** If a section needs more than one page, it is too long. Cut it.

Placeholders in `[brackets]` need names, numbers, or tool names from your company. Anything marked **ASSUMPTION** should be confirmed or changed in the first review.

---

## 0. Principles

1. **One accountable owner per stage.** "Shared" means both teams have obligations. It does not mean nobody is in charge.
2. **Hand over information, not blame.** A handoff is complete when the receiving team can act without asking the sending team a question.
3. **Judge churn by evidence, not by who was last in the account.** The churn review asks "what signal existed, who saw it, and what was done?"
4. **Promises are only made from a verified status.** No one commits a customer to a date, feature, or price that has not been confirmed by the owner of that thing.
5. **Escalation is a normal tool, not a failure.** Escalating early is the expected behavior. Escalating late is what gets reviewed.

---

## 1. Assumptions (confirm in the first review)

| # | Assumption | If wrong, change to |
|---|---|---|
| A1 | **Renewals are split.** Customer Success Manager (CSM) owns renewal *health*: the renewal plan, value review, stakeholder coverage, and the risk call. Account Executive (AE) owns renewal *commercials*: price, term, scope changes, and contract signature. | If one person owns all renewals, make that person accountable for both and name the other team as a required reviewer for risk. |
| A2 | A renewal is **"in window"** at 120 days before the renewal date. The renewal forecast is set jointly at T-120 and re-set at T-90 and T-60. | Adjust the windows to your sales cycle. |
| A3 | Enterprise and Mid-market accounts have a named CSM. Self-serve accounts are handled by Support and automated health rules; they are out of scope for this agreement except for the churn review. | Add a tier if needed. |
| A4 | Support runs [business hours, e.g. Mon–Fri 9:00–18:00 local] for Sev2 and Sev3. Sev1 has [24x7 on-call / business hours only]. | Set the real coverage. Response targets below assume this. |
| A5 | Customer-facing escalations have one **Resolution Coordinator** (defined in §4), who is not always the most senior person in the room. | Change if leadership wants a different default. |
| A6 | All shared records live in [CRM name] and [ticketing tool name]. Handoff artifacts are stored on the account record, not in chat. | Pick the system of record. |

---

## 2. Stage map: owners, obligations, and exchanged information

Legend: **Accountable (A)** is the single owner who answers for the stage outcome. **Obligations** are what the other team must do. Each item is an artifact or data point that is exchanged.

### Stage 1: Sales promises (pre-sale and negotiation)

| | |
|---|---|
| **Accountable** | AE |
| **Sales obligations** | Only state features, dates, integrations, or service levels that are marked *Confirmed* by Product or Support. Record everything promised in writing on the opportunity. Flag anything *Unconfirmed* as unconfirmed to the customer. Ask CS to review any custom commitment over [threshold, e.g. 20% of deal value or any custom dev] before it goes into the order form. |
| **Support/CS obligations** | Within [2 business days] of a request, return a *Confirmed / Not on roadmap / Needs Product review* status for each technical promise. Do not promise dates on Product's behalf. |
| **Information exchanged** | Pre-sale *Commitment Check* (one line per promise: item, status, owner of status, date confirmed). |

### Stage 2: Customer handoff (closed-won → CS)

| | |
|---|---|
| **Accountable** | AE until the handoff is accepted; CSM after acceptance |
| **Sales obligations** | Submit the **Deal Handoff Brief** (template in §5) within [1 business day] of closed-won. Schedule the kickoff with the customer within [3 business days] of closed-won, with the CSM invited. |
| **CS obligations** | Accept or reject the brief within [2 business days]. A rejection must name the missing items. Once accepted, CS owns the customer's success plan. |
| **Information exchanged** | Deal Handoff Brief: business goals in the customer's words, success criteria, promised items with status, decision maker and champion, named stakeholders, contract terms that affect delivery, known risks, anything said in the sales cycle that is *not* promised. |
| **Handoff done when** | CSM has accepted in writing, the kickoff is booked, and the Commitment Check items are in the onboarding plan. |

### Stage 3: Onboarding (time to first value)

| | |
|---|---|
| **Accountable** | CSM (with a named Onboarding Specialist if you have one) |
| **Sales obligations** | Attend the kickoff. Do not make new commitments during onboarding without a CS and Product check. Tell the CSM within [1 business day] if the customer raises a new request in a sales conversation. |
| **Support obligations** | Assist with technical setup. Tag all setup tickets with the account ID and `onboarding`. Report any setup blocker that is longer than [2 business days] to the CSM. |
| **Information exchanged** | Onboarding plan with milestones and dates; weekly status note; any promised item whose date changes (sent to AE the same day). |
| **Milestone definition** | Time-to-first-value is reached when [the customer completes X, e.g. first live integration sync and first report used by a non-admin user]. Target: [within 30 days of kickoff]. |

### Stage 4: Ongoing support

| | |
|---|---|
| **Accountable** | Support for ticket resolution. CSM for the account relationship and for whether the account is at risk. |
| **Support obligations** | Tag every ticket with account and severity. Send the CSM a note within [1 business day] for any Sev1 or Sev2 ticket, and for any ticket reopened once. Post weekly ticket themes for accounts the CSM owns. |
| **CSM obligations** | Be the customer's single point of contact for status on escalations. Review open Sev2 and Sev3 tickets on the accounts they own weekly. |
| **Sales obligations** | Route all customer-reported product problems to Support, not to Slack DMs or personal email. Do not tell the customer when a fix will land. |
| **Information exchanged** | Ticket tags and severity; escalation brief (§4); weekly account health update in the CRM. |

### Stage 5: Renewal risk

| | |
|---|---|
| **Accountable** | CSM for risk call and renewal plan (per A1) |
| **AE obligations** | Join the renewal risk call at T-120 and T-90. Own the commercial path: pricing, term, and any scope change. Do not discuss renewal price with the customer before the CSM has reviewed the health status for the account. |
| **Support obligations** | Provide a 90-day summary of ticket volume, severity, and open problems on the account, one week before T-90. |
| **Information exchanged** | Renewal Risk Card (§5): health color and reason, adoption metrics, stakeholder coverage, open escalations, commercial position, agreed actions with owners and dates. Renewal forecast category: *Commit / Best case / At risk*. |
| **Rule** | A renewal can be moved to *At risk* by either owner. It can only move back to *Commit* when both the CSM and the AE agree in writing. |

### Stage 6: Churn review (after the fact)

| | |
|---|---|
| **Accountable** | RevOps facilitator (neutral owner of the review and the record) |
| **Sales and CS obligations** | Each team brings the timeline of signals and actions for each churned account. Each team names its own actions honestly, including missed ones. |
| **Information exchanged** | Churn Record (row in `sample-churn-log.csv`, format in §6). |
| **Output** | Each preventable churn produces one process change with a named owner and date. |

---

## 3. Escalation triggers and severity levels

### 3.1 Triggers (any one fires the rule)

**Support-raised:**
- Production outage, data loss, data integrity problem, or security concern for any customer (goes to Sev1 immediately, and to Security if relevant).
- Sev2 ticket open longer than [2 business days] without a fix or a workaround.
- The same issue reported by [3] or more accounts within [14 days].
- A ticket reopened twice.
- Customer asks for an executive or says they will cancel.

**CS-raised:**
- Health status moves to red.
- Champion or economic buyer leaves, with no second contact identified.
- Product usage down more than [40%] over [30 days].
- Renewal within [60 days] and health is not green.
- A detractor NPS or CSAT response from a Mid-market or Enterprise account.

**Sales-raised:**
- A promised item is at risk of slipping or was found to be unconfirmed.
- Customer says a sales commitment is not being honored.
- Customer raises a new requirement that could change the contract or the renewal price.

**Any team-raised:**
- Missed promised date on any Confirmed item.
- Payment failure or contract dispute on an account in renewal.

### 3.2 Severity levels and response targets

| Severity | Definition (examples) | Owner named within | Customer first update | Internal status cadence | Customer update cadence | Resolution target |
|---|---|---|---|---|---|---|
| **Sev1 Critical** | Production down or data at risk for any customer; security incident; 3+ Enterprise accounts blocked; executive-level churn threat on an account over [$X ARR] | 30 min (A4) | 2 hours | Every 2 hours | Every 2–4 hours or per contract SLA | Workaround in [4 hours]; fix or plan in [1 business day] |
| **Sev2 High** | Key workflow blocked for one customer with no workaround; contracted promise broken; SLA at risk; renewal ≤60 days and health red | 4 business hours | 1 business day | Every 4 business hours | Daily | Workaround in [2 business days]; fix or dated plan in [5 business days] |
| **Sev3 Medium** | Problem with a workaround; degraded but functional; account health yellow; non-urgent feature gap | 1 business day | 2 business days | Daily | Every 2 business days | Dated plan in [10 business days] |

**"Owner named" means a person has accepted the escalation and posted in the ticket.** It does not mean they have started work.

### 3.3 Severity can change

- Either team can raise severity. Lowering severity needs the Resolution Coordinator's agreement and a note in the ticket.
- De-escalate when the workaround unblocks the customer, the root cause is support-resolvable, or new information changes the impact. Tell the customer and the team that received the escalation.

---

## 4. Who coordinates resolution

| Situation | Resolution Coordinator | Supporting roles |
|---|---|---|
| Customer-facing issue, technical or mixed | **CSM** owns the customer conversation and the decision on what to tell the customer | Support Lead or delegate (technical); AE (if commercial impact); Engineering/Product (fix) |
| Pure technical Sev1 incident (no commercial or relationship dimension yet) | **Support Incident Lead** for the duration of the incident | CSM is informed within 30 minutes and takes over the customer message |
| Commercial or contract dispute | **AE** owns the commercial outcome | CSM owns the relationship and the facts; Support provides technical status |
| Unclear who owns it | **Customer Success Lead** decides within 1 hour and records it | Both team leads informed |

**The Resolution Coordinator is responsible for:** naming the owners of each open action, keeping the escalation brief current, running the follow-up cadence, and closing the loop with the customer.

**Escalation brief** (posted in the ticket or CRM; one page, same structure every time):
1. One-line summary and severity
2. Customers and impact (count, ARR affected, workflow blocked)
3. Timeline (first report, last customer update, next update due)
4. What has been tried and what was ruled out
5. Reproduction steps if it is a bug (exact steps, environment, frequency, evidence)
6. The specific ask: *investigate*, *fix*, *decide*, or *approve an exception*, with a deadline
7. Customer expectation and escalation risk

---

## 5. Templates

### 5.1 Deal Handoff Brief (AE → CSM, within 1 business day of closed-won)

```
Account:                       Contract ID / Term / Start:
Customer goals (their words):
Success criteria (measurable):
Decision maker:                Champion:            Other stakeholders:
Promised items:      [item | status: Confirmed / Unconfirmed | status owner | date confirmed]
Commercial terms that affect delivery (discounts, custom terms, pilot conditions):
Known risks or concerns raised in the sales cycle:
Things said that are NOT promised:
Kickoff date booked:
CSM accepts / rejects (name, date, reason if rejected):
```

### 5.2 Renewal Risk Card (CSM, at T-120 and T-90; AE co-signs)

```
Account / Renewal date / ARR:
Health (Green / Yellow / Red) and the single biggest reason:
Adoption: [active users vs. licensed], [key workflow usage trend]
Stakeholders: [champion status, economic buyer engaged? Y/N, second contact? Y/N]
Open escalations and severity (from Support):
Promised items still open (from Commitment Check):
Commercial position (AE): [price/term expectation, any scope change]
Forecast: Commit / Best case / At risk
Agreed actions: [action | owner | due date]
Both owners' signatures (CSM and AE) for any move to Commit
```

### 5.3 Churn Record (one row per churned account, for the monthly review)

See `sample-churn-log.csv` for filled-in examples. Columns:

| Column | Meaning |
|---|---|
| `first_warning_date` | First date any team recorded a risk signal |
| `warning_source` | Which team or system raised it |
| `action_agreed` / `action_done` | What was agreed, and whether it was done (Y/N/Partial) |
| `last_control_stage` | The stage where the outcome could still have changed (Stage 1–5 per §2) |
| `primary_reason` | Customer's stated reason, or the reason the evidence supports |
| `classification` | Preventable / Partially preventable / External (per §7) |
| `process_change` | The one change proposed, or "none" |

---

## 6. Shared metrics (designed to discourage blame and gaming)

Rules for all metrics:
- **Every metric has two owners** (one per team), and both teams review it together.
- **No individual scorecards** for the first two quarters. Use team-level numbers.
- **Pair each metric with a counter-metric** so it cannot be gamed in one direction.

| Metric | Definition | Owners | Counter-metric / guardrail |
|---|---|---|---|
| **Gross revenue retention (GRR)** | ARR retained from the starting cohort, excluding expansion | Both | Expansion rate (so retention is not bought by under-selling, and expansion is not bought by over-selling) |
| **Preventable churn rate** | Churned ARR classified Preventable or Partially preventable ÷ total churned ARR, per quarter | Both (judged by RevOps) | Total churned ARR (so the rate cannot be lowered by reclassifying everything as External) |
| **Commitment accuracy** | % of Confirmed promised items delivered by the confirmed date | Sales and Product/Support | % of promises marked Unconfirmed (so Sales cannot avoid commitments by never confirming, and Support cannot avoid by never confirming) |
| **Handoff acceptance time** | Median business days from closed-won to CSM written acceptance, and % of briefs accepted first time | Sales (submit) and CS (accept) | Kickoff held within 3 business days (so fast acceptance without real review is not rewarded) |
| **Time to first value** | Median days from kickoff to milestone (§2, Stage 3) | CS and Sales | Share of accounts at the milestone within [30 days] |
| **Escalation SLA attainment** | % of Sev1/2/3 escalations where the owner was named and the customer was updated on time | Support and CS | Number of escalations reopened within [7 days] (so speed is not bought by premature closure) |
| **Renewal forecast accuracy** | Forecast category at T-90 vs. actual outcome | Both | Count of renewals moved to *At risk* at T-90 that later closed (so risk calls are not suppressed to look good) |
| **Early-warning coverage** | % of red-health accounts with an agreed action and owner within [5 business days] of flag | CS | Monthly audit of 5 random green-health accounts (so green is not a default) |

**Gaming checks:** Each month, RevOps audits 5 random accounts for health-color accuracy and 5 random churn classifications for evidence. Any classification without evidence is reopened.

---

## 7. Preventable, partially preventable, or external churn

Answer the four evidence questions in order. Stop at the first answer that settles it.

1. **Was there a signal before the churn?** (Usage drop, detractor score, missed promise, unresolved Sev1/2, champion left.) If no → go to step 4.
2. **Was the signal raised, by whom, and when?** If the signal was visible ≥ [30 days] before the churn and nobody raised it → Preventable.
3. **Was an action agreed, and was it done in time?** If agreed and done, but it did not work and no reasonable further action within the teams' control existed → Partially preventable. If agreed but not done, or done too late → Preventable.
4. **Would a reasonable action within either team's control likely have changed the outcome?** If yes → Partially preventable (if the action needed resources beyond either team) or Preventable (if within the teams' control). If no → External.

### Typical External causes (confirm with the customer or public record, not with the team's opinion)
- Acquisition, merger, or bankruptcy of the customer
- Budget eliminated by a documented company-wide decision, with no product alternative accepted
- Customer's business closed or exited the market we serve
- Customer switched to a competitor for a reason our product cannot match, and the decision was made before our most recent interaction

### Things that are **not** external by default
- Champion left the company (partially preventable if the account had only one contact)
- Customer lost to a competitor after a broken promise
- Customer churned after a Sev1/Sev2 that went unresolved for longer than the target
- "Product wasn't a fit" when the fit gap was known at the time of sale

**Rule:** The churn review decides the class. The team that owned the account at the time does not decide it alone, and no team can move a churn into External without the evidence in the Churn Record.

---

## 8. Disagreements: how they get decided

1. **Named owners talk first.** The two people involved (for example CSM and AE) try to agree within **1 business day**, and write the agreed answer in the account record.
2. **Joint call with leads.** If no agreement after 1 business day, both team leads meet within **1 business day** with the facts, and decide within **2 business days**.
3. **Tie-breaker.** If the leads still disagree, the **Customer Success Lead** decides any question about customer commitments, support, or relationship. The **Sales Lead** decides any question about pricing, contract terms, or quota treatment. The **[COO/VP who owns both teams]** decides anything that spans both and is not resolved by the above within **2 business days**.
4. **Decide on customer outcome, not blame.** The question is "what gives the customer the best next step we can deliver?" not "whose fault was this?"
5. **Record.** Every decision goes in the decision log (date, question, decision, decider, reason). The log is reviewed at the monthly churn review.
6. **Interim rule.** While a disagreement is open, the Resolution Coordinator (§4) keeps the customer updated and does not promise anything the disagreement is about.

---

## 9. Review cadence

| Forum | Frequency | Length | Attendees | Purpose |
|---|---|---|---|---|
| **Account risk huddle** | Weekly | 30 min | CSM(s), AE(s), Support Lead, RevOps as needed | Review red-health accounts, open Sev1/Sev2, renewals inside 90 days; assign actions |
| **Escalation review** | Weekly (can be combined with the huddle) | 15 min | Support Lead, CS Lead | Check SLA attainment and any escalation reopened or aged |
| **Churn and metrics review** | Monthly | 60 min | Sales Lead, CS Lead, Support Lead, RevOps (facilitator) | Classify churns, review metric pairs, audit gaming checks, review decision log |
| **Agreement review** | Quarterly (first at day 30 and day 60 of the pilot) | 45 min | Both team leads and the executive owner | Change thresholds, retire or add a metric, decide on the assumptions in §1 |

**Pilot:** Run for one quarter. At day 30, confirm the handoff brief is being used and accepted. At day 60, check the escalation SLA data. At day 90, decide whether to keep, change, or drop each rule.

---

## 10. Sample customer-risk scenario (fictional)

**Account:** Brightpath Logistics (fictional), Mid-market, ARR $180,000, renewal date = day 0. The timeline is reviewed as of day −30, when the escalation is raised. AE: [Name], CSM: [Name], champion: Head of Operations.

**What happened (timeline):**

| Date (relative) | Event | Owner / source |
|---|---|---|
| Day −120 (sale) | AE promised a Snowflake sync "by first quarter" in the sales cycle. Product had not confirmed it. The item was not logged as Unconfirmed. | AE (Stage 1 breach) |
| Day −115 | Deal closed. Handoff brief submitted 4 business days late. The Snowflake item is listed as "Confirmed" with no date. | AE (Stage 2 breach) |
| Day −110 | CSM accepted the brief without checking the item status. | CSM (Stage 2 gap) |
| Day −95 | Onboarding kickoff slipped 8 business days. Setup blocked on a permissions question. | Support and CSM (shared; Support ticket not tagged `onboarding`) |
| Day −80 | Sync ticket opened, Sev2. Support replied in 2 business days with a workaround. Ticket was not sent to the CSM. | Support (Stage 4 breach: no CSM note) |
| Day −70 | Champion left the company. Account had no second contact. | Customer event; CSM not yet notified |
| Day −60 | Usage down 52% over 30 days. Health turned red. The red status was raised in the weekly huddle but no action owner was named. | CSM (trigger fired; no owner) |
| Day −45 | Ticket reopened for a second time. Customer asked whether the Snowflake sync would be delivered. AE said "we are working on it" without a date. | Support (reopen trigger) and AE (Stage 1 pattern repeated) |
| Day −30 | Escalation brief created at Sev2. Engineering confirmed the Snowflake sync is not on the roadmap for another two quarters. | Support Lead (coordinator is CSM per §4) |
| Day −90 (T-90) | Renewal forecast set to "Commit" on a verbal yes from the champion. The forecast was not re-set when the champion left at day −70. | AE and CSM (forecast not re-set on champion departure) |

**How the agreement would have handled it:**

- **Stage 1:** The Commitment Check would have stopped the Snowflake promise from being made as a dated commitment. The item would have been flagged Unconfirmed in writing.
- **Stage 2:** The handoff brief would have been due within 1 business day, and the CSM would have rejected it because the item had no status owner or date.
- **Stage 3:** The setup blocker would have reached the CSM within 2 business days under the Stage 3 obligation.
- **Stage 4:** The Sev2 trigger (reopened ticket, promised item at risk) would have fired at day −80, and the CSM would have owned the customer conversation from that point.
- **Stage 5:** The red-health trigger at day −60 would have required a named owner and an action within 5 business days. The champion-departure trigger would have required a second contact.
- **Churn review:** Classification by §7. The signal existed before the churn (usage, champion departure, reopened ticket). The action was not agreed. The promise was broken. Result: **Preventable**. Process changes proposed: (1) Snowflake claim logged as Unconfirmed in the order form, (2) champion departure requires a named second contact within 10 business days, (3) red health requires a named action owner before the huddle ends.

**Outcome of the scenario:** Brightpath is recorded as churned at day 0 with a Preventable classification, and the three process changes are assigned in the monthly review.

---

## 11. Open questions for the first review

1. Who is the executive owner that both team leads report into (the tie-breaker in §8)?
2. Is Sev1 covered outside business hours? If not, Sev1 response targets must change.
3. What ARR threshold makes an account "high value" for the Sev1 definition?
4. Does Support have a CSM-equivalent for self-serve accounts, or should those be excluded?
5. Which system is the record for the handoff brief, the renewal card, and the churn record?
6. Do both teams accept the "Commit requires both signatures" rule in Stage 5?
