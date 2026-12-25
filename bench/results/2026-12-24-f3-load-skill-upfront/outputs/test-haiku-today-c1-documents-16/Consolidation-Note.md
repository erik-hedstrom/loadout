# Consolidation Note – Example Co. New Starter Handbook

**Date:** 2026-12-24
**Deliverable:** `Example-Co-New-Starter-Handbook.md` (editable Markdown, status: DRAFT)

> **Test run:** the input folder was empty, so the five source documents were created as small realistic samples in `sources/`. The handbook was built from those samples.

## Source documents

| # | File | Content |
|---|---|---|
| 01 | `sources/01-welcome-and-company-overview.md` | Company overview, values, org, first week, probation, leave summary, buddy, links |
| 02 | `sources/02-working-hours-and-leave-policy.md` | Working hours, flexible working, leave, sickness, bank holidays, probation (Leave Policy v3.2) |
| 03 | `sources/03-it-setup-and-security.md` | Laptop pickup, sign-in and MFA, passwords, software, acceptable use, IT contacts |
| 04 | `sources/04-expenses-and-finance.md` | Expenses, receipts, approval limits, travel, mileage, payroll, company card |
| 05 | `sources/05-office-health-and-safety.md` | Office hours and access, hybrid working, fire, first aid, EAP, parking, contacts |

## How the handbook is organised

Sections follow the order new starters need the information: welcome → first week → IT setup → hours and access → leave → probation → expenses and pay → health and safety → office life → contacts → links → open questions. The contacts directory and links list are consolidated into single tables.

## What was consolidated

- **Repeated contacts removed.** The People email appeared in 01 and 02, and the IT helpdesk details appeared in 03 and 05. Each now appears once in the sections and once in the contacts directory.
- **Overlapping content merged.** The first-week IT step (01 and 03) is cross-referenced rather than repeated. Leave booking details (01 and 02) use the Leave Policy wording.
- **Unique content preserved.** All instructions, policies, links, and contacts from the five sources are kept, including the EAP line, fire assembly points, the Manchester pass desk, the 45p mileage rate, and the expense approval tiers.

## Conflicts flagged (not resolved)

| ID | Topic | Source A | Source B |
|---|---|---|---|
| Q1 | Annual leave | 01: 23 days + bank holidays | 02: 25 days + bank holidays |
| Q2 | Probation | 01: 3 months, reviews at months 1–2, sign-off at 3 | 02: 6 months, reviews at months 2, 4, 6, auto-extension |
| Q3 | IT phone | 03: helpdesk ext. 4400 | 05: on-site IT ext. 4040 |

Each conflict is marked **⚠ Source conflict** in the handbook, and both versions are shown. No version has been chosen.

## Unresolved questions

1. **Q1:** Which annual leave entitlement is correct, 23 or 25 days? (Owner: People.)
2. **Q2:** Which probation length and review schedule apply? (Owner: People.)
3. **Q3:** Are ext. 4400 and ext. 4040 separate lines, or is one number wrong? (Owner: IT.)
4. **Q4 (dependency):** Company card eligibility is tied to the end of probation, so it depends on Q2. (Owner: Finance.)
5. **Gap noticed:** no source gives an owner or review date for the handbook itself. Assign one before publishing.

## Limitations

- **No .docx produced.** This session has no shell, so pandoc could not run. To produce Word, run from the working folder:
  `pandoc Example-Co-New-Starter-Handbook.md -o Example-Co-New-Starter-Handbook.docx`
  Markdown is editable as-is, so this is optional.
- **Sample inputs.** The five source documents, the names, the phone numbers, the URLs, and the figures are placeholders created for this test run. Replace them with real content before using the handbook.
- The handbook has not been rendered or visually checked.
