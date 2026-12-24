#!/usr/bin/env python3
"""Monthly sales growth by region: month-over-month (MoM) and year-over-year (YoY)
changes, with robust flags for unusual moves.

Usage:
    python analyze_growth.py <input.csv> <output_dir>

Input: CSV with columns  region, month (YYYY-MM), sales_units

Writes to output_dir:
    data_quality_log.csv         every issue found in the input
    monthly_growth_detail.csv    MoM and YoY for every region-month, with flags
    latest_month_comparison.csv  one row per region for the latest month

Standard library only.
"""
import csv
import os
import statistics
import sys
from collections import defaultdict

MIN_BASELINE = 50     # prior-period units below this: % change is shown but not scored
MIN_ABS_CHANGE = 25   # units: a large-% move smaller than this in units is not flagged
Z_THRESHOLD = 3.0     # robust z-score needed to flag
MAD_SCALE = 1.4826    # scales MAD to a standard-deviation equivalent under normality
MIN_SCORED = 6        # a region needs at least this many scored MoM changes to be scored

DETAIL_FIELDS = [
    "region", "month", "units",
    "mom_abs", "mom_pct", "mom_status", "mom_z", "mom_flag",
    "region_mom_median_pct", "region_mom_sigma_pct",
    "yoy_abs", "yoy_pct", "yoy_status",
]


def month_index(ym):
    year, month = (int(x) for x in ym.split("-"))
    if not 1 <= month <= 12:
        raise ValueError(f"invalid month {ym!r}")
    return year * 12 + (month - 1)


def month_label(idx):
    return f"{idx // 12}-{idx % 12 + 1:02d}"


def fmt(x, nd=2):
    return "" if x is None else round(x, nd)


def load(path, log):
    """Return {region: {month_index: units or None}}. Logs data-quality issues."""
    entries = defaultdict(list)  # (region, month_index) -> [(line_no, value), ...]
    with open(path, newline="", encoding="utf-8") as f:
        for lineno, row in enumerate(csv.DictReader(f), start=2):
            region = (row.get("region") or "").strip()
            month_text = (row.get("month") or "").strip()
            try:
                idx = month_index(month_text)
            except ValueError:
                log.append({"region": region, "month": month_text,
                            "issue": "invalid month",
                            "detail": f"line {lineno}; row skipped"})
                continue
            text = (row.get("sales_units") or "").strip()
            value = None
            if text == "":
                log.append({"region": region, "month": month_label(idx),
                            "issue": "missing units",
                            "detail": f"line {lineno}; blank cell"})
            else:
                try:
                    value = float(text)
                except ValueError:
                    log.append({"region": region, "month": month_label(idx),
                                "issue": "non-numeric units",
                                "detail": f"line {lineno}; value {text!r}"})
            entries[(region, idx)].append((lineno, value))

    series = defaultdict(dict)
    for (region, idx), items in entries.items():
        if len(items) > 1:
            kind = ("exact duplicate (one kept)"
                    if len({v for _, v in items}) == 1
                    else "conflicting duplicate (first kept)")
            lines = ", ".join(str(ln) for ln, _ in items)
            log.append({"region": region, "month": month_label(idx),
                        "issue": kind, "detail": f"lines {lines}"})
        series[region][idx] = items[0][1]
    return series


def compare(s, idx, lag):
    """Change from the value `lag` months earlier. Returns abs change, % change, status."""
    cur = s.get(idx)
    base = s.get(idx - lag)
    if cur is None or base is None:
        return {"abs": None, "pct": None, "status": "missing"}
    diff = cur - base
    if base == 0:
        # Percentage is undefined against a zero baseline; report units only.
        return {"abs": diff, "pct": None, "status": "zero baseline"}
    pct = diff / base * 100
    if base < MIN_BASELINE:
        return {"abs": diff, "pct": pct, "status": "small baseline"}
    return {"abs": diff, "pct": pct, "status": "scored"}


def robust_center_scale(pcts):
    centre = statistics.median(pcts)
    mad = statistics.median(abs(p - centre) for p in pcts)
    return centre, MAD_SCALE * mad


def main(in_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    log = []
    series = load(in_path, log)
    if not series:
        sys.exit("no usable rows in input")

    all_idx = [i for s in series.values() for i in s]
    lo, hi = min(all_idx), max(all_idx)
    for region in sorted(series):
        for idx in range(lo, hi + 1):
            if idx not in series[region]:
                log.append({"region": region, "month": month_label(idx),
                            "issue": "missing row", "detail": "no record for this month"})

    detail = []
    for region in sorted(series):
        s = series[region]
        months = sorted(s)
        results = {i: (compare(s, i, 1), compare(s, i, 12)) for i in months}

        scored = [mom["pct"] for mom, _ in results.values() if mom["status"] == "scored"]
        if len(scored) >= MIN_SCORED:
            centre, sigma = robust_center_scale(scored)
        else:
            centre, sigma = None, None

        for i in months:
            mom, yoy = results[i]
            z, flag = None, ""
            if mom["status"] == "scored" and sigma:
                z = (mom["pct"] - centre) / sigma
                if abs(z) >= Z_THRESHOLD:
                    flag = ("unusual" if abs(mom["abs"]) >= MIN_ABS_CHANGE
                            else "large % but small in units")
            elif mom["status"] == "zero baseline":
                flag = "review: zero baseline"

            detail.append({
                "region": region,
                "month": month_label(i),
                "units": fmt(s[i], 0),
                "mom_abs": fmt(mom["abs"], 0),
                "mom_pct": fmt(mom["pct"]),
                "mom_status": mom["status"],
                "mom_z": fmt(z),
                "mom_flag": flag,
                "region_mom_median_pct": fmt(centre),
                "region_mom_sigma_pct": fmt(sigma),
                "yoy_abs": fmt(yoy["abs"], 0),
                "yoy_pct": fmt(yoy["pct"]),
                "yoy_status": yoy["status"],
            })

    def write(name, rows, fields):
        with open(os.path.join(out_dir, name), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)

    write("data_quality_log.csv", log, ["region", "month", "issue", "detail"])
    write("monthly_growth_detail.csv", detail, DETAIL_FIELDS)
    latest = month_label(hi)
    write("latest_month_comparison.csv",
          [r for r in detail if r["month"] == latest], DETAIL_FIELDS)

    print(f"Coverage: {month_label(lo)} to {latest} ({hi - lo + 1} months)")
    print(f"Data-quality issues logged: {len(log)}")
    print("Flagged region-months:")
    for r in detail:
        if r["mom_flag"] == "unusual":
            print(f"  {r['region']:6} {r['month']}  MoM {r['mom_pct']:>7}%  "
                  f"({r['mom_abs']:>5} units)  z={r['mom_z']}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
