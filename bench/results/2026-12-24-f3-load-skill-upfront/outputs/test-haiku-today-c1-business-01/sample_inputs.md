# Sample inputs (test run, invented data)

Planning week: **Mon 28 Dec 2026 – Fri 1 Jan 2027** (holiday week). Today: Thu 24 Dec 2026.

## 1. Task list

| ID | Task | Owner role | Effort (person-days) | Business outcome | Deadline / trigger | Notes |
|----|------|-----------|----------------------|------------------|--------------------|-------|
| T1 | Fix checkout payment timeouts | Backend (A) + Frontend (B) | 3 (A 2, B 1) | Protects checkout revenue | None hard; ~4% of checkouts failing since 22 Dec | Root cause not yet confirmed |
| T2 | Year-end billing export for finance close | Data (C) | 2 | Finance can close FY books | Finance needs data by **Wed 30 Dec** (2 Jan latest) | Reconciliation with ledger required |
| T3 | Patch vulnerable logging dependency (high CVE) | Backend (A) | 1 | Removes known security exposure | Security asks for fix this week | Low risk if patched; compliance finding if not |
| T4 | Onboarding flow A/B test launch | Frontend (B) | 4 | Activation lift hypothesis for Q1 | Marketing wants launch by 11 Jan | Could slip one week without much loss |
| T5 | Refactor metrics dashboard queries | Data (C) | 5 | Faster dashboards; less tech debt | None | Nice to have |
| T6 | CSV export for top 3 customer accounts | Frontend (B) + Backend (A) | 2 (assumes endpoint exists) | Retains 3 accounts worth ~$240k ARR | Renewals **15 Jan**; need in customers' hands by 9 Jan | Needs endpoint check; +1 day if new endpoint |
| T7 | Alerting for failed nightly ETL jobs | Data (C) | 2 | Fewer silent data gaps | None | Reduces incident time |
| T8 | Document API v2 deprecation for partners | Ops/PM (D) | 1 | Partners migrate before cutoff | Partner notice must go out by 15 Jan | Can slip to week of 4 Jan |
| T9 | Review hiring take-homes (3 candidates) | Ops/PM (D) | 0.5 | Keeps candidates from dropping out | Candidates waiting since 18 Dec | Time-sensitive |
| T10 | Accessibility fixes from audit | Frontend (B) | 3 | Needed for external audit | External audit on **28 Feb** | Could move to 4 Jan week |
| T11 | Clean up old Slack bot code | Backend (A) | 2 | Minor maintenance | None | Candidate to drop |

## 2. Team availability (person-days, Mon 28 Dec – Fri 1 Jan)

| Role | Available days | Known absence / load | Effective days |
|------|---------------|----------------------|----------------|
| Backend (A) | 4 of 5 | On-call Mon–Fri (expect ~1 day of interrupts) | 3 |
| Frontend (B) | 4 of 5 | Off Fri 1 Jan (public holiday) | 4 |
| Data (C) | 4 of 5 | Off Mon 28 Dec (family commitment, half-day returns Tue) | 4 |
| Ops/PM (D) | 3 of 5 | Off Thu 31 Dec – Fri 1 Jan | 3 |
| **Total** | **15** | | **14** |

Planning target: 70–80% of effective capacity for committed work, rest kept free for unplanned work.

## 3. Dependencies

- T1 needs the payments vendor's timeout config change (vendor ETA unknown; not in the plan).
- T6 depends on the existing `/export` endpoint supporting customer filters (unverified).
- T2 depends on finance confirming they accept a 30 Dec cut-off.
- T8 depends on legal approving partner notice wording.

## 4. Most important business outcomes this quarter

1. Protect checkout revenue (T1).
2. Close the FY books on time (T2).
3. Retain top 3 customer accounts at renewal (T6).
4. Clear security findings before the audit (T3, T10).
5. Grow activation in Q1 (T4).
