# Policy Comparison: Information Access Control Policy

> **Note:** The three source files were not provided, so they were created as sample inputs for this test run.

## Versions compared and order

| Order | File | Version | Effective date |
|---|---|---|---|
| 1 (oldest) | `policy_v1.0_2024-01-15.md` | 1.0 | 2024-01-15 |
| 2 | `policy_v1.1_2025-03-01.md` | 1.1 | 2025-03-01 |
| 3 (latest) | `policy_v2.0_2026-06-01.md` | 2.0 | 2026-06-01 |

The order is unambiguous. The version numbers, effective dates, and filenames all agree. No assumption was needed.

Section numbers below use the form *old → new*. Purely cosmetic edits are excluded. The one wording edit in §1 ("sets the rules" → "sets out the rules") does not change meaning.

---

## Part A: Version 1.0 → 1.1 (2024-01-15 → 2025-03-01)

| Section (old → new) | Previous wording / meaning | New wording / meaning | Practical effect | Flag |
|---|---|---|---|---|
| §2.1 → §2.1 (scope) | Applies to employees and contractors. | Applies to employees, contractors, **and interns**. | Interns are now bound by access rules. Previously they were out of scope. | — |
| §3.1 → §3.1 (definition) | Sensitive Data = customer personal information and financial records. | Adds **employee health records**. | Health records now need Data Owner approval (§4.2) and fall under access reviews. | — |
| — → §3.3 (definition, new) | No Data Owner definition. | **Data Owner** defined as the business leader accountable for a data set. | Creates the role used in §4.2 and §9.4. | — |
| — → §4.2 (requirement, new) | Access needs line manager approval only. | Access to **Sensitive Data** also needs **Data Owner** approval. | Adds an approval step for Sensitive Data, which may slow provisioning. | — |
| §4.2 → §4.3 (deadline) | Requests processed within **5** business days of approval. | Within **3** business days. | Faster provisioning, with less time for review before access is granted. | — |
| §5.2 → §5.2 (frequency) | Non-privileged accounts reviewed **quarterly**. | Reviewed **every six months**. | Review frequency halved. Stale non-privileged access can persist longer. | — |
| §6.1 → §6.1 (control) | Minimum password length **10** characters. | Minimum **12** characters. | Stronger password requirement. | — |
| §6.2 → §6.2 (control) | Passwords must be changed **every 90 days**. | Rotation requirement is **removed**. MFA is required **for remote access**. | Passwords no longer expire under this policy. Remote access gains a second factor. | **A1** |
| §7.1 → §8.1 (approver) | Exceptions approved by the **CISO**. | Exceptions approved by the **Security Committee**. | Exception approval moves from one individual to a committee. | — |
| §7.2 → §8.2 (duration) | Exceptions expire after **90** days. | Exceptions expire after **60** days. | Exceptions lapse sooner and need re-approval more often. | — |
| §8.1 → §7.1 (offboarding) | Access removed within 24 hours of termination. | Same text, renumbered only. | None. Renumbering only. | — |
| — → §9.4 (responsibility, new) | No Data Owner responsibility. | Data Owners are responsible for approving Sensitive Data access. | Formal accountability for Sensitive Data approvals. | — |
| §9.1–9.3 → §9.1–9.3 | Unchanged. | Unchanged. | None. | — |
| §10.1 → §10.1 | Unchanged. | Unchanged. | None. | — |

---

## Part B: Version 1.1 → 2.0 (2025-03-01 → 2026-06-01)

