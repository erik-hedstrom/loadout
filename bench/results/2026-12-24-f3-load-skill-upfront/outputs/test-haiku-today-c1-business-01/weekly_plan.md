# Weekly plan: Mon 28 Dec 2026 – Fri 1 Jan 2027 (holiday week)

Source: `sample_inputs.md` (invented test data). Owners are **role placeholders** (Backend A, Frontend B, Data C, Ops/PM D); swap in names.

**Sprint goal:** Stop the checkout leak, close the FY books on time, and get the top 3 renewal accounts their CSV export before their 15 Jan renewals.

## Capacity

| Role | Effective days | Committed | Buffer kept | Notes |
|------|---------------|-----------|-------------|-------|
| Backend (A) | 3 | 3.0 | 0 | On-call all week. **No real buffer; see decision 1.** |
| Frontend (B) | 4 | 3.0 | 1.0 | Buffer for unplanned work and QA |
| Data (C) | 4 | 2.0 | 2.0 | Available Tue–Fri only; buffer also covers T7 stretch |
| Ops/PM (D) | 3 | 0.5 | 2.5 | Off Thu–Fri; buffer also covers T8 stretch |
| **Total** | **14** | **8.5 (61%)** | **5.5** | Stretch (T7 + T8) would bring load to 82%, the ceiling we accept |

Why 61% and not 75%: holiday week, one person on on-call, and one person out Mon morning. Committing to more than this would make the first unplanned bug break the plan.

## Ranked list

Ranking follows cost of delay first, then impact and effort. Scores were not summed. Each row's trade-off explains why it sits where it does.

### Commit (8.5 days)

| # | Item | Owner | Effort | Why this rank / trade-off | Cost of delay | Done when |
|---|------|-------|--------|---------------------------|---------------|-----------|
| 1 | **T1 Checkout payment timeouts** | A (lead), B | 3 (A 2, B 1) | Highest impact: about 4% of checkouts failing, so revenue lost every day it runs. Trade-off: ship a mitigation (longer timeout + client retry) first, then find the root cause. The vendor config change may not land this week. | Revenue loss each day; customer trust | Prod failure rate under 0.5% for 48 hours; regression test merged; vendor change confirmed, or workaround documented |
| 2 | **T2 Year-end billing export** | C | 2 | Hard date. C only has Tue–Wed before the 30 Dec cutoff, so it can't wait. Trade-off: reconciliation beats speed. If totals don't match the ledger, escalate to finance rather than ship. | FY close slips; finance escalation | Export totals match ledger to the cent; finance signs off by Wed 30 Dec |
| 3 | **T3 Patch logging dependency (high CVE)** | A | 1 | Small, but it's a known security exposure and an audit finding. Trade-off: it competes with T1 for A's time. Patch goes after the T1 mitigation ships, and only if T1 is stable. | Security exposure; audit finding | Scanner shows no high CVE on the dependency; deployed; security ticket closed |
| 4 | **T6 CSV export for top 3 accounts** | B (lead), A (endpoint check) | 2 | Protects about $240k ARR at 15 Jan renewals. Ranked above the onboarding test because the revenue at risk is bigger and the date is firm. Trade-off: effort assumes the existing endpoint supports the filters. If it doesn't, add 1 day and this slips. | Renewal risk; account loss | Feature complete and in staging; each account owner has seen a demo. Customer release set for the week of 4 Jan (before 9 Jan) |
| 5 | **T9 Hiring take-home reviews** | D | 0.5 | Small effort, and candidates are already waiting since 18 Dec. Losing candidates costs more than it saves to defer. | Candidate drop-off | Three reviews submitted; feedback sent by Wed 30 Dec |

### If capacity remains (stretch, in this order)

| # | Item | Owner | Effort | Trigger to start | Why it is stretch, not commit |
|---|------|-------|--------|------------------|-------------------------------|
| 6 | **T7 ETL failure alerting** | C | 2 | C's buffer untouched by Wed noon | Real value (fewer silent data gaps) but no date. Taking it removes all of C's buffer. |
| 7 | **T8 API v2 deprecation notice** | D | 1 | D's buffer untouched by Wed noon, and legal has approved the wording | Deadline is 15 Jan, so the week of 4 Jan still works. Depends on legal, which is outside our control. |

