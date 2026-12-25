# Date standardization summary

Target format: YYYY-MM-DD. Original values are kept in `Date_Original`.

## Rules applied
- **Converted** only when the entry itself or explicit source metadata (`Source_Date_Format`) fixes the order. The dominant format of nearby rows was not used.
- **Ambiguous**: both day and month are 12 or less, and no metadata resolves the order.
- **Invalid**: not a real calendar date, or not a single date.
- **Missing**: blank or placeholder text.

## Results (20 rows)

| Status | Count | Rows (Excel) |
|---|---|---|
| Converted | 9 | 2, 3, 4, 5, 6, 7, 9, 10, 21 |
| Ambiguous | 4 | 8, 11, 18, 19 |
| Invalid | 5 | 12, 15, 16, 17, 20 |
| Missing | 2 | 13, 14 |

Converted rows:
- Row 2 (A001): `03/04/2026` → `2026-03-04` (source metadata MM/DD)
- Row 3 (A002): `12/31/2025` → `2025-12-31` (source metadata MM/DD)
- Row 4 (A003): `03/04/2026` → `2026-04-03` (source metadata DD/MM). Same text as row 2, different result, because the metadata differs.
- Row 5 (A004): `25/11/2026` → `2026-11-25` (metadata DD/MM)
- Row 6 (A005): `04/13/2026` → `2026-04-13` (13 cannot be a month, so the entry itself fixes the order)
- Row 7 (A006): `13/04/2026` → `2026-04-13` (same reason, opposite order)
- Row 9 (A008): `2026-07-09` → unchanged (already ISO)
- Row 10 (A009): `9 July 2026` → `2026-07-09`
- Row 21 (A020): `6/1/2026` → `2026-06-01` (metadata MM/DD)

## Items requiring your clarification
See `items_needing_clarification.csv` for the full list with candidate interpretations.

- **Ambiguous (4):** rows 8, 11, 18, 19. Examples: row 8 `05/06/2026` could be 2026-05-06 or 2026-06-05. Row 19 `2026/12/01` could be 2026-12-01 or 2026-01-12.
- **Invalid (5):** rows 12, 15, 16, 17, 20. Examples: row 12 `2026-02-30`, row 16 `02/29/2026` (2026 is not a leap year), row 17 `31/09/2026`.
- **Missing (2):** rows 13 (blank) and 14 (`TBC`).

## Notes
- Row 15 (`Q3 2026`) is a quarter, not a single date. I did not convert it to a range.
- Row 11 (`7/8/26`) also has a 2-digit year. I read it as 2026; please confirm.
- Excel may reinterpret the standardized text when you open the CSV. Format the `Date_Standardized` column as Text before pasting, or import with the column set to Text.

## Limitation of this run
Bash is disabled in this session, so I could not run Python or build an `.xlsx`. The sample input (`input_sample_dates.csv`) was created for this test, and the outputs are CSVs that I produced by hand against the rules above. If you give me the real file, or let me run a script, I can produce an `.xlsx` with the same columns and check every row programmatically.
