# HubSpot Contact Import: Summary

**Input:** `contacts_raw_sample.csv` (sample file, 12 data rows; the original was not supplied)

## Outputs
| File | Rows | Purpose |
|---|---|---|
| `hubspot_contacts_import.csv` | 6 | One contact per email address; ready to import |
| `hubspot_contacts_no_email.csv` | 1 | Contacts without email, kept separate |
| `review_flags.csv` | 4 | Conflicts and phone issues to resolve before or after import |

## Column mapping
| Source column | HubSpot property |
|---|---|
| First Name | First Name |
| Last Name | Last Name |
| Email | Email (dedupe key) |
| Phone | Phone Number (kept as text, unchanged) |
| Company | Company Name |
| Job Title | Job Title |
| City | City |
| Country | Country/Region |

## Duplicate handling
- Emails were trimmed and compared case-insensitively.
- 11 rows have an email. 5 of them are duplicates, leaving 6 unique emails. Duplicate groups: Anna, Ben, Carla, Eve, Grace.
- Kept the most complete record in each group. Ties go to the first row.
- Filled empty fields from duplicates when the kept record had no value (Anna's Job Title).
- Conflicting values kept the primary record's value and were flagged (Ben's phone, Carla's job title).
- Dropped exact or near-exact duplicates with no extra information (Eve's sparse row; Grace's row with different email casing).

## Changes
- Trimmed whitespace from all fields. Trimmed the email with spaces in Anna's duplicate.
- Renamed headers to HubSpot property labels.
- Phone numbers were not reformatted, normalized, or given country codes.
- Saved as UTF-8 so "São Paulo" imports correctly.

## Unresolved issues
1. **Ben Okafor, phone:** `0044 20 7946 0958` (imported) vs `+44 20 7946 0958 ext. 212`. The extension is not in the import. Confirm which is correct.
2. **Carla Mendes, job title:** "CFO" (imported) vs "Chief Financial Officer". Same meaning; pick one.
3. **Eve Fischer, phone:** `01512 3456789` has no country code. Left as-is.
4. **Grace Lee, phone:** `02 1234 5678` has no country code. Left as-is.
5. **Dev Patel:** no email, so he is in the separate file and cannot be deduplicated by email.

## Caveats
- Bash was disabled in this session, so I could not run a script. The outputs were built by hand from the sample and checked against the rules above. Re-run the counts in a script or spreadsheet before importing a real file.
- Ben's phone starts with `0044`. I have not verified how HubSpot parses that prefix versus `+44`.
- If the CSV is reopened in Excel and re-saved, format the phone column as Text so leading zeros survive.
