# Weekly Plan: Mon 28 Dec 2026 - Fri 1 Jan 2027 (holiday week)

> **Test run.** All inputs are invented samples in `inputs/`. Replace them with your real task list, availability, and dependencies, and this plan will need re-ranking. Names are roles (Backend 1, Ops, etc.) because no names were provided.

## 1. Summary

- **Sprint goal:** Stop active customer harm (duplicate charges), keep the API and the Sunday 3 Jan certificate expiry from causing an outage, and meet the two external dates (GDPR SLA and Finance close). Keep the API v2 deprecation notice on schedule.
- **Commit:** 10.0 person-days against about 13.5 plannable (74% of plannable, about 56% of raw effective capacity). The gap is the buffer for interrupts, which is needed in a holiday week.
- **Stretch:** taken only if the named condition is met. Ordered.
- **Defer:** everything that has no date this quarter. Nothing deferred has a consequence this week.
- **Biggest risk:** Data has no slack. Its only buffer is on-call. See Decision D1.

## 2. Assumptions

| Assumption | If wrong |
|---|---|
| "Next week" = Mon 28 Dec to Fri 1 Jan. Fri 1 Jan is a company holiday. | Re-plan the days. |
| Planning rule: commit to about 75% of effective days. | Change the buffer rule. |
| Design sign-off arrives Wed 30 Dec. Legal review of the API v2 notice arrives Thu 31 Dec. | Move T03 and T08 (see D3 and D5). |
| Only Data is on-call this week. | Move T04 and T06 (see D1). |
| Effort estimates are in person-days and include testing. | Re-estimate the top 5. |

## 3. Scoring and tradeoffs

I ranked by judgment, not by a formula. Impact and urgency are on a 1-5 scale. The score column is a sanity check only.

| Rank | ID | Task | Impact | Urgency | Effort (d) | Cost of delay | Why it sits here |
|---|---|---|---|---|---|---|---|
| 1 | T02 | Rotate API keys and renew TLS cert | 5 | 5 | 0.5 | Outage for API customers on Sun 3 Jan | Hard date, tiny effort. Doing it late creates an outage that lands on a weekend with no one watching. |
| 2 | T01 | Fix duplicate charges (webhook retries) | 5 | 5 | 3.0 | Each day adds double charges, refunds, and tickets | Highest harm, and the cost grows daily. Ranked below T02 only because T02 has a fixed deadline and this does not. Mitigate first (see D4), then fix. |
| 3 | T05 | Clear GDPR deletion backlog | 4 | 5 | 1.0 | Oldest request breaks the 30-day window on 6 Jan | Legal exposure with a hard date. Cheap. |
| 4 | T04 | Year-end revenue report | 4 | 4 | 2.0 | Finance close slips 1+ days | External deadline 5 Jan. Data is on-call, so it must start Monday. |
| 5 | T08 | API v2 deprecation notice | 4 | 4 | 1.0 | Cutoff date or contract terms slip if notice is late | The 30-day notice window pins the send date to 8 Jan. Depends on Legal, so it can slip only so far. |
| 6 | T03 | Pricing page A/B test | 4 | 4 | 2.0 | Test starts late; Q1 read loses about a week | Revenue value is in the learning window, not the day. Gated on design sign-off. A slip of a few days costs less than the items above. |
| 7 | T09 | On-call runbook update | 3 | 3 | 0.5 | Slower response in the next rotation | Cheap, and the on-call risk is real. Due before the rotation starts Sat 2 Jan. |
| 8 | T06 | Diagnose latency regression | 3 | 3 | 1.0 | Slowness continues; churn risk builds slowly | Stretch only. Needs INFRA-482 access and Data has no spare time. |
| 9 | T10 | Accessibility fixes, signup form | 3 | 2 | 2.0 | Audit findings remain open | No known deadline. Quick wins are stretch. Full fix is deferred. |
| 10 | T12 | Runtime upgrade, scoping only | 2 | 2 | 0.5 | Security exposure grows slowly | Scoping is cheap and sets up Q1 work. The full upgrade is deferred. |
| 11 | T13 | Onboarding email draft | 2 | 1 | 1.0 | Small activation drop over time | Stretch: draft only, once T08 is sent. |
| 12 | T07 | Fix dashboard latency | 3 | 2 | 2.0 | Slowness continues into January | Needs T06 diagnosis first, so it is deferred. |
| 13 | T11 | Migrate cron jobs | 2 | 1 | 5.0 | Tech debt grows slowly | No near-term failure. Defer to week of 11 Jan. |
| 14 | T14 | Hiring admin tool | 1 | 1 | 5.0 | No direct business cost | Defer. |
| 15 | T15 | Refactor reporting module | 1 | 1 | 6.0 | Tech debt only | Defer. |