| Section (old → new) | Previous wording / meaning | New wording / meaning | Practical effect | Flag |
|---|---|---|---|---|
| §2.2 → §2.2 (scope) | Covers company-managed systems and cloud applications. | Also covers **service accounts**. | Service accounts are now in scope. | — |
| §3.2 → §3.2 (definition) | Privileged Account = any account with administrative rights. | Includes **service accounts** with administrative rights. | Service accounts get privileged-account treatment, including quarterly review (§5.1). | **A4** |
| — → §3.4 (definition, new) | No Service Account definition. | **Service Account** defined as a non-human account used by applications or automated processes. | Makes the §2.2 and §3.2 changes testable. | — |
| §4.1 → §4.1 (process) | Line manager approval required. | Line manager approval required **and recorded in the IT ticketing system**. | Creates an audit trail for approvals. | — |
| §4.3 → §4.3 (deadline) | Processed within **3** business days. | Within **2** business days. | Faster provisioning. | — |
| — → §4.4 (exception path, new) | No emergency access provision. | On-call IT lead may grant **emergency access for up to 24 hours**. Line manager must review within **1 business day**. | Creates a route around standard approvals. | **A5** |
| §5.2 → §5.2 (frequency) | Non-privileged accounts reviewed **every six months**. | Reviewed **annually**. | Review frequency halved again. | **A6** |
| — → §5.3 (review, new) | No Data Owner review. | Data Owners review Sensitive Data access **annually**. | New recurring review obligation. | **A6** |
| §6.1 → §6.1 (control) | Minimum **12** characters. | Minimum **14** characters. Passphrases permitted. | Stronger requirement, with passphrases allowed. | — |
| §6.2 → §6.2 (scope) | MFA required for **remote access**. | MFA required for **all accounts, including on-premises systems**. | Large expansion of MFA coverage. | — |
| §7.1 → §7.1 (deadline) | Access removed within **24 hours** of termination. | Access removed by the **end of the last working day**. | Deadline loosened for non-involuntary departures. Potentially a significant security change. | **A2** |
| — → §7.2 (requirement, new) | No immediate-removal rule. | Access removed **immediately** for involuntary terminations. | Adds a fast-track removal rule for involuntary cases. | **A3** |
| §8.2 → §8.2 (duration) | Exceptions expire after **60** days. | Exceptions expire after **30** days. | Shorter exception lifespan. | — |
| — → §8.3 (renewal, new) | v1.1 is silent on renewal. | One renewal allowed with Security Committee re-approval. Maximum total of **60** days. | Renewals are now explicit and capped. | **A7** |
| §9.1 → §9.1 | IT provisions and removes access. | Unchanged. | None. | — |
| §9.3 → §9.2 (renumbered) | Line managers request and confirm access. | Unchanged content. | None. | — |
| §9.4 → §9.3 (content expanded) | Data Owners approve Sensitive Data access. | Data Owners approve Sensitive Data access **and review it annually**. | Duplicates §5.3. | **A6** |
| §9.2 → §11.1 (moved) | IT Security maintains access logs (under Responsibilities). | Same text, moved to new §11. | None. Renumbering and relocation only. | — |
| — → §11.2 (retention, new) | No retention period. | Access logs retained for **12 months**. | Defines a retention period where none existed before. | **A9** |
| §10.1 → §10.1 (consequences) | Violations may result in disciplinary action. | Disciplinary action, **up to and including termination of employment or contract**. | Makes explicit that contractors and interns can lose their contracts for violations. | **A8** |
| §1 → §1, §2.1, §3.1, §3.3 | Unchanged. | Unchanged. | None. | — |

---

## Renumbering and mapping

### v1.0 → v1.1

| Old section | New section | Notes |
|---|---|---|
| §4.2 (processing deadline) | §4.3 | Deadline changed 5 → 3 days. |
| — | §4.2 (new) | Data Owner approval for Sensitive Data. |
| §7 Exceptions | §8 Exceptions | Content changed. See Part A. |
| §8 Offboarding | §7 Offboarding | Content unchanged. |
| — | §3.3, §9.4 (new) | Data Owner definition and responsibility. |

### v1.1 → v2.0

| Old section | New section | Notes |
|---|---|---|
| §9.2 IT Security logs | §11.1 | Moved to new Logging section. |
| §9.3 Line managers | §9.2 | Renumbered only. |
| §9.4 Data Owners | §9.3 | Renumbered, with review duty added. |
| — | §3.4, §4.4, §5.3, §7.2, §8.3, §11 | New sections and subsections. |

### Chained mapping: v1.0 → v2.0

| v1.0 section | v2.0 section |
|---|---|
| §1, §2, §3.1, §3.2, §5.1, §6, §10 | Same numbers |
| §4.1 | §4.1 (content changed) |
| §4.2 (processing deadline) | §4.3 |
| §7 Exceptions | §8 |
| §8 Offboarding | §7 |
| §9.1 | §9.1 |
| §9.2 Access logs | §11.1 |
| §9.3 Line managers | §9.2 |

