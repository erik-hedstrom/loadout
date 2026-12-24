"""Read-only missingness audit for a CSV file (standard library only).

Usage:
    python missingness_audit.py PATH --age-col age --income-col income \
        --group-cols region sex education employed wave

Never writes to the input file. Treats blank cells and listed codes as missing;
reports zeros separately because they may be true values or non-response codes.
NOTE: written for this session but not executed (no interpreter was available).
"""
import argparse
import csv
import statistics
from collections import Counter

DEFAULT_CODES = {"na", "n/a", ".", "-1", "-99", "-999", "999", "unknown"}


def classify(raw, codes):
    s = raw.strip()
    if s == "":
        return "blank"
    if s.lower() in codes:
        return "code"
    try:
        v = float(s)
    except ValueError:
        return "nonnumeric"
    if v == 0:
        return "zero"
    return "ok"


def pct(n, d):
    return f"{n} ({100 * n / d:.1f}%)" if d else "n/a"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("path")
    ap.add_argument("--age-col", default="age")
    ap.add_argument("--income-col", default="income")
    ap.add_argument("--group-cols", nargs="*", default=[])
    ap.add_argument("--codes", default=",".join(sorted(DEFAULT_CODES)),
                    help="comma-separated placeholder codes (case-insensitive)")
    args = ap.parse_args()
    codes = {c.strip().lower() for c in args.codes.split(",") if c.strip()}

    with open(args.path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    n = len(rows)
    print(f"Rows: {n}")

    status = {}
    for field in (args.age_col, args.income_col):
        cls = [classify(r[field], codes) for r in rows]
        status[field] = cls
        counts = Counter(cls)
        print(f"\n[{field}] cell classes: {dict(counts)}")
        print(f"  blank:          {pct(counts['blank'], n)}")
        print(f"  placeholder:    {pct(counts['code'], n)}")
        print(f"  zero (flagged): {pct(counts['zero'], n)}")
        print(f"  non-numeric:    {pct(counts['nonnumeric'], n)}")
        print(f"  treated missing (blank+placeholder): "
              f"{pct(counts['blank'] + counts['code'], n)}")
        ok_vals = [float(r[field]) for r, c in zip(rows, cls) if c in ("ok", "zero")]
        raw_nums = []
        for r, c in zip(rows, cls):
            if c in ("ok", "zero", "code"):
                try:
                    raw_nums.append(float(r[field]))
                except ValueError:
                    pass  # e.g. "." or "NA" codes have no numeric value
        if ok_vals:
            print(f"  valid mean={statistics.mean(ok_vals):.1f} "
                  f"median={statistics.median(ok_vals):.1f} "
                  f"min={min(ok_vals):g} max={max(ok_vals):g}")
        if raw_nums:
            print(f"  naive mean incl. numeric placeholders={statistics.mean(raw_nums):.1f}")

    a = [c in ("blank", "code") for c in status[args.age_col]]
    i = [c in ("blank", "code") for c in status[args.income_col]]
    both = sum(x and y for x, y in zip(a, i))
    either = sum(x or y for x, y in zip(a, i))
    print(f"\nBoth missing: {pct(both, n)}")
    print(f"Either missing: {pct(either, n)}")
    print(f"Neither missing: {pct(n - either, n)}")

    for g in args.group_cols:
        print(f"\nBy {g} (treated-missing rate, age | income):")
        levels = sorted({r[g] for r in rows})
        for lv in levels:
            idx = [k for k, r in enumerate(rows) if r[g] == lv]
            na_ = sum(a[k] for k in idx)
            ni_ = sum(i[k] for k in idx)
            print(f"  {g}={lv or '<blank>'}: n={len(idx)}  "
                  f"age {pct(na_, len(idx))}  income {pct(ni_, len(idx))}")


if __name__ == "__main__":
    main()
