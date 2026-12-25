# Date standardization summary (sample run, 17 rows)

Target format: YYYY-MM-DD. Original values are kept in column B.
Rules: convert only when the entry itself (day > 12, a month name, an ISO dash format, or identical readings) or explicit source metadata settles the reading. Nothing is taken from neighbouring rows.

## Counts

| Category | Rows | Count |
|---|---|---|
| Converted | O-001, O-002, O-003, O-005, O-006, O-010, O-013, O-015 | 8 |
| Needs clarification | O-004, O-011, O-012, O-016 | 4 |
| Invalid | O-008, O-009, O-014 | 3 |
| Missing | O-007 | 1 |
| Conflict | O-017 | 1 |

## Conversions

- Already ISO: O-001 (2026-03-15).
- Forced by the entry: O-002 `31/12/2026` to 2026-12-31 (day-first only); O-003 `12/25/2026` to 2026-12-25 (month-first only); O-013 `15.08.2026` to 2026-08-15 (day-first only).
- Month name: O-010 `6 May 2026` to 2026-05-06.
- Both readings agree: O-015 `05/05/2026` to 2026-05-05.
- Explicit source metadata: O-005 (US, MM/DD) to 2026-07-11; O-006 (UK, DD/MM) to 2026-11-07.

## Needs your clarification

- **O-004, row 5:** `03/04/2026`. Either 2026-03-04 (MM/DD) or 2026-04-03 (DD/MM).
- **O-011, row 12:** `2026/02/10`. Either 2026-02-10 (YYYY/MM/DD) or 2026-10-02 (YYYY/DD/MM).
- **O-012, row 13:** `1/2/26`. Either 2026-01-02 or 2026-02-01, and the year is two digits.
- **O-016, row 17:** `12/06/2026`. Source metadata is "Unknown", so it does not settle the order. Either 2026-12-06 or 2026-06-12.
- **O-017, row 18:** `12/25/2026` is labelled day-first (UK export), but that reading is impossible (month 25). Likely 2026-12-25; confirm whether the label or the date is wrong.

## Invalid and missing

- **O-007, row 8:** blank. Date needed.
- **O-008, row 9:** `31/02/2026`. No real date in either reading.
- **O-009, row 10:** `next Tuesday`. Relative wording; needs an actual date.
- **O-014, row 15:** `2026-13-01`. Month 13 does not exist.

## Notes on choices

- Dash-separated dates starting with a 4-digit year (e.g. `2026-03-04`) are treated as ISO (YYYY-MM-DD) and not flagged. If your source uses year-first dashes for another order, tell me.
- Items marked Needs clarification are not converted; the Standardized date column is left blank for them.
- This run was done by hand because the sandbox could not execute code. `standardize_dates.py` implements the same rules for your real workbook but has not been run. Test it on a copy first.
