# SAMPLE INPUT - invented for test run, not real team data

**Week:** Mon 28 Dec 2026 - Fri 1 Jan 2027
**Company holiday:** Fri 1 Jan (treated as a non-working day)
**Working days:** Mon-Thu for most people (4 days)

| Person (role) | Raw days | Adjustments | Effective days |
|---|---|---|---|
| Backend 1 | 4 | None | 4 |
| Backend 2 | 4 | Out Wed 30 Dec (PTO) | 3 |
| Frontend 1 | 4 | Out Mon 28 Dec (PTO) | 3 |
| Data | 4 | On-call primary all week (about 1 day of interrupts) | 3 |
| Ops | 2 | Shared 50% with Platform team; 2 days allocated | 2 |
| Product/PM | 3 | Mon, Tue, Thu only (Wed is family day) | 3 |

**Total effective:** 18 days
**Planning rule:** commit to about 75% of effective days (about 13.5 days). The rest covers interrupts, on-call, and holiday-week slowdown.

**Known constraints**
- No one covers on-call except Data this week. Ops is reachable but at half capacity.
- Design team sign-off is due Wed 30 Dec. Legal review of notice wording is due Thu 31 Dec.
- Infra team has not yet granted log access (ticket INFRA-482).
