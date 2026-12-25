# Sales and Support Operating Agreement

**Status:** Draft for discussion · **Proposed pilot:** 4 January to 2 April 2027 · **Review:** 5 April 2027

**Purpose:** Keep customers and get them the value they bought. Every customer problem has one named owner, and the other team has stated duties to help.

## 1. Assumptions to confirm

| # | Assumption | If wrong |
|---|---|---|
| A1 | **Sales owns renewals.** The account's sales rep (account owner) is accountable for the renewal date, forecast, terms and signature. Support is accountable for service health and supplies evidence, but carries no renewal quota. | If a Customer Success team owns renewals, it takes the Sales role in stage 5. |
| A2 | There is no separate Customer Success or implementation team, so **Support owns onboarding.** | Move stage 3 to that team. |
| A3 | A **General Manager or COO** who manages both leads can make final decisions. | Name another person with authority over both teams. A sales or support leader should not decide their own disputes. |
| A4 | Support works business hours, Monday to Friday, with no formal on-call. | Tighten the times in section 4 if you have 24/7 cover. |
| A5 | A Product contact can respond to escalations. | Agree one before the pilot. Many churn causes cannot be fixed by either team. |

## 2. Working principles

1. **One accountable person per stage**, named on the account record. A team name is not an owner.
2. **Fix first, assign cause later.** Customer action never waits for a disagreement about fault.
3. **Raising a risk early is never counted against anyone.**
4. **If it is not on the account record, it was not handed over.** Use one shared record, such as your CRM.

## 3. Responsibilities by stage

| Stage | Accountable | Other team's obligations | Information exchanged |
|---|---|---|---|
| **1. Sales promises** | Sales rep | Support reviews any non-standard commitment within 2 business days and answers yes, yes with conditions, or no. | Promised features, integrations, dates and service levels; customer's definition of success; known gaps |
| **2. Customer handoff** | Sales rep, until Support accepts | Support accepts or returns the handoff within 2 business days, listing what is missing. Sales joins the kickoff. | Handoff record (below) |
| **3. Onboarding** | Support onboarding owner | Sales attends the first checkpoint, handles scope or contract questions, and keeps the executive sponsor engaged. | Plan, milestones, first-value date, blockers, stakeholder changes |
| **4. Ongoing support** | Support case owner | Sales tells Support about commercial changes and customer concerns within 1 business day. Sales does not promise fixes or dates without Support or Product agreement. | Open severe cases, repeat issues, usage trend, sentiment, upcoming events |
| **5. Renewal and renewal risk** | Sales rep (A1) | Support gives a health summary 120 days before renewal and owns agreed service actions. Sales shares renewal status and customer objections. | Renewal date, revenue at stake, health, risks, action plan, decision-maker |
| **6. Churn review** | Support lead and Sales lead alternate as facilitator; **GM is accountable** for completion | Both teams bring facts within 5 business days of the loss notice and accept actions. The review happens within 10 business days. | Timeline, original promises, cases, contacts, customer's stated reason, classification |

### Handoff record (required to accept)

- Why the customer bought, and how they will judge success
- Products, scope, contract value, start and renewal dates
- Every non-standard promise, with Support's review result
- Decision-maker, daily contact and executive sponsor
- Target first-value date
- Known risks and technical constraints

If a handoff is returned, Sales has 2 business days to complete it. Onboarding still starts on schedule.

## 4. Escalation process

### Severity and triggers

Use the highest level that matches. Anyone in either team may escalate.

| Level | Triggers (any one) |
|---|---|
| **S1: Critical** | Customer cannot use a core function and has no workaround · suspected security or data incident (also follow the incident process) · written or verbal intent to cancel or not renew, with renewal 120 days away or less |
| **S2: High** | Major function impaired, workaround exists · a promise made at sale cannot be met · onboarding milestone more than 10 business days late · intent to cancel with renewal more than 120 days away · same issue 3 times in 30 days |
| **S3: Watch** | Usage down 30% or more over 30 days · decision-maker or sponsor leaves · two consecutive poor satisfaction scores · renewal within 120 days with no contact in 30 days |

These thresholds are starting points. Adjust them after the pilot.

### Response targets

Times are business hours or days. They are targets for response and planning, not promises of resolution.

| | S1 | S2 | S3 |
|---|---|---|---|
| Coordinator acknowledges and is named | 1 hour | 4 hours | 1 day |
| First customer contact | 2 hours | 1 day | 5 days |
| Written action plan | 4 hours | 2 days | 5 days |
| Internal updates | Daily | Twice weekly | Weekly |
| Customer updates | As promised, at least daily | At least weekly | As agreed |

### Who coordinates

| Main issue | Coordinator |
|---|---|
| Product, technical or service failure; onboarding delay | Support case or onboarding owner (Support lead for S1) |
| Promise, price, contract or cancellation intent | Sales rep (Sales lead for S1) |
| Mixed or unclear | For S1, Support lead. Otherwise whoever opened it, until the leads reassign within 4 hours. |

The coordinator runs the plan, collects updates and keeps **one voice to the customer**. The other team still owns its actions. If the coordinator is away, their lead takes over or names a backup.

### Escalation record

Customer · severity · trigger and evidence · coordinator · revenue and renewal date · customer impact · actions (owner, due date) · next customer update · decision needed

