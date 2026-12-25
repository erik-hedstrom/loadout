# Policy Comparison: Acceptable Use of Company Systems Policy

**Note:** The folder was empty, so the three versions are sample inputs created for this test run (`inputs/`). The analysis below applies to those samples.

## Version order

Established from the version labels and effective dates in each document header:

| Order | File | Version | Effective date |
|---|---|---|---|
| 1 | `policy_v1.0_2024-01-15.md` | 1.0 | 2024-01-15 |
| 2 | `policy_v1.1_2025-03-10.md` | 1.1 | 2025-03-10 |
| 3 | `policy_v2.0_2026-06-01.md` | 2.0 | 2026-06-01 |

Comparisons: **v1.0 → v1.1** and **v1.1 → v2.0**.

## Change table

Section numbers refer to the newer version unless marked "(old)". Items marked ⚠ are ambiguous and are explained in the flags section.

| Versions | Section | Previous wording / meaning | New wording / meaning | Practical effect |
|---|---|---|---|---|
| v1.0 → v1.1 | 2 Scope | Applies to employees and contractors. | Applies to employees, contractors and **interns**. | Interns are now bound by the policy. |
| v1.0 → v1.1 | 3.2 Definitions: "Sensitive Data" | Customer personal data and financial records. | Adds **employee health records**. | Health records now fall under the storage restriction in 6.1 (Company Devices only) and the other rules that apply to Sensitive Data. |
| v1.0 → v1.1 | 5.1 Passwords | Minimum 10 characters; change every 90 days. | Minimum **12** characters; change every **180** days. | Stricter length requirement; rotation interval doubled, so the policy is less demanding on rotation. |
| v1.0 → v1.1 | 8.1 Incident Reporting | Report suspected incidents to IT within **24 hours**. | Within **12 hours**. | Reporting deadline halved. Staff have less time to report. |
| v2.0 | 3.3 Definitions (NEW) | No definition. | "Approved Cloud Service" means a service listed in **Appendix A**. | New defined term used in 7.1. The meaning depends on Appendix A, which is not included. ⚠ |
| v1.1 → v2.0 | 4.2 (old) → 5.1 Personal Use | Limited personal use is permitted (under "Acceptable Use"). | Same text, moved to a new section 5 "Personal Use". | No change in meaning. Renumbered and moved. |
| v1.1 → v2.0 | 6.1 Passwords (old 5.1) | 12 characters; change every 180 days. | Still 12 characters, but rotation is required **unless multi-factor authentication is enforced for the account**. | New exception to rotation. Accounts with enforced MFA no longer need periodic rotation. "Enforced" is undefined. ⚠ |
| v1.1 → v2.0 | 7.1 Data Handling (old 6.1) | Sensitive Data may be stored **only on Company Devices**. | May be stored on Company Devices **or Approved Cloud Services**. | Scope expansion: Sensitive Data may now be stored in cloud services. Which services qualify depends on Appendix A. ⚠ |
| v1.1 → v2.0 | 8.1 Remote Access (old 7.1) | Remote access requires the company VPN. | Requires the company VPN **or another access gateway approved by IT**. | Adds an alternative access route. The approval process for gateways is not described. |
| v1.1 → v2.0 | 9.1 Incident Reporting (old 8.1) | Report within **12 hours**. | Report within **4 hours of discovery**. | Deadline reduced again (12 → 4 hours). A trigger is added ("of discovery"), which is undefined. ⚠ |
| v1.1 → v2.0 | 10.1 Exceptions (old 9.1) | Exceptions must be approved in writing by the CISO. | Approved by the CISO **or a delegate named by the CISO**. Approved exceptions **expire after 12 months**. | Delegation is now allowed. Exceptions need periodic renewal. Treatment of exceptions granted before 2026-06-01 is not stated. ⚠ |
| v1.1 → v2.0 | 11.1 Responsibilities (old 10.1) | Managers must ensure their teams comply. | Managers **and system owners** must ensure compliance. System owners must **review user access to their systems quarterly**. | New responsibility for system owners and a new quarterly access-review requirement. The scope and evidence of the review are not defined. ⚠ |
| v1.1 → v2.0 | 7.2 (old 6.2) | Business communications must not be sent from personal email accounts. | Unchanged. | Renumbered only. |
| v1.1 → v2.0 | 6.2 (old 5.2) | Passwords must not be shared. | Unchanged. | Renumbered only. |
| v1.1 → v2.0 | 12.1 Enforcement (old 11.1) | Violations may result in disciplinary action. | Unchanged. | Renumbered only. |