If both stretch items start, the team is at 82% load with no buffer. Only do that if nothing unplanned has come up by Wednesday.

### Defer

| Item | Effort | Why defer | Earliest slot | Risk of deferring |
|------|--------|-----------|---------------|-------------------|
| **T4 Onboarding A/B test** (B) | 4 | Frontend has no room this week. Launching a week later shortens the test window but doesn't lose the outcome. | Week of 4 Jan (needs decision 3) | Q1 activation read-out gets thinner |
| **T10 Accessibility fixes** (B) | 3 | No hard date until the 28 Feb audit. | Week of 4 Jan or the week after | Low this week; becomes a problem if it slips past late January |
| **T5 Metrics dashboard refactor** (C) | 5 | Tech debt with no deadline and no outcome this quarter. | Q1 planning | None this quarter |
| **T11 Slack bot cleanup** (A) | 2 | Maintenance with no outcome. | Drop, or move to backlog | None |

## Owner and completion checklist (this week)

- [ ] A: T1 mitigation shipped Mon–Tue; T3 patched by Thu 31 Dec (if A is still working; otherwise the week of 4 Jan)
- [ ] B: T1 client retry Mon–Tue; T6 built and in staging by Wed 30 Dec
- [ ] C: T2 export reconciled and signed off by finance by Wed 30 Dec
- [ ] D: T9 feedback sent by Wed 30 Dec; T8 wording sent to legal Mon if stretch is possible
- [ ] Everyone: daily 10-minute check-in Mon–Wed; log every unplanned item against the buffer

## Risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| On-call interrupts take A's time | T1 and T3 slip; T6 endpoint check delayed | Decision 1: move on-call for 31 Dec–1 Jan to C or B. Mitigation: B checks the endpoint Monday if A is busy. |
| Vendor timeout change doesn't land | T1 root cause stays open | Ship client-side mitigation first; keep the vendor ticket open and escalate Monday |
| Finance rejects the 30 Dec cutoff or reconciliation fails | T2 misses the close | Confirm the cutoff Monday; escalate early, don't wait for the deadline |
| CSV endpoint lacks the needed filters | T6 grows by 1 day | Check Monday; if short, cut the scope to a fixed export and tell account owners |
| Unplanned bug uses all of B's buffer | T6 QA gets squeezed | Freeze T6 scope now; hold release if staging QA isn't done by 7 Jan |
| Public holiday (1 Jan) and low staffing | Anything needing review waits | Get all reviews and merges done by Wed 30 Dec |

## Decisions needed from you

1. **On-call for 31 Dec–1 Jan.** A is on-call and already committed to 3 days of work. Can we move on-call to C (who has buffer) or accept that T3 moves to the week of 4 Jan? *My recommendation: move on-call to C.*
2. **T1 mitigation before root cause.** Are you comfortable shipping a longer timeout and client retry without confirmed root cause? It's reversible, but it does add risk. *My recommendation: yes, with a rollback plan.*
3. **T4 onboarding test date.** Is the 11 Jan launch date fixed (for example, committed to marketing)? If yes, T4 has to take the week of 4 Jan, and that conflicts with T10 and T6 QA. The options are a contractor for T10, or accepting a slip to late January. *I need you to pick one.*
4. **T6 endpoint.** Do you know whether the existing export endpoint supports customer filters? If not, +1 day on A (which we don't have), so either we drop a commit item or accept the slip.
5. **Accessibility deadline (T10).** Is the 28 Feb audit firm, and is a 2-week slip acceptable?
6. **Drop T11 and T5 entirely?** I've recommended deferring or dropping them. Confirm, so they don't get re-added silently.
7. **Finance cutoff (T2).** Does finance accept 30 Dec as the data cutoff, or do they need 2 Jan? This sets how much slack C has.
