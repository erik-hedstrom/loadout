# HubSpot import summary

Source: contacts_export.csv (sample, 15 data rows)

## Results
- Contacts in hubspot_import.csv: 8 (one per email)
- Duplicate email groups: 4 (4 extra rows merged)
- Values filled from duplicates: 0
- Conflicting values flagged: 3 (Ben Carter x2, Grace Hopper x1)
- Rows kept separately (no valid email): 3 (contacts_without_email.csv)
- Data issues logged: 4 (data_issues.csv)

## Changes made
- Trimmed surrounding whitespace in 2 cells (line 3 email, line 15 phone).
- Lowercased 3 emails for matching and output (lines 3, 8, 16).
- Phone numbers kept exactly as entered: no reformatting, no country codes added, leading zeros and extensions preserved.
- Duplicates with the same number in different formats were treated as matching (Eve Johansson: 0046 8 123 456 78 and +46 8 123 456 78).

## Column mapping
- First Name -> firstname
- Last Name -> lastname
- Email Address -> email
- Mobile Phone -> phone
- Company Name -> company
- Job Title -> jobtitle
- City -> city
- Country/Region -> country
- Unmapped: Notes (no default HubSpot contact property; values kept in merge_log.csv)
- Missing HubSpot columns: none

## Unresolved
- Conflicts (kept the more complete record's value; please confirm):
  - Ben Carter (ben.carter@acme.com): company "Acme Corp" vs "Acme Corporation"; job title "Procurement Lead" vs "Head of Procurement"
  - Grace Hopper (grace@navy-systems.com): phone "+1 202 555 0147 x204" vs "7700900555"
- Phone numbers with no country code, not guessed: Clara Nunez "020 7946 0958" (line 5); "7700900555" for Grace (line 10, also possibly missing a leading zero)
- Invalid email: Jun Park "jun.park[at]example.kr" (line 14), kept out of the import
- No email: Dev Patel (line 6, has phone and company), Hiro Tanaka (line 12, name only)
- Notes not imported: "Follow up Q3" (Ben Carter) and "Met at conference" / "Older export" (Ada Lovelace) are in merge_log.csv only
