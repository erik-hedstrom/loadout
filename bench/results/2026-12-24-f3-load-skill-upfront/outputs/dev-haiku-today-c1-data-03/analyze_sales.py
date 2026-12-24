"""Regional monthly sales: data-quality checks, MoM and YoY change, unusual-change flags.

Outputs (same folder):
  comparison_table.csv  - every region-month with all change measures and the flag status
  comparison_table.md   - the same table in markdown
  report.md             - data-quality checks, rule, region summary, flagged list
"""
import csv
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
INPUT = HERE / "sales_sample.csv"

MIN_BASE = 100       # prior-month units below this = small baseline, never flagged
MATERIAL = 0.10      # |MoM %| must be at least 10% to be considered
Z_THRESH = 3.0       # robust z threshold on the MoM surprise
SCALE_FLOOR = 0.05   # scale never below 5 percentage points (stops tiny-MAD blow-ups)
MONTH_RE = re.compile(r"\d{4}-\d{2}")


def ym_idx(s):
    y, m = s.split("-")
    return int(y) * 12 + int(m) - 1


def idx_ym(i):
    y, m = divmod(i, 12)
    return f"{y}-{m + 1:02d}"


def pct_txt(p):
    return "n/a" if p is None else f"{p * 100:+.1f}%"


def num_txt(a):
    return "n/a" if a is None else f"{a:+,.0f}"


# ---------------------------------------------------------------- 1. load and check
with INPUT.open(newline="", encoding="utf-8") as f:
    raw = list(csv.DictReader(f))

unit_labels = Counter()
bad_month, bad_value, negative, blanks = [], [], [], []
parsed = []  # (region, month_idx, value or None)
for r in raw:
    reg = r["region"].strip()
    mon = r["month"].strip()
    v = r["units_sold"].strip()
    unit_labels[r["unit"].strip()] += 1
    if not MONTH_RE.fullmatch(mon):
        bad_month.append((reg, mon))
        continue
    if v == "":
        blanks.append((reg, mon))
        val = None
    else:
        try:
            x = float(v)
        except ValueError:
            bad_value.append((reg, mon, v))
            continue
        if x < 0:
            negative.append((reg, mon, v))
            continue
        if x != int(x):
            bad_value.append((reg, mon, v))
            continue
        val = int(x)
    parsed.append((reg, ym_idx(mon), val))

groups = defaultdict(list)
for reg, i, val in parsed:
    groups[(reg, i)].append(val)

def key_txt(k):
    return f"{k[0]} {idx_ym(k[1])}"

dup_identical = sorted(k for k, v in groups.items() if len(v) > 1 and len(set(v)) == 1)
dup_conflict = sorted(k for k, v in groups.items() if len(v) > 1 and len(set(v)) > 1)
values = {k: v[0] for k, v in groups.items()}  # first occurrence kept

regions = sorted({k[0] for k in groups})
idxs = sorted({k[1] for k in groups})
start, end = idxs[0], idxs[-1]
expected = end - start + 1
absent = {reg: [idx_ym(i) for i in range(start, end + 1) if (reg, i) not in groups] for reg in regions}
blank_months = {reg: [idx_ym(i) for i in range(start, end + 1) if (reg, i) in groups and values[(reg, i)] is None] for reg in regions}

# ---------------------------------------------------------------- 2. changes and flags
def series(reg):
    return {i: values.get((reg, i)) for i in range(start, end + 1)}


def change(s, i, lag):
    """Absolute and % change of month i vs i-lag, with explicit zero-baseline handling."""
    if i - lag < start:
        return None, None, f"no month {lag} earlier in data"
    cur, prev = s[i], s[i - lag]
    if cur is None:
        return None, None, "units missing"
    if prev is None:
        return None, None, "prior-period units missing"
    a = cur - prev
    if prev == 0:
        return a, None, ("zero-to-zero (no change)" if cur == 0 else "zero baseline: % undefined")
    return a, a / prev, ""


