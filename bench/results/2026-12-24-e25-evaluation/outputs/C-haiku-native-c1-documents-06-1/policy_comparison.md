# Remote Work Policy: Version Comparison

**Inputs (sample files created for this test run; no originals were supplied):**
- `policy_v1.0_2024-03-01.md`: Version 1.0, effective 2024-03-01
- `policy_v2.0_2025-06-15.md`: Version 2.0, effective 2025-06-15
- `policy_v3.0_2026-11-01.md`: Version 3.0, effective 2026-11-01

**Version order:** Established from the version labels and effective dates, which are consistent: 1.0 → 2.0 → 3.0. No clarification needed.

**Exclusions:** Cosmetic-only edits are omitted. One example: the v1 heading "Security Requirements" became "Security requirements" in v2 (sentence case, no meaning change).

⚠ = ambiguous change, see Section 4.

---

## 1. Change table: v1.0 → v2.0 (2024-03-01 → 2025-06-15)

| Section (v1 → v2) | Previous wording / meaning | New wording / meaning | Practical effect |
|---|---|---|---|
| §2 Scope | Full-time employees working remotely more than 2 days per week. | All employees, including part-time, working remotely on any day. Contractors with system access are added. | Coverage widens considerably. Contractors become bound by the policy. ⚠ |
| §3 Definitions: Remote Work | Work from a location other than a Company office. | Same, plus hybrid arrangements (remote on some days). | Hybrid workers are now clearly in scope. |
| §3 Definitions: Company Device | Laptop or phone. | Laptop, tablet, or phone. | Tablets now fall under the device rules. |
| §3 Definitions: Confidential Data | Not defined (v1 §6.3 used the term). | Defined: customer records, financial information, source code, and data marked "Confidential" under the Data Classification Standard. | Closes a gap in v1. The standard referenced is not supplied. ⚠ |
| §4 Data Classification (new) | No classification requirement. | All data classified as Public, Internal, or Confidential; labels applied before sharing outside the team. | New obligation on every employee. "Team" is undefined. ⚠ |
| §5 Eligibility (was §4) | 90 days' continuous service; manager approval. | 30 days' continuous service; manager and HR approval. | Eligibility is reached sooner, but needs a second approver. |
| §6 Responsibilities (was §5), 6.1 | Report security incidents within 24 hours of becoming aware. | Within 12 hours of becoming aware. | Tighter incident reporting deadline. |
| §6 Responsibilities, 6.2 | Managers review each remote arrangement annually. | Every six months. | Review frequency doubles. |
| §6 Responsibilities, 6.3 | IT provides VPN access to all approved remote employees. | Same, plus IT must apply security patches to Company Devices within 14 days of release. | New 14-day patch deadline on IT. |
| §7 Security requirements (was §6), 7.2 | No MFA requirement. | MFA required for all remote access to Company systems. | New control on all remote access. |
| §7 Security requirements, 7.3 (was 6.2) | VPN required for all access to internal systems. | VPN required for internal systems, except cloud apps accessed through SSO. | New exception that removes VPN for SSO-based cloud apps. ⚠ |
| §7 Security requirements, 7.4 (was 6.3) | Personal devices must not be used to access Confidential Data. | Personal devices may access Confidential Data only if enrolled in the MDM programme. | Reverses the v1 prohibition. Allowed with enrolment. ⚠ |
| §8 Exceptions (was §7) | Granted in writing by a Department Head. | Granted by the employee's division Vice President with written sign-off from Information Security. | Approval moves up one level and requires a second function's sign-off. |
| §9 Reimbursement (was §8) | Internet stipend of $40 per month. | Internet stipend of $50 per month. | Stipend rises by $10 per month ($120 per year per employee). |
| §10 Review (was §9) | Reviewed every 24 months. | Unchanged. | No change in meaning. Renumbered only. |

---

## 2. Change table: v2.0 → v3.0 (2025-06-15 → 2026-11-01)

| Section (v2 → v3) | Previous wording / meaning | New wording / meaning | Practical effect |
|---|---|---|---|
| §2 Scope | All employees, including part-time, working remotely on any day. Contractors with system access are covered. | Same for employees. Contractors are removed and "are covered by the Contractor Access Policy" instead. | Contractors fall outside this policy. Their coverage depends on a policy not supplied. ⚠ |
| §3 Definitions: Confidential Data | Customer records, financial information, source code, and anything marked "Confidential" under the standard. | Data classified as Confidential under Section 4. | The enumerated categories are gone. Scope now depends only on the new classification scheme. ⚠ |
| §4.1 Data Classification | Three levels: Public, Internal, Confidential. | Four levels: Public, Internal, Confidential, Restricted. | Adds a fourth level. "Restricted" is not defined in this document. ⚠ |
| §5.1 Eligibility | 30 days' continuous service. | 60 days' continuous service. | Doubles the waiting period before eligibility. Whether it applies to current staff is not stated. ⚠ |
| §6.1 Responsibilities (incident reporting) | Report within 12 hours of becoming aware. | Report without undue delay and within one hour of discovery. | Deadline tightens from 12 hours to 1 hour. The clock trigger changes from "becoming aware" to "discovery". ⚠ |
| §6.2 Responsibilities (manager review) | Every six months. | Every 12 months. | Review frequency halves. |
| §6.3 Responsibilities (VPN, patching) | VPN for all approved remote employees; patches within 14 days. | No change. | None. |
| §7.1–7.3 Security requirements | Full-disk encryption; MFA; VPN with SSO exception. | No change. | None. |
| §7.4 Security requirements (personal devices) | Personal devices may access Confidential Data if enrolled in MDM. | Personal devices may access Internal Data only. Confidential and Restricted Data are prohibited. MDM is no longer mentioned. | Reverses the v2 permission. Personal devices lose access to Confidential Data entirely. Whether MDM is still used is unclear. ⚠ |
| §8 Exceptions (approver) | Division Vice President with written Information Security sign-off. | Chief Information Security Officer (CISO), in writing. | Approval moves to the CISO alone. Sign-off by the division VP is no longer required. |
| §8.2 Exceptions (duration) | No expiry stated. | Each exception expires after 90 days unless renewed. | New time limit. How renewal works is not described. ⚠ |
| §9 Equipment and Reimbursement (heading and content) | "Reimbursement": $50 per month internet stipend. | "Equipment and Reimbursement": no internet stipend. Up to $300 for home office equipment once every two years. | The monthly stipend ends ($600 per year per employee). Equipment is capped at $300 per two-year cycle. Net effect depends on usage. ⚠ |
| §10 Review | Every 24 months. | Every 12 months. | Review frequency doubles. |

