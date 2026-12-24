# HubSpot import summary

**These results come from invented sample data** (`sample_contacts.csv`), because no CSV was supplied. Do not import them into a real HubSpot account. The processing was done by hand; no script was run.

## Files
| File | Contents |
|---|---|
| `hubspot_contacts_import.csv` | 5 contacts, one per email, ready to import |
| `contacts_without_usable_email.csv` | 3 rows held back, not merged |
| `review_conflicts.csv` | 3 conflicting values to check |
| `sample_contacts.csv` | The invented input |

## Counts
| Measure | Number |
|---|---|
| Input rows | 13 |
| Rows with a usable email | 10 |
| Unique emails (contacts in import file) | 5 |
| Emails that appeared more than once | 4 |
| Extra duplicate rows merged away | 5 |
| Rows with no email | 2 |
| Rows with an invalid email | 1 |

## Column mapping
| Source column | HubSpot property |
|---|---|
| First Name | First Name |
| Last Name | Last Name |
| E-mail Address | Email |
| Phone | Phone Number |
| Mobile | Mobile Phone Number |
| Company | Company Name |
| Title | Job Title |
| City | City |
| Country | Country/Region |
| Notes | **Not mapped** |

## Rules applied
- Trimmed surrounding whitespace. Emails were compared ignoring case and written in lowercase.
- The duplicate with the most filled mapped fields is the base record (Notes not counted). Its blanks were filled from the other rows.
- Where values differed, the base value was kept and the other was listed in `review_conflicts.csv`.
- Phone numbers that differ only in spaces, hyphens or parentheses count as the same. The kept number is written as it appeared in the source.
- No country codes were added or changed.

## To resolve
1. **James Okafor:** confirm the company name and job title.
2. **Tom Reilly:** `020 7946 0958` and `+44 20 7946 0958` look like the same number, but they were flagged rather than assuming the country code. If they match, the `+44` form is the better one to import.
3. **Priya Shah:** two rows with no email may be one person. They were left separate.
4. **Lars Berg:** correct the email, then add the row to the import file.
5. **Notes:** "Met at expo" (Anna) and "Renewal in Q1" (James) are not in the import file. If you want them, choose or create a HubSpot property for them.
6. **National-format numbers** (Anna, Marie, Tom) have no country code. HubSpot may not format or dial them correctly.

## Importing
- Do not open and re-save the CSV in Excel, which can strip leading zeros and `+` signs. To inspect it, use a text editor or import it into Excel with the phone columns set to Text.
- In HubSpot, check the column mapping on the import screen. Review any automatic phone formatting option, then spot-check a number with an extension and one with a leading zero after import.
- For contacts already in HubSpot, matching is by email and imported values can overwrite existing ones. Resolve the conflicts first.