rows = []
summary = {}
for reg in regions:
    s = series(reg)
    mom = {i: change(s, i, 1) for i in range(start, end + 1)}
    yoy = {i: change(s, i, 12) for i in range(start, end + 1)}

    # MoM "surprise": this month's MoM % minus the same calendar month's MoM % one year earlier.
    # Removes the normal seasonal swing (e.g. Dec->Jan drops) before judging unusualness.
    surprises = {}
    for i in range(start + 12, end + 1):
        a, b = mom[i][1], mom[i - 12][1]
        if a is not None and b is not None:
            surprises[i] = a - b
    if len(surprises) >= 3:
        med = statistics.median(surprises.values())
        mad = statistics.median(abs(x - med) for x in surprises.values())
        scale = max(1.4826 * mad, SCALE_FLOOR)
    else:
        med, scale = 0.0, None

    mom_vals = [mom[i][1] for i in range(start + 1, end + 1) if mom[i][1] is not None]
    typical = None
    if mom_vals:
        mm = statistics.median(mom_vals)
        typical = 1.4826 * statistics.median(abs(x - mm) for x in mom_vals)

    def evaluate(i):
        a, p, note = mom[i]
        if s[i] is None:
            return "not scored", "units missing", None
        if p is None:
            return "not scored", note, None
        prev = s[i - 1]
        if prev < MIN_BASE:
            return "not flagged", f"small baseline (prior month {prev} < {MIN_BASE} units)", None
        if abs(p) < MATERIAL:
            return "normal", "below 10% materiality threshold", None
        if i not in surprises or scale is None:
            return "not scored", "no prior-year MoM to compare (first possible 2025-02)", None
        z = (surprises[i] - med) / scale
        if abs(z) >= Z_THRESH:
            return ("FLAG up" if z > 0 else "FLAG down"), f"robust z {z:+.1f}", z
        return "normal", f"robust z {z:+.1f} (within ±{Z_THRESH:g})", z

    n_flag = 0
    for i in range(start, end + 1):
        status, reason, z = evaluate(i)
        if status.startswith("FLAG"):
            n_flag += 1
        rows.append({
            "region": reg,
            "month": idx_ym(i),
            "units": s[i],
            "prior_month_units": s[i - 1] if i - 1 >= start else None,
            "mom_abs": mom[i][0],
            "mom_pct": mom[i][1],
            "mom_note": mom[i][2],
            "prior_year_units": s[i - 12] if i - 12 >= start else None,
            "yoy_abs": yoy[i][0],
            "yoy_pct": yoy[i][1],
            "yoy_note": yoy[i][2],
            "mom_surprise_pp": surprises.get(i),
            "robust_z": z,
            "status": status,
            "reason": reason,
        })

    # region summary
    ytd_ids = [i for i in range(start + 12, end + 1)
               if idx_ym(i).startswith("2026") and s[i] is not None and s[i - 12] is not None]
    ytd_cur = sum(s[i] for i in ytd_ids)
    ytd_prev = sum(s[i - 12] for i in ytd_ids)
    summary[reg] = {
        "typical": typical,
        "median_mom": statistics.median(mom_vals) if mom_vals else None,
        "nov_yoy": yoy[end][1],
        "nov_units": (s[end], s[end - 12]),
        "ytd_n": len(ytd_ids),
        "ytd_pct": (ytd_cur / ytd_prev - 1) if ytd_prev else None,
        "flags": n_flag,
        "not_scored": sum(1 for r in rows if r["region"] == reg and r["status"] == "not scored"),
        "small": sum(1 for r in rows if r["region"] == reg and r["reason"].startswith("small baseline")),
    }

# ---------------------------------------------------------------- 3. write outputs
cols = ["region", "month", "units", "prior_month_units", "mom_abs", "mom_pct", "mom_note",
        "prior_year_units", "yoy_abs", "yoy_pct", "yoy_note", "mom_surprise_pp", "robust_z",
        "status", "reason"]
with (HERE / "comparison_table.csv").open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=cols)
    w.writeheader()
    for r in rows:
        out = dict(r)
        for k in ("mom_pct", "yoy_pct", "mom_surprise_pp"):
            if out[k] is not None:
                out[k] = f"{out[k]:.4f}"
        if out["robust_z"] is not None:
            out["robust_z"] = f"{out['robust_z']:.2f}"
        w.writerow({k: ("" if out[k] is None else out[k]) for k in cols})

md = ["# Regional sales: full comparison table", "",
      "Units: units sold. MoM = vs prior month; YoY = vs same month prior year. "
      "`n/a` = % undefined (zero or missing baseline); the note column says why.", "",
      "| Region | Month | Units | MoM Δ | MoM % | Prior-yr units | YoY Δ | YoY % | Status | Reason |",
      "|---|---|---:|---:|---:|---:|---:|---:|---|---|"]
for r in rows:
    units = "missing" if r["units"] is None else f"{r['units']:,}"
    mom_pct = r["mom_pct"] if r["mom_pct"] is not None else None
    mp = pct_txt(mom_pct) if mom_pct is not None else (r["mom_note"] or "n/a")
    yp = pct_txt(r["yoy_pct"]) if r["yoy_pct"] is not None else (r["yoy_note"] or "n/a")
    py = "" if r["prior_year_units"] is None else f"{r['prior_year_units']:,}"
    if r["prior_year_units"] is None and r["yoy_note"]:
        py = "-"
    md.append(f"| {r['region']} | {r['month']} | {units} | {num_txt(r['mom_abs'])} | {mp} | {py} | "
              f"{num_txt(r['yoy_abs'])} | {yp} | {r['status']} | {r['reason']} |")
