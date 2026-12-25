# Reshape notes: monthly columns to customer / month / revenue

## Deliverables
- `reshaped_customer_month_revenue.csv`: the reshaped table, three columns only (Customer, Month, Revenue).
- `sample_monthly_revenue.csv`: the sample input I created, since no file was attached.

## Header inspection
- **Customer field:** `Customer`. It holds customer names, not IDs. There is no separate ID column.
- **Month columns:** `Jan`, `Feb`, `Mar`, `Apr`, `May`, `Jun`, in that order. Chronological order is the column order.
- **Ignored column:** `Total`. It is not a month, so it is excluded. It is a derived row total, and keeping it would double-count revenue.

## Ambiguous items flagged
1. **Blank customer identifier:** one input row (the 5th data row) has no customer name. It is kept with a blank Customer, not invented or filled. It needs a name or ID from the source.
2. **Repeated customer:** `Acme Corp` appears in two input rows (rows 1 and 3). Per the request, they are not aggregated. Each input row gives 6 output rows, so `Acme Corp` appears 12 times in the output, kept separate.
3. **Month headers have no year:** Jan to Jun are kept as text labels. No year was added. If the data spans more than one year, the month labels will be ambiguous.
4. **Sample data:** the input file is invented for this test run.

## Assumptions
- Each original customer row produces one output row per month column (6 months × 6 rows = 36 rows).
- Blank revenue cells stay blank (missing), not 0.
- Zero revenue stays 0.
- No aggregation of repeated customers.
- Month labels are text (`Jan`, not dates). No year is invented.

## Row-count reconciliation
| Item | Count |
|---|---|
| Input data rows (excluding header) | 6 |
| Month columns used | 6 |
| Expected output rows (6 × 6) | 36 |
| Output rows written | 36 |
| Blank revenue (missing) | 4 (Acme Corp Mar; Blue Harbor Ltd Feb; Acme Corp Apr [2nd row]; Delta Foods May) |
| Zero revenue | 8 (Acme Corp May; Acme Corp Jun [2nd row]; Civic Works all six months) |
| Blank customer rows | 6 (one blank-customer input row × 6 months) |

## Format note
Excel was not used. The environment could not run Python or produce a .xlsx, so the deliverables are CSV. In Excel, open the CSV and save as .xlsx if needed. Blank revenue cells are empty in the CSV, not text.
