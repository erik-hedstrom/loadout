# HubSpot import summary

**The input is made-up sample data** (`sample_contacts.csv`), because no CSV was supplied.

## Counts

| Item | Count |
|---|---|
| Source records | 14 |
| Email addresses with duplicates | 4 |
| Records in those groups | 8 |
| Duplicate records removed | 4 |
| Contacts in `hubspot_contacts_import.csv` | 6 |
| Records in `contacts_without_email.csv` (3 blank, 1 invalid) | 4 |
| Items in `review_flags.csv` | 5 |

## Column mapping

| Source column | HubSpot property |
|---|---|
| First Name | First Name |
| Surname | Last Name |
| E-mail | Email |
| Tel | Phone Number |
| Mobile | Mobile Phone Number |
| Organisation | Company Name |
| Title | Job Title |
| City | City |
| Country | Country/Region |
| Last Updated | Not imported |
| Source | Not imported (needs a custom property if you want it) |

## Changes

- Trimmed surrounding spaces from emails (source lines 3 and 8).
- Lowercased emails.
- Merged duplicates, starting from the record with the most mapped fields filled and filling its blanks from the other.
  - Anna Lindqvist: lines 2 and 3
  - Ben Okafor: lines 4 and 5
  - David Cho: lines 7 and 8
  - Hugo Martin: lines 13 and 14
- Treated "UK" and "United Kingdom" as the same country and used "United Kingdom".
- Left phone numbers as written, including leading zeros, prefixes and extensions.

## Unresolved

- The five items in `review_flags.csv`.
- Numbers without a country code: Anna's Phone Number, David, Hugo, both Elin records and Farid. No codes were added.
- Anna's Phone Number and Mobile Phone Number look like the same number in two formats. Both were kept.

## Before importing

- Don't open and re-save the CSVs in Excel, which can drop leading zeros. If you need to view them there, import the columns as Text.
- After a test import, check that HubSpot has not reformatted phone numbers or extensions.
- Contacts without email can't be matched by email, so importing that file twice can create duplicates.