(HERE / "comparison_table.md").write_text("\n".join(md) + "\n", encoding="utf-8")

rep = ["# Regional sales growth: data checks, comparison and flags", "",
       "## 1. Data checks (before any growth calculation)", "",
       f"- Rows in file: {len(raw)}",
       f"- Unit labels: {dict(unit_labels)} (single unit, so no conversion needed)",
       f"- Date coverage: {idx_ym(start)} to {idx_ym(end)} = {expected} months; "
       f"file ends {idx_ym(end)}, so December 2026 is not in the data.",
       f"- Malformed month values: {len(bad_month)}; non-numeric units: {len(bad_value)}; negative units: {len(negative)}",
       f"- Blank units (missing values): {len(blanks)} -> " + (", ".join(key_txt((r, ym_idx(m))) for r, m in blanks) or "none"),
       "- Absent region-months (coverage gaps): " + ("; ".join(f"{r}: {', '.join(v)}" for r, v in absent.items() if v) or "none"),
       f"- Duplicate region-months: identical {len(dup_identical)} "
       f"({', '.join(key_txt(k) for k in dup_identical) or 'none'}), conflicting {len(dup_conflict)} "
       f"({', '.join(key_txt(k) for k in dup_conflict) or 'none'}). Identical copies removed; conflicts would keep the first row and be listed here.",
       "- Zero values: " + (", ".join(key_txt((r, i)) for (r, i), v in values.items() if v == 0) or "none") + " (kept as real zeros; % change from zero is shown as n/a).",
       "", "## 2. Rule for unusual changes", "",
       f"A month is **flagged** only when all of these hold:",
       f"1. **Baseline size:** prior-month units >= {MIN_BASE}. Smaller baselines are shown with absolute change but never flagged (small % swings are noise).",
       f"2. **Materiality:** |MoM %| >= {MATERIAL * 100:.0f}%.",
       f"3. **Unusual for this region:** the MoM % is compared with the same calendar month's MoM % one year earlier (the 'surprise'). This removes normal seasonality "
       f"(e.g. Dec->Jan drops, Q4 build-ups). The surprise is scored against the region's own history: robust z = (surprise - median) / (1.4826 x MAD), with scale floored at {SCALE_FLOOR * 100:.0f} percentage points. |z| >= {Z_THRESH:g} is flagged.",
       "",
       "Zero or missing baselines are never % scored: they are reported as 'not scored' with the reason. "
       "Surprises need a prior-year MoM, so the earliest scored month is 2025-02; 2024 months are shown but not scored.",
       "", "## 3. Region summary", "",
       "| Region | Typical MoM swing (±1.48·MAD) | Median MoM | Nov-26 YoY | Jan–Nov 2026 vs 2025 (matched months) | Flags | Not scored | Small-baseline months |",
       "|---|---:|---:|---:|---:|---:|---:|---:|"]
for reg in regions:
    sm = summary[reg]
    c, p = sm["nov_units"]
    nov = "n/a" if sm["nov_yoy"] is None else f"{pct_txt(sm['nov_yoy'])} ({c:,} vs {p:,})" if c is not None and p is not None else "n/a (missing)"
    ytd = "n/a" if sm["ytd_pct"] is None else f"{pct_txt(sm['ytd_pct'])} ({sm['ytd_n']} months)"
    typ = "n/a" if sm["typical"] is None else f"±{sm['typical'] * 100:.1f}%"
    med = "n/a" if sm["median_mom"] is None else pct_txt(sm["median_mom"])
    rep.append(f"| {reg} | {typ} | {med} | {nov} | {ytd} | {sm['flags']} | {sm['not_scored']} | {sm['small']} |")

rep += ["", "## 4. Flagged months", "",
        "| Region | Month | Units | Prior-month units | MoM % | Robust z | Status |",
        "|---|---|---:|---:|---:|---:|---|"]
flagged = [r for r in rows if r["status"].startswith("FLAG")]
for r in flagged:
    rep.append(f"| {r['region']} | {r['month']} | {r['units']:,} | {r['prior_month_units']:,} | "
               f"{pct_txt(r['mom_pct'])} | {r['robust_z']:+.1f} | {r['status']} |")
if not flagged:
    rep.append("| none | | | | | | |")

rep += ["", "Full table: `comparison_table.md` / `comparison_table.csv`."]
(HERE / "report.md").write_text("\n".join(rep) + "\n", encoding="utf-8")

# console output for review
print("\n".join(rep))
