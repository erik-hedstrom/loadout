"""Creates a small realistic monthly sales sample: sales_sample.csv.

Built-in test issues (so the checks have something to find):
  - South 2025-03 appears twice (identical duplicate)
  - South 2025-09 is absent entirely (coverage gap)
  - West 2025-07 has a blank units value (missing)
  - East 2024-02 is 0 (stock-out / zero baseline)
  - North 2026-06 is a one-off ~35% spike that reverts in 2026-07
  - East is a small-baseline region (~90 units/month)
"""
import csv
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "sales_sample.csv"

rng = random.Random(42)
REGIONS = {  # base units in Jan 2024, monthly trend
    "North": (1200, 0.015),
    "South": (800, 0.005),
    "East": (90, 0.020),
    "West": (600, -0.008),
}
SEASON = [0.90, 0.92, 1.00, 1.02, 1.03, 1.00, 0.97, 0.98, 1.02, 1.05, 1.12, 1.25]

months = []
y, m = 2024, 1
while (y, m) <= (2026, 11):
    months.append((y, m))
    y, m = (y + 1, 1) if m == 12 else (y, m + 1)

rows = []
for region, (base, trend) in REGIONS.items():
    for i, (y, m) in enumerate(months):
        noise = rng.uniform(-0.03, 0.03)
        units = round(base * (1 + trend) ** i * SEASON[m - 1] * (1 + noise))
        if region == "North" and (y, m) == (2026, 6):
            units = round(units * 1.35)
        if region == "East" and (y, m) == (2024, 2):
            units = 0
        if region == "West" and (y, m) == (2025, 7):
            units = ""
        if region == "South" and (y, m) == (2025, 9):
            continue
        row = {"month": f"{y}-{m:02d}", "region": region, "units_sold": units, "unit": "units"}
        rows.append(row)
        if region == "South" and (y, m) == (2025, 3):
            rows.append(dict(row))

with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["month", "region", "units_sold", "unit"])
    w.writeheader()
    w.writerows(rows)

print(f"Wrote {len(rows)} rows to {OUT}")
