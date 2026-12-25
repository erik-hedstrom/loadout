import sys
from pathlib import Path

import pandas as pd
from openpyxl import Workbook

OUT = Path(sys.argv[1])
INPUT = OUT / "input_sample_wide.xlsx"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
          "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def make_sample(path):
    """Create a small realistic wide-format sample (test run: no file was supplied)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Revenue"
    ws.append(["Customer", "Account No", "Jan", "Feb", "Mar", "Apr", "May", "Jun"])
    rows = [
        ["Acme Ltd", "A-1001", 1200, 1350, None, 900, 0, 1100],
        ["Brightline Co", "B-2044", 500, 500, 500, 500, 500, 500],
        ["Acme Ltd", "A-1002", None, 75, 80, 0, 90, 95],
        ["Delta Foods", "D-3300", 2100.50, None, 1980, 2050, 2200, None],
        ["Chen & Partners", "C-4410", 0, 0, 0, 0, 0, 0],
    ]
    for r in rows:
        ws.append(r)
    wb.save(path)


def main():
    make_sample(INPUT)

    # Read as objects so blanks stay blank and zeros stay zero.
    raw = pd.read_excel(INPUT, sheet_name=0, dtype=object)
    raw.columns = [str(c).strip() for c in raw.columns]

    month_cols = [c for c in raw.columns if c in MONTHS]
    other_cols = [c for c in raw.columns if c not in month_cols]
    assert "Customer" in raw.columns, "customer field not found"
    print("Month columns (input order):", month_cols)
    print("Non-month columns:", other_cols)

    df = raw.dropna(how="all").reset_index(drop=True)
    df.insert(0, "src_row", range(2, len(df) + 2))  # Excel row number of the source row

    long = df.melt(id_vars=["src_row", "Customer"], value_vars=month_cols,
                   var_name="Month", value_name="Revenue")
    long["_m"] = long["Month"].map({m: i for i, m in enumerate(MONTHS)})
    long = (long.sort_values(["src_row", "_m"], kind="stable")
                .loc[:, ["Customer", "Month", "Revenue"]]
                .reset_index(drop=True))

    # Reconciliation
    n_in, n_m = len(df), len(month_cols)
    input_cells = n_in * n_m
    blanks_in = int(df[month_cols].isna().sum().sum())
    blanks_out = int(long["Revenue"].isna().sum())
    zeros_out = int((pd.to_numeric(long["Revenue"], errors="coerce") == 0).sum())
    nonblank_out = int(long["Revenue"].notna().sum())

    assert len(long) == input_cells, "row count mismatch"
    assert blanks_out == blanks_in, "blank count mismatch"
    assert nonblank_out == input_cells - blanks_in

    long.to_excel(OUT / "revenue_long.xlsx", index=False, sheet_name="Revenue_long")
    long.to_csv(OUT / "revenue_long.csv", index=False)

    print(f"Input customer rows: {n_in}")
    print(f"Monthly columns: {n_m}")
    print(f"Expected output rows: {n_in} x {n_m} = {input_cells}")
    print(f"Output rows: {len(long)}")
    print(f"Blank (missing) revenue rows: {blanks_out} (input blanks: {blanks_in})")
    print(f"Zero revenue rows: {zeros_out}")
    print(f"Non-blank rows: {nonblank_out}")
    print("\n" + long.to_string(index=False))


if __name__ == "__main__":
    main()
