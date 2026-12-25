# HubSpot import summary

Source: `contacts.csv`

## Counts

- Input rows: 17 (blank rows skipped: 0)
- Rows with a usable email: 14
- Held back (no or invalid email): 3 -> `no_email_contacts.csv`
- Unique email addresses (import rows): 9
- Duplicate rows removed: 5 across 5 email groups -> `merge_log.csv`
- Conflicting values flagged: 3
- Phone numbers without a leading + (not guessed): 1
- Phones with a + country prefix: 7; with extension: 2

## Column mapping

| Source header | HubSpot property |
|---|---|
| First Name | First Name |
| Last Name | Last Name |
| Email | Email |
| Phone Number | Phone Number |
| Company Name | Company Name |
| Job Title | Job Title |
| City | City |
| Country | Country/Region |

- HubSpot fields with no source column: none
- Unmapped source columns (not imported): Notes

## Items for review

- **Conflict** ben.okafor@example.com (Phone Number, rows 4,3): kept `+44 20 7946 0958 ext. 214`, other `020 7946 0958`
- **Conflict** dev.patel@example.org (Phone Number, rows 8,7): kept `+44 7700 900123`, other `0044 7700 900123`
- **Phone** ines.moreau@example.fr (row 13): `0612345678` - phone has no country code; not guessed, add manually if needed
- **Conflict** nora.fischer@example.de (Job Title, rows 17,18): kept `Engineer`, other `Senior Engineer`
- **Unmapped data** row 2 (Notes): `Met at expo` - not imported
- **Unmapped data** row 4 (Notes): `Prefers email` - not imported
- **Unmapped data** row 6 (Notes): `Follow up Q1` - not imported
- **Unmapped data** row 10 (Notes): `No email on file` - not imported
- **Held back** row 10: no email
- **Held back** row 12: no email
- **Held back** row 14: no email