**Key tradeoffs**
- **T03 vs T08:** T08 has a legal dependency and a hard send window. T03 has a design dependency and a soft start window. I put T08 first. If Legal slips, T08 moves to Mon 4 Jan, and T03 keeps its slot.
- **T10 vs T03 for FE1's time:** Only one can run this week. T03 has a revenue-linked window. T10 has ongoing exposure but no known date. See D2.
- **Deferring T07 and T11 looks cheap but compounds.** Latency work gets harder once the regression is older. Cron migration gets riskier as more jobs are added. Both need a named Q1 slot, not an open backlog entry.

## 4. Ranked list

### Commit (10.0 days)

| # | ID | Task | Owner | Effort | Target day | Dependency | Completion criteria |
|---|---|---|---|---|---|---|---|
| 1 | T02 | Rotate API keys and renew TLS cert | Ops | 0.5 | Mon 28 AM | Prod access | New cert live and verified on all endpoints. Old keys revoked. 48h of logs show no traffic on old keys. Expiry date recorded in the renewal calendar. |
| 2 | T01 | Fix duplicate charges | Backend 1 | 3.0 | Mon 28 to Wed 30 | Payments sandbox | Mitigation (disable retry-on-timeout) live by Mon EOD. Root-cause fix merged, tested, and deployed by Wed 30. Duplicate charges for the last 7 days listed, and refund job handed to Finance. Zero new duplicates over 48h. |
| 3 | T05 | Clear GDPR deletion requests | Backend 2 | 1.0 | Mon 28 | Legal list (done) | All open requests processed. Oldest deleted first. Confirmation sent to Legal with a count and completion time. |
| 4 | T04 | Year-end revenue report | Data | 2.0 | Mon 28 to Wed 30 | Billing export | Report reviewed by Finance lead. Sent to Finance by Thu 31 with reconciliation notes. Known gaps listed. |
| 5 | T08 | API v2 deprecation notice | Product/PM | 1.0 | Draft Mon 28 and Tue 29; send Mon 4 Jan | Legal review by Thu 31 | Legal-approved text. Sent to all affected customers by Fri 8 Jan. Send receipt logged. Support FAQ published. |
| 6 | T03 | Pricing page A/B test | Frontend 1 | 2.0 | Build Tue 29 to Wed 30; launch Mon 4 Jan | Design sign-off Wed 30 | Variants built and QA'd. Tracking verified on a staging test. Launched Mon 4 Jan. Stop/rollback criteria written down before launch. |
| 7 | T09 | Update on-call runbook | Ops | 0.5 | Wed 30 | None | Payments and API sections updated. Reviewed by Data on-call and Backend 1. Live before Sat 2 Jan. |

Ops total: 1.0 of 1.5 plannable. Backend 2 total: 1.0 of 2.25. Product/PM total: 1.0 of 2.25.

### Stretch (only if the condition is met; taken in this order)

| # | ID | Task | Owner | Effort | Condition | Completion criteria |
|---|---|---|---|---|---|---|
| S1 | T06 | Diagnose latency regression | Data | 1.0 | T04 sent by Wed 30 and no on-call pages Mon or Tue | Written diagnosis with cause or top 3 candidates. Next step agreed. INFRA-482 status recorded. |
| S2 | T10 | Accessibility quick wins (signup form) | Frontend 1 | 1.0 | T03 build finished by Wed 30 | Top 5 audit findings fixed (labels, contrast, focus order). Rechecked with the audit tool. Remaining findings listed with owners. |
| S3 | T12 | Runtime upgrade scoping | Backend 2 | 0.5 | Always available for BE2 after T05 | Scope written: dependencies, blockers, rough estimate. Put on the Q1 list. |
| S4 | T13 | Onboarding email draft | Product/PM | 1.0 | T08 sent | Draft copy for review with Marketing. Not sent this week. |

Backend 1 has no stretch. If T01's root cause is large, Backend 2 covers the review and test work (see Risks).

### Defer

| ID | Task | Earliest revisit | Why it is safe to defer |
|---|---|---|---|
| T07 | Fix dashboard latency | Week of 11 Jan, after T06 | Depends on T06. Slowness is ongoing but not new. |
| T10 (rest) | Full accessibility fixes | Week of 4 Jan | No known deadline. Quick wins in S2. |
| T11 | Migrate cron jobs | Week of 11 Jan | No near-term failure. Needs a named Q1 slot. |
| T12 (rest) | Full runtime upgrade | Q1 planning | Scoping in S3. Security risk is slow-moving. |
| T13 (rest) | Onboarding email rewrite | January | Draft in S4. |
| T14 | Hiring admin tool | Q1 planning | No business cost this quarter. Confirm with stakeholders (D7). |
| T15 | Refactor reporting module | Unscheduled | Tech debt only. |

## 5. Day-by-day outline