### Excluded as cosmetic

- **v1.0 → v1.1, 6.2:** "Personal email accounts must not be used for business communications" was reworded to "Business communications must not be sent from personal email accounts." The meaning is the same, so it is not listed as a change.

## Renumbering and move map

Between v1.0 and v1.1 there is no renumbering. Between v1.1 and v2.0 a new section 5 was inserted, so sections 5 to 11 moved down by one number.

| Old number (v1.1) | New number (v2.0) | Notes |
|---|---|---|
| 4.2 | 5.1 | Moved to new section 5 "Personal Use". Text unchanged. |
| 4 (heading) | 4 (heading) | Now contains only 4.1. |
| 5 Passwords | 6 | |
| 5.1 | 6.1 | Modified (MFA exception added). |
| 5.2 | 6.2 | Unchanged. |
| 6 Data Handling | 7 | |
| 6.1 | 7.1 | Modified (Approved Cloud Services added). |
| 6.2 | 7.2 | Unchanged. |
| 7 Remote Access | 8 | |
| 7.1 | 8.1 | Modified (IT-approved gateway added). |
| 8 Incident Reporting | 9 | |
| 8.1 | 9.1 | Modified (4 hours; "of discovery" added). |
| 9 Exceptions | 10 | |
| 9.1 | 10.1 | Modified (delegation; 12-month expiry). |
| 10 Responsibilities | 11 | |
| 10.1 | 11.1 | Modified (system owners; quarterly review). |
| 11 Enforcement | 12 | |
| 11.1 | 12.1 | Unchanged. |
| (none) | 3.3 | New definition. |
| (none) | Appendix A | Referenced by 3.3 but not included in the document. |

Sections 1, 2, 3.1, 3.2 and 4.1 keep the same numbers in both versions.

## Ambiguous changes

1. **§6.1, MFA exception:** "enforced" is undefined. It is unclear whether MFA must be mandatory by policy, switched on for each account, or covered by an IT control. It is also unclear whether the exception applies to privileged accounts.
2. **§7.1 and §3.3, Approved Cloud Services:** The list is in Appendix A, which is missing. The permitted services, the approval process, and the data types allowed in each are all unknown.
3. **§9.1, incident reporting deadline:** "Discovery" is not defined. It is unclear whether the clock starts when someone first suspects an incident or when it is confirmed. The v1.1 deadline had no trigger, so the 4-hour rule is stricter in an unclear way.
4. **§10.1, exceptions:** It is unclear whether the 12-month expiry applies to exceptions approved before 2026-06-01. It is also unclear what the CISO delegate's authority covers.
5. **§11.1, quarterly access review:** The policy does not say what counts as a review, who signs it off, or where it is recorded.
6. **§8.1, IT-approved gateway:** The policy does not say how gateways are approved or which criteria apply.

## Summary of the most significant differences

1. **Data storage (v2.0 §7.1):** Sensitive Data can now be stored in approved cloud services. This is the biggest change in scope and needs Appendix A to be checked before use.
2. **Incident reporting (v1.0 → v1.1 §8.1 and v2.0 §9.1):** The deadline has gone from 24 hours to 12 hours and then to 4 hours. Reporting speed is now a much tighter requirement.
3. **Passwords (v1.1 → v2.0 §6.1):** The 12-character minimum is kept, and rotation is dropped where MFA is enforced. This relaxes a rule, but the condition is undefined.
4. **Governance (v2.0 §10.1 and §11.1):** Exceptions expire after 12 months and can be delegated. System owners now have a quarterly access-review duty.
5. **Scope (v1.0 → v1.1 §2 and §3.2):** Interns are now covered, and employee health records are treated as Sensitive Data.
6. **Access (v2.0 §8.1):** IT-approved gateways are an alternative to the VPN.

Most of the structural change is in v2.0, which adds a new section and renumbers sections 5 to 11. Anyone citing the policy by section number should use the mapping table above.