---

## Ambiguous changes

| # | Section | Ambiguity | Why it matters |
|---|---|---|---|
| **A1** | v1.1 §6.2 | The 90-day rotation was deleted, but the text does not say whether that was intentional. It is not clear whether the removal was a deliberate move to a NIST-style "no forced rotation" approach or an omission. | If unintentional, passwords may never expire. Confirm with the policy owner. |
| **A2** | v2.0 §7.1 | "End of the last working day" is undefined for three cases: voluntary resignations with notice, fixed-term contract ends, and whether the old 24-hour limit still applies to anyone. | Access may remain for days after a departure in some cases. |
| **A3** | v2.0 §7.2 | "Involuntary termination" and "immediately" are not defined. It is unclear who decides whether a termination is involuntary, and whether "immediately" means minutes or the same day. | Inconsistent application across managers and HR. |
| **A4** | v2.0 §3.2 | Service accounts are now privileged, but no owner is assigned to them. The §9 responsibilities do not say who reviews or offboards them. | Orphaned service accounts may fall outside the quarterly review. |
| **A5** | v2.0 §4.4 | Emergency access is granted by the "on-call IT lead", but the policy does not say whether §4.2 (Data Owner approval for Sensitive Data) still applies. The on-call role is also not defined. | Emergency access to Sensitive Data may bypass Data Owner approval. |
| **A6** | v2.0 §5.2, §5.3, §9.3 | Three provisions overlap. The IT review of non-privileged accounts is annual (§5.2), and Data Owners also review Sensitive Data annually (§5.3 and §9.3). It is unclear whether a Data Owner review satisfies the IT review, or whether they are separate obligations. | Duplicate or missed reviews. |
| **A7** | v2.0 §8.3 | v1.1 said nothing about renewal, so it is unclear whether renewals were previously allowed. The new cap of 60 days total is clear, but the start date of the count is not. | The 60-day cap may be read as running from the original grant or from the renewal. |
| **A8** | v2.0 §10.1 | "Termination of … contract" presumably covers contractors. It is not clear whether it covers interns, who are in scope under §2.1. | Consequences for interns may be unclear. |
| **A9** | v2.0 §11.2 | The 12-month log retention applies from an unstated date. It is unclear whether logs created before 2026-06-01 are covered. | Possible gap in evidence for past incidents. |

---

## Summary of the most significant differences

1. **MFA coverage expanded.** MFA was required only for remote access in v1.1. In v2.0 it applies to all accounts, including on-premises (§6.2).
2. **Offboarding loosened.** The 24-hour removal deadline became "end of the last working day" for non-involuntary departures (§7.1). This is probably the most significant security risk, and the terms are ambiguous (A2, A3).
3. **Password policy changed.** The 90-day rotation was removed (v1.1 §6.2), while minimum length increased from 10 to 12 to 14 characters (§6.1). Whether the rotation removal was deliberate is unclear (A1).
4. **Access review frequency reduced.** Non-privileged reviews went from quarterly (v1.0) to every six months (v1.1) to annually (v2.0) (§5.2). Data Owner reviews were added for Sensitive Data (§5.3), which overlap with other provisions (A6).
5. **Data Owner approval added** for Sensitive Data access (v1.1 §4.2). Sensitive Data was also expanded to include employee health records (v1.1 §3.1).
6. **Exceptions tightened.** The approver moved from the CISO to the Security Committee (v1.1 §8.1). Duration went from 90 to 60 to 30 days (§8.2), with a capped renewal added (§8.3, A7).
7. **Service accounts brought into scope** and treated as privileged accounts (§2.2, §3.2, §3.4). No owner is assigned (A4).
8. **New emergency access path** without standard approvals (§4.4, A5).
9. **Log retention defined** at 12 months (§11.2, A9). Previously there was no retention period.
10. **Interns added to scope** (v1.1 §2.1), and consequences for violations now explicitly reach contract termination (§10.1, A8).

### Recommended follow-ups

- Confirm with the policy owner whether the rotation removal (A1) and the offboarding change (A2) were intentional.
- Clarify whether emergency access (§4.4) is subject to Data Owner approval (A5).
- Assign an owner for service accounts (A4).