| Day | Backend 1 | Backend 2 | Frontend 1 | Data | Ops | Product/PM |
|---|---|---|---|---|---|---|
| Mon 28 | T01 mitigation (AM), then root cause | T05 deletions | Out (PTO) | T04 start | T02 keys and cert (AM) | T08 draft |
| Tue 29 | T01 fix, tests | T05 done, S3 scoping | T03 build on draft | T04 review | Standby | T08 to Legal |
| Wed 30 (BE2 out) | T01 deploy behind flag, reconcile charges | Out (PTO) | T03 finish with design sign-off | T04 final, send to Finance | T09 runbook | Family day, no work |
| Thu 31 | T01 monitor, hand off refunds to Finance | Back Mon 4 Jan | T03 QA, go/no-go | On-call (if no stretch) | Monitor | Legal feedback, finalise T08 |
| Fri 1 Jan | Holiday | Holiday | Holiday | Holiday | Holiday | Holiday |
| Sat 2 - Sun 3 Jan | On-call (rotation) | | | On-call primary | | |
| Mon 4 Jan (next week) | | | T03 launch | | | T08 send |

Note: Backend 1 has no stretch this week. Backend 2 has about 1.25 days of slack, which covers review or test support for T01 if needed.

## 6. Risks and buffer

| Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| Data on-call incident during T04 | T04 slips past Finance close | Medium | Data on-call swaps with Ops for the day (D1). Finance gets a partial report Thu with gaps flagged. |
| T01 root cause larger than 3 days | Charges keep duplicating | Medium | Mitigation first. Backend 2 reviews and tests. Escalate to Payments owner Wed if no root cause by Tue EOD. |
| Design sign-off slips past Wed 30 | T03 launch moves | Medium | FE1 builds on draft. Decide the launch threshold (D3). |
| Legal review slips past Thu 31 | T08 send slips | Medium | Send Mon 4 Jan as planned. Hard stop Fri 8 Jan. Legal to confirm Mon 4 Jan coverage. |
| INFRA-482 not granted | T06 cannot start | High | T06 is stretch. No impact on commit. Ask Infra Mon AM. |
| Holiday absence and interrupts | Commit slips by a day | Medium | 3.5 days of slack across the team (BE2 1.25, PM 1.25, FE1 0.25, Data 0.25) plus Ops 0.5. |

## 7. Definition of done (for every committed item)

- [ ] Code reviewed and merged, or document or process change approved
- [ ] Tests passing, and the fix verified in production (for T01, T02) or in staging (for T03)
- [ ] Owner has posted the completion criteria result in the team channel
- [ ] Stakeholder sign-off where listed (Finance for T04, Legal for T05 and T08, Design for T03)

## 8. Decisions needed from you

| # | Decision | Options | My recommendation |
|---|---|---|---|
| D1 | Data has no slack. T04 and T06 depend on the one on-call person. | (a) Ops or Backend covers on-call for Mon-Tue. (b) Accept the T04 risk. (c) Drop T06 from stretch. | (a). Ops has 0.5 days of slack. A one-day swap protects the Finance date. |
| D2 | FE1 can do only one of T03 (pricing test) or T10 (accessibility). | Pricing test first, or accessibility first. | Pricing test first. Unless there is a legal or compliance date for accessibility that I do not know about. If there is, swap. |
| D3 | Design sign-off is due Wed 30. What happens if it slips? | (a) Launch Mon 4 Jan regardless. (b) Hold T03 to Wed 6 Jan. (c) Cancel the Q1 read. | (a) if sign-off arrives by Thu 31. Otherwise (b). The Q1 read is worth less than a clean test. |
| D4 | T01: ship mitigation first, or wait for the full fix? | (a) Mitigate Mon, fix Wed. (b) Fix first, no mitigation. | (a). Every day of duplicates is customer harm. Mitigation costs little. Payments owner must approve the change. |
| D5 | Can Legal review the API v2 notice by Thu 31 during the holiday? | (a) Yes. (b) No. Send Mon 4 Jan with reviewed text. | Ask Legal now. The send window still holds if review is by Fri 8 Jan. |
| D6 | Confirm 1 Jan is a company holiday, and whether anyone besides Data is on-call. | Confirm or correct. | Confirm before Mon 28. The plan assumes both. |
| D7 | Confirm no stakeholder has asked for a date on the deferred items (T07, T11, T12, T14, T15). | Confirm or move any to commit. | Confirm with the stakeholders before Mon. |
| D8 | Refund handling for T01: who owns the refund job? | Finance, Support, or Backend 1. | Finance, with Backend 1 providing the list of affected charges. |

## 9. Next steps

1. Fill in real names for the roles, and replace the sample inputs with your real data.
2. Send D1, D3, D5, and D7 today (Thu 24 Dec). They depend on other teams being reachable over the holiday.
3. Mon 28, 9:00: standup covering T02 and T01 mitigation first.
4. Re-run the plan at mid-week (Wed 30) with actual progress. Move stretch in only if the condition holds.
