# Consolidation Note: Brightline New Starter Handbook

**Output:** `Brightline_New_Starter_Handbook.md` (editable Markdown, with a table of contents)

**Note on inputs:** The folder was empty, so I created five sample source documents in `source-documents/` to stand in for your real files. Replace them with your actual documents and re-run the consolidation before using the handbook.

## Source documents

| # | Source | Used in handbook sections |
|---|---|---|
| 1 | `01_Welcome_and_Company_Overview.md` | 0, 1, 2, 14 |
| 2 | `02_IT_Setup_and_Security.md` | 3, 4, 12 |
| 3 | `03_HR_Policies_and_Benefits.md` | 2, 6, 7, 8, 9 |
| 4 | `04_Office_Health_and_Safety.md` | 5, 8 |
| 5 | `05_Team_Playbook.md` | 8, 10–13 |

## Structure

Ordered by when a new starter needs the information: about the company and before Day 1, then the first week, setup and security, office access, employment terms, expenses and benefits, then team working practices. Contacts and links are gathered into directories at the end.

## Duplicates removed

- **Contacts:** The Office Manager (Tom Ashby, office@) appeared in sources 1, 4 and 5 in different forms. Each contact now appears once in the Contacts Directory.
- **Links:** Bamboo, Pleo, 1Password, Jira and Confluence links appeared in more than one source. Each is listed once in the Links Directory, and the tools table in Section 12 points to them.
- **Expenses:** Source 5 referred to the HR expenses rules. The full rules now sit in Section 8 only.
- **Security reporting:** Sources 2 and 4 both covered incident reporting. Security incidents (Section 4) and workplace accidents (Section 5) are kept separate because they go to different teams.
- **Working hours:** The stand-up time and core hours were in different sources. Both are kept, in Sections 6 and 11, because they serve different purposes.

## Preserved

All policies, instructions, contacts, links and phone numbers from the five sources are retained. No information was dropped.

## Conflicts flagged (not silently resolved)

1. **Probation length:** Source 1 says three months; source 3 says six months.
2. **Home-office equipment claims:** Source 4 says 30 days from purchase; source 3 sets a general 60-day expense deadline. This may be an intended exception, but it is not stated as one.

## Gaps and unresolved questions

3. **Day 1 for remote starters:** Source 1 says to collect equipment on Day 1; source 2 says remote staff get it by courier within five working days.
4. **Lisbon:** Source 1 mentions the Lisbon team, and source 4 says access is handled by a local office lead, but no Lisbon procedure, contact or local holiday arrangement is documented.
5. **Lisbon office lead:** No name or contact is given, so the directory says "ask your manager".

## Not done

- **Word (.docx) output:** The session has no shell access, so I could not run a converter. To produce a Word file, run `pandoc Brightline_New_Starter_Handbook.md -o Brightline_New_Starter_Handbook.docx --toc`. The Markdown file is the editable master.
- **Contact details and links:** These are taken as written in the sample sources. They have not been checked against live systems.