### Closing

Close when the agreed actions are done, the customer has been told, and the coordinator has recorded the outcome. If renewal risk remains, lower the severity but keep it open.

### Unresolved disagreements

1. Both sides write the decision needed, the facts, and their recommendation (half a page).
2. The team leads decide within **4 business hours for S1** and **2 business days otherwise**.
3. If they cannot, the GM decides within **1 further business day** and records the reason.
4. While waiting, the coordinator takes any reasonable, reversible step that protects the customer. Refunds, contract changes and roadmap commitments still need their normal approver.

## 5. Sample customer-risk scenario

*Fictional customer and figures.*

**Northwind Logistics** pays $48,000 a year and renews on 31 March 2027. The sales note says "ERP sync included." Northwind expected an automatic daily sync; the product offers only a weekly file import. On Monday 11 January at 09:00 their operations director writes: "If we're still doing this by hand in March, we won't renew."

| When | Action | Owner |
|---|---|---|
| Mon 09:00 | **S1:** stated intent not to renew, 79 days out. Cause is a sales promise. | Whoever receives it |
| By 10:00 | Acknowledge and take coordination | Sales lead |
| By 11:00 | Call Northwind, confirm the need, make no unapproved promise | Sales lead with Support |
| By 13:00 | Written plan: workaround this week; Product assessment by 15 January; options to Northwind by 19 January | Sales lead |
| This week | Set up and test an assisted import | Support case owner |
| By 15 January | State whether daily sync is feasible, and when | Product contact |
| By 19 January | Offer approved options: delivery date, partner connector, revised terms or exit | Sales rep |

**Likely disagreement:** Support says Sales oversold; Sales says Support should have raised it at onboarding. Neither delays the plan. The review later checks whether the promise was reviewed (stage 1) and accepted knowingly (stage 2), and fixes whichever control failed.

**If Northwind leaves:** classify as **preventable**, because an unverified promise caused the loss and a pre-sale check was available. If instead Northwind had been acquired and moved to the parent company's system, with no earlier warning signs, classify it as **outside company control**.

## 6. Churn classification

Record the customer's stated reason and the evidence separately, then choose one category.

| Category | Test | Examples |
|---|---|---|
| **Preventable: Sales or Support** | A team had the information, a reasonable action and enough time, and the action was missed | Unverified promise, incomplete handoff, ignored warning, late renewal contact |
| **Preventable: company** | The company could have prevented it, but not these two teams alone | Product gap, pricing, reliability, billing |
| **Outside company control** | No reasonable company action would have changed the result | Customer closes, is acquired, or loses budget entirely; legal or regulatory change |
| **Unknown** | Evidence is not enough | No response from customer |

- More than one contributing cause is allowed. Choose one primary category and list the process failures, even when the loss was unavoidable.
- "Budget" or "price" alone does not prove a loss was outside your control. Ask what the money went to.
- Assign causes to process steps, not individuals. Reviews are not used for discipline.
- If the leads disagree, the GM decides. Unknown stays unknown rather than being guessed.

## 7. Shared metrics

Both teams see and own the same figures. Use the first 90 days to set baselines before setting targets.

| Metric | Definition | Guard against gaming |
|---|---|---|
| **Gross revenue retention** (primary) | (Starting recurring revenue − churn − downgrades) ÷ starting recurring revenue, for a fixed group of customers | Expansion cannot hide losses. Report customer count too. Track renewal discounts and short extensions beside it. |
| **Surprise churn rate** | Lost customers with no risk flag at least 60 days before the loss notice or renewal date, whichever is earlier ÷ all lost customers | Rewards early flags. Exclude none, including outside-control losses. |
| **Time to first value** | Median days from signature to the agreed first-value milestone, plus the number still waiting | Customer confirms the milestone. The clock starts at signature, so neither team can delay the start. |
| **Clean handoff rate** | Handoffs accepted first time with no missing promise found in the next 90 days ÷ all handoffs | Quick acceptance does not count if gaps appear later. |
| **Escalations on time and resolved** | Share meeting plan targets, shown with share reopened within 30 days | Sample 5 closed or downgraded cases monthly to check severity and closure. |

Do not rank the two teams against each other or pay bonuses on the preventable-churn label. That would reward arguing about classification.

## 8. Review cadence

| Meeting | Length | Who | Agenda |
|---|---|---|---|
| Weekly risk review | 30 min | Both leads, coordinators | Open S1 and S2, overdue actions, renewals in 120 days |
| Monthly churn review | 60 min | Both leads, GM, Product | Classifications, repeat causes, metrics, no more than 3 improvement actions |
| Quarterly agreement review | 45 min | Both leads, GM | Thresholds, response times, ownership, workload |

## 9. To decide with both team leads

1. Are assumptions A1 to A5 correct? Who are the named GM and Product contacts?
2. Can each team meet the S1 times, including during holidays and absences?
3. Which promises count as non-standard and need Support review?
4. Does the 120-day renewal window match your sales cycle?
5. Which system holds the account and escalation records?
6. For existing customers, who will add owners and renewal dates before the pilot starts?

**Agreed for pilot:**

Sales lead: ______________  Support lead: ______________  GM: ______________  Date: ________