---

## 3. Section mapping (renumbering and movement)

| Version 1.0 | Version 2.0 | Version 3.0 | Notes |
|---|---|---|---|
| §1 Purpose | §1 | §1 | No change. |
| §2 Scope | §2 | §2 | Same number. Content changed in both steps. |
| §3 Definitions | §3 | §3 | Same number. |
| (none) | **§4 Data Classification (new in v2)** | §4 | New section. Pushes all later sections down by one in v2. |
| §4 Eligibility | §5 | §5 | Moved down one (v1 → v2). |
| §5 Responsibilities | §6 | §6 | Moved down one (v1 → v2). |
| §6 Security Requirements | §7 | §7 | Moved down one (v1 → v2). |
| §7 Exceptions | §8 | §8 | Moved down one (v1 → v2). |
| §8 Reimbursement | §9 | §9 | Moved down one (v1 → v2). Heading changed in v3. |
| §9 Review | §10 | §10 | Moved down one (v1 → v2). |

Version 2.0 → 3.0 has no renumbering. Every section keeps its number.

Cross-reference risk: v1 §6.3 used "Confidential Data" before it was defined. Any external references to "v1 §6.3" must now point to v2 §7.4 / v3 §7.4.

---

## 4. Ambiguous changes (flagged)

1. **Contractors (v2 §2 → v3 §2).** v2 covers contractors with system access. v3 excludes them and refers to a "Contractor Access Policy" that was not supplied. Whether contractors are still covered by any policy is unclear. This is the largest coverage gap in the sample.
2. **"Team" (v2 §4.2, v3 §4.2).** The label-sharing rule applies "outside their team," but "team" is not defined.
3. **"Restricted" (v3 §4.1, §7.4).** A fourth classification level is introduced without a definition in this document. §7.4 depends on it.
4. **Incident reporting trigger (v2 §6.1 → v3 §6.1).** "Becoming aware" (v2) changes to "discovery" (v3). The reporting clock may now start at a different moment. The 1-hour window also has no stated definition of "undue delay."
5. **Personal devices and MDM (v2 §7.4 → v3 §7.4).** v2 permitted Confidential Data on MDM-enrolled personal devices. v3 prohibits it. v3 no longer mentions MDM. It is unclear whether MDM still applies to Internal Data.
6. **Equipment allowance (v3 §9.2).** "Home office equipment" is not defined and there is no claim procedure. The change from a monthly stipend to a capped two-year allowance may increase or reduce cost depending on individual use.
7. **Exception renewal (v3 §8.2).** Exceptions expire after 90 days "unless renewed," but the renewal process and approver are not stated. It is also unclear whether exceptions granted under v2 carry over.
8. **Transition (all v2 → v3 changes).** The document does not say whether the 60-day eligibility period (v3 §5.1) or the new stipend and equipment rules apply to employees already employed or already approved for remote work.
9. **VPN exception for SSO (v2 §7.3).** Cloud apps accessed through SSO are exempt from VPN. The rule does not say which systems count as "cloud applications."

---

## 5. Summary of the most significant differences

1. **Broader scope, then narrower (v1 → v2 → v3).** Coverage widened to part-time staff and contractors in v2. In v3 contractors were moved to a separate policy, so this document no longer covers them.
2. **Data classification introduced, then expanded.** v2 added a three-level scheme. v3 added a fourth level, "Restricted," which is not defined in this document.
3. **Personal device rules reversed in v3.** v1 prohibited Confidential Data on personal devices. v2 allowed it with MDM enrolment. v3 prohibits it again and drops MDM.
4. **Tighter incident reporting.** The deadline went from 24 hours (v1) to 12 hours (v2) to 1 hour (v3). The trigger also changed to "discovery" in v3.
5. **Eligibility waiting period.** 90 days (v1) → 30 days (v2) → 60 days (v3).
6. **Financial changes.** The internet stipend rose from $40 to $50 per month in v2. In v3 it ended and was replaced by up to $300 per two years for equipment.
7. **Approval authority changed twice.** Department Head (v1) → division VP plus Information Security (v2) → CISO (v3), with a new 90-day expiry on exceptions.
8. **Review frequency.** Annual (v1, for managers) → six-monthly (v2) → 12-monthly (v3). The policy review changed from 24 months to 12 months in v3.
