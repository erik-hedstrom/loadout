#!/usr/bin/env python3
"""Score acquisition targets against the shortlist framework (acquisition_framework.md).

Usage:
    python -I score_targets.py sample_targets.csv [--out worked_example_results.md]

Input: one row per target. Money in USD millions. Blank rows are skipped.
  Gates G1, G2, G4, G5, G6, G7   : Pass / Fail / Hold
  Criteria S1-S5, I1-I4          : integer 1-5 (5 = most attractive; for I-criteria 5 = least difficult)
  Evidence flags <criterion>_ev  : V = verified in data room, M = management claim, U = unknown
  Financial criteria F1-F3 and gate G3 are computed from the money columns, not entered by hand.
"""
import argparse
import csv
import sys
from itertools import combinations
from pathlib import Path

DIM_WEIGHTS = {"financial": 0.40, "strategic": 0.35, "integration": 0.25}
SUB_WEIGHTS = {
    "financial": {"F1": 0.40, "F2": 0.30, "F3": 0.30},
    "strategic": {"S1": 0.25, "S2": 0.25, "S3": 0.20, "S4": 0.15, "S5": 0.15},
    "integration": {"I1": 0.25, "I2": 0.25, "I3": 0.25, "I4": 0.25},
}
QUAL_KEYS = ["S1", "S2", "S3", "S4", "S5", "I1", "I2", "I3", "I4"]
GATE_KEYS = ["G1", "G2", "G4", "G5", "G6", "G7"]
CRIT_LABELS = {
    "S1": "S1 Capability gap closure",
    "S2": "S2 Customer / market adjacency",
    "S3": "S3 Defensibility and scarce assets",
    "S4": "S4 Priority alignment",
    "S5": "S5 Strategic exclusivity",
    "I1": "I1 Systems and data complexity (5 = least)",
    "I2": "I2 People and organization (5 = least)",
    "I3": "I3 Customer and operational disruption (5 = least)",
    "I4": "I4 Approvals and timing (5 = least)",
}
# Lower bounds for scores 2, 3, 4, 5. Score is 1 below the first bound.
F1_BINS = [0.70, 0.85, 1.00, 1.15]  # standalone value / price
F2_BINS = [0.00, 0.05, 0.10, 0.20]  # risk-adjusted net synergy / price
F3_BINS = [0.50, 0.65, 0.80, 0.95]  # downside standalone value / price
STANDALONE_MIN_RATIO = 0.80         # G3a
SHORTLIST_BASE_MIN = 3.25
SHORTLIST_FLOOR_MIN = 3.00
CLOSE_CALL_GAP = 0.25
NONFIN_SPLIT = {"strategic": 35 / 60, "integration": 25 / 60}

EQUAL_DIM = {"financial": 1 / 3, "strategic": 1 / 3, "integration": 1 / 3}
FIN_HEAVY = {"financial": 0.50, "strategic": 0.30, "integration": 0.20}
STRAT_HEAVY = {"financial": 0.30, "strategic": 0.50, "integration": 0.20}
INTEG_HEAVY = {"financial": 0.30, "strategic": 0.30, "integration": 0.40}

SCENARIOS = [
    ("Base (40/35/25)", {}),
    ("Equal dimension weights (33/33/33)", {"dim_w": EQUAL_DIM}),
    ("Financial-heavy (50/30/20)", {"dim_w": FIN_HEAVY}),
    ("Strategic-heavy (30/50/20)", {"dim_w": STRAT_HEAVY}),
    ("Integration-heavy (30/30/40)", {"dim_w": INTEG_HEAVY}),
    ("Equal sub-weights inside dimensions", {"sub_equal": True}),
    ("Price +10% (competitive process)", {"price_mult": 1.10}),
    ("Price -5% (negotiated)", {"price_mult": 0.95}),
    ("Low-case synergy probabilities", {"use_low_syn": True}),
    ("Integration costs +30%", {"integ_mult": 1.30}),
    ("Downside value -10%", {"down_mult": 0.90}),
    ("Evidence floor (U items -1 point, low synergies)", {"floor": True}),
    ("Combined stress (price +5%, integ +30%, downside -10%, floor)",
     {"price_mult": 1.05, "integ_mult": 1.30, "down_mult": 0.90, "floor": True}),
]


def bin_score(x, bins):
    """Score 1 below the first bound; each bound reached adds one point."""
    return 1 + sum(1 for b in bins if x >= b)


def load_targets(path):
    targets = []
    with open(path, newline="", encoding="utf-8-sig") as fh:
        for line_no, row in enumerate(csv.DictReader(fh), start=2):
            tid = (row.get("target_id") or "").strip()
            if not tid:
                continue  # blank rows are skipped
            where = f"{path}:{line_no} ({tid})"
            try:
                t = {
                    "id": tid,
                    "name": (row.get("name") or tid).strip(),
                    "price": float(row["price_usd_m"]),
                    "sa": float(row["standalone_base_usd_m"]),
                    "sa_down": float(row["standalone_downside_usd_m"]),
                    "syn_gross": float(row["synergy_gross_npv_usd_m"]),
                    "syn_base": float(row["synergy_prob_base"]),
                    "syn_low": float(row["synergy_prob_low"]),
                    "integ": float(row["integration_cost_npv_usd_m"]),
                    "notes": (row.get("notes") or "").strip(),
                }
            except (KeyError, ValueError, TypeError) as exc:
                sys.exit(f"{where}: missing or non-numeric financial field ({exc})")
            if t["price"] <= 0:
                sys.exit(f"{where}: price must be positive")
            if not (0 <= t["syn_low"] <= t["syn_base"] <= 1):
                sys.exit(f"{where}: need 0 <= synergy_prob_low <= synergy_prob_base <= 1")
            t["gates"] = {}
            for g in GATE_KEYS:
                v = (row.get(g) or "").strip().title()
                if v not in ("Pass", "Fail", "Hold"):
                    sys.exit(f"{where}: gate {g} must be Pass, Fail or Hold (got '{v}')")
                t["gates"][g] = v
            t["q"], t["ev"] = {}, {}
            for k in QUAL_KEYS:
                try:
                    s = int(row[k])
                except (KeyError, ValueError, TypeError):
                    sys.exit(f"{where}: criterion {k} must be an integer 1-5")
                if not 1 <= s <= 5:
                    sys.exit(f"{where}: criterion {k} must be 1-5 (got {s})")
                ev = (row.get(k + "_ev") or "").strip().upper()
                if ev not in ("V", "M", "U"):
                    sys.exit(f"{where}: {k}_ev must be V, M or U (got '{ev}')")
                t["q"][k], t["ev"][k] = s, ev
            targets.append(t)
    if not targets:
        sys.exit(f"{path}: no targets found")
    return targets


def evaluate(t, price_mult=1.0, down_mult=1.0, integ_mult=1.0,
             use_low_syn=False, floor=False, sub_equal=False, dim_w=None):
    dim_w = dim_w or DIM_WEIGHTS
    price = t["price"] * price_mult
    prob = t["syn_low"] if (use_low_syn or floor) else t["syn_base"]
    net = t["syn_gross"] * prob - t["integ"] * integ_mult   # risk-adjusted, net of integration cost
    down = t["sa_down"] * down_mult

    scores = {
        "F1": bin_score(t["sa"] / price, F1_BINS),
        "F2": bin_score(net / price, F2_BINS),
        "F3": bin_score(down / price, F3_BINS),
    }
    for k in QUAL_KEYS:
        s = t["q"][k]
        if floor and t["ev"][k] == "U":
            s = max(1, s - 1)
        scores[k] = s

    dims = {}
    for d, subs in SUB_WEIGHTS.items():
        w = {k: 1 / len(subs) for k in subs} if sub_equal else subs
        dims[d] = sum(w[k] * scores[k] for k in subs)
    total = sum(dim_w[d] * dims[d] for d in dims)

    g3a = t["sa"] >= STANDALONE_MIN_RATIO * price
    g3b = t["sa"] + net >= price
    gate_vals = {g: t["gates"][g] for g in GATE_KEYS}
    gate_vals["G3a"] = "Pass" if g3a else "Fail"
    gate_vals["G3b"] = "Pass" if g3b else "Fail"
    fails = [g for g, v in gate_vals.items() if v == "Fail"]
    holds = [g for g, v in gate_vals.items() if v == "Hold"]
    status = "Fail" if fails else ("Hold" if holds else "Pass")
    return {
        "price": price, "net": net, "down": down, "prob": prob,
        "r1": t["sa"] / price, "r2": net / price, "r3": down / price,
        "scores": scores, "dims": dims, "total": total,
        "gate_vals": gate_vals, "fails": fails, "holds": holds, "status": status,
    }


def split_weights(f):
    rest = 1 - f
    return {"financial": f,
            "strategic": rest * NONFIN_SPLIT["strategic"],
            "integration": rest * NONFIN_SPLIT["integration"]}


def flip_points(a, b):
    """Financial weights (strategic:integration kept at 35:25) where a and b swap order."""
    flips, prev = [], 0
    for step in range(0, 901):
        w = split_weights(step / 1000)
        d = evaluate(a, dim_w=w)["total"] - evaluate(b, dim_w=w)["total"]
        sign = (d > 1e-9) - (d < -1e-9)
        if sign and prev and sign != prev:
            flips.append(step / 1000)
        if sign:
            prev = sign
    return flips


def build_report(targets):
    by_id = {t["id"]: t for t in targets}
    ids = [t["id"] for t in targets]
    base = {i: evaluate(by_id[i]) for i in ids}
    floor = {i: evaluate(by_id[i], floor=True) for i in ids}
    L = []

    def table(headers, rows):
        L.append("| " + " | ".join(headers) + " |")
        L.append("|" + "|".join("---" for _ in headers) + "|")
        for r in rows:
            L.append("| " + " | ".join(str(c) for c in r) + " |")
        L.append("")

    L.append("# Shortlist scorecard: generated output")
    L.append("")
    L.append("Money in USD millions, all hypothetical. Qualitative scores 1-5 (5 = most attractive; "
             "for integration criteria 5 = least difficult). Evidence: V verified, M management claim, U unknown.")
    L.append("")

    L.append("## 0. Target key")
    table(["ID", "Name", "Notes"], [[i, by_id[i]["name"], by_id[i]["notes"]] for i in ids])

    L.append("## 1. Screening gates")
    gate_rows = []
    for i in ids:
        b = base[i]
        gv = b["gate_vals"]
        result = b["status"]
        if b["fails"]:
            result += " (" + ", ".join(b["fails"]) + ")"
        elif b["holds"]:
            result += " (" + ", ".join(b["holds"]) + ")"
        gate_rows.append([i] + [gv[g] for g in GATE_KEYS] + [gv["G3a"], gv["G3b"], result])
    table(["ID"] + GATE_KEYS + ["G3a: standalone >= 80% of price",
                                "G3b: standalone + net synergy >= price", "Gate result"], gate_rows)

    L.append("## 2. Criterion scores (score, with evidence flag or metric in brackets)")
    rows = [
        ["F1 Standalone value / price"] + [f"{base[i]['scores']['F1']} ({base[i]['r1']:.2f})" for i in ids],
        ["F2 Risk-adj. net synergy / price"] + [f"{base[i]['scores']['F2']} ({base[i]['r2']*100:.1f}%)" for i in ids],
        ["F3 Downside value / price"] + [f"{base[i]['scores']['F3']} ({base[i]['r3']:.2f})" for i in ids],
    ]
    for k in QUAL_KEYS:
        rows.append([CRIT_LABELS[k]] + [f"{by_id[i]['q'][k]} ({by_id[i]['ev'][k]})" for i in ids])
    table(["Criterion"] + ids, rows)

    L.append("## 3. Dimension scores, totals, and walk-away price")
    trows = []
    for i in ids:
        b, f = base[i], floor[i]
        if b["status"] == "Fail":
            decision = "Excluded: fails " + ", ".join(b["fails"])
        elif b["status"] == "Hold":
            decision = "Provisional: hold on " + ", ".join(b["holds"])
        elif b["total"] < SHORTLIST_BASE_MIN:
            decision = f"Passes gates; base below {SHORTLIST_BASE_MIN}"
        elif f["total"] < SHORTLIST_FLOOR_MIN:
            decision = f"Passes gates; floor below {SHORTLIST_FLOOR_MIN}"
        else:
            decision = "Shortlist"
        walk = by_id[i]["sa"] + b["net"]
        headroom = walk / by_id[i]["price"] - 1
        trows.append([
            i,
            f"{b['dims']['financial']:.2f}",
            f"{b['dims']['strategic']:.2f}",
            f"{b['dims']['integration']:.2f}",
            f"{b['total']:.3f}",
            f"{f['total']:.3f}",
            f"{walk:.0f}",
            f"{by_id[i]['price']:.0f}",
            f"{headroom:+.1%}",
            b["status"],
            decision,
        ])
    table(["ID", "Financial", "Strategic", "Integration", "Base total", "Floor total",
           "Walk-away price", "Asking price", "Headroom to walk-away", "Gate status", "Decision"], trows)
    L.append("Walk-away price = standalone base value + risk-adjusted net synergies (the price at which G3b binds). "
             "Headroom below 0% means the asking price is already above it.")
    L.append("")

    L.append("## 4. Ranking among gate-passing targets (base case)")
    elig = sorted([i for i in ids if base[i]["status"] == "Pass"], key=lambda i: -base[i]["total"])
    if not elig:
        L.append("No target passes all gates.")
    for n, i in enumerate(elig, 1):
        line = f"{n}. {i} {by_id[i]['name']}: {base[i]['total']:.3f}"
        if n < len(elig):
            gap = base[i]["total"] - base[elig[n]]["total"]
            if gap < CLOSE_CALL_GAP:
                line += f" (gap to next {gap:.3f}: close call; resolve in diligence before ranking)"
        L.append(line)
    others = [i for i in ids if i not in elig]
    for i in others:
        L.append(f"- Not ranked: {i} ({base[i]['status']}; {', '.join(base[i]['fails'] + base[i]['holds'])})")
    L.append("")

    L.append("## 5. Sensitivity checks")
    srows = []
    for label, kw in SCENARIOS:
        res = {i: evaluate(by_id[i], **kw) for i in ids}
        cells = [f"{res[i]['total']:.2f}" + ("" if res[i]["status"] == "Pass" else f" [{res[i]['status']}]")
                 for i in ids]
        el = sorted([i for i in ids if res[i]["status"] == "Pass"], key=lambda i: -res[i]["total"])
        if not el:
            order = "no target passes gates"
        else:
            order = el[0]
            for prev, cur in zip(el, el[1:]):
                gap = res[prev]["total"] - res[cur]["total"]
                order += (" ~ " if gap < CLOSE_CALL_GAP else " > ") + cur
        excl = [i for i in ids if res[i]["status"] != "Pass"]
        if excl:
            order += " | not ranked: " + ", ".join(f"{i} [{res[i]['status']}]" for i in excl)
        srows.append([label] + cells + [order])
    table(["Scenario"] + ids + ["Order (gate-passing targets)"], srows)
    L.append("[Fail] or [Hold] = gate status in that scenario. '>' = clear gap; '~' = gap below "
             f"{CLOSE_CALL_GAP}, treat as a tie.")
    L.append("")

    L.append("## 6. Weight break-even points (base-case pairs)")
    if len(elig) < 2:
        L.append("Fewer than two gate-passing targets; no pairwise comparison.")
    for a, b in combinations(elig, 2):
        flips = flip_points(by_id[a], by_id[b])
        leader = a if base[a]["total"] > base[b]["total"] else b
        if flips:
            L.append(f"- {a} vs {b}: {leader} leads at the base 40% financial weight; order flips at "
                     f"financial weight ~{flips[0]:.1%} (strategic:integration fixed at 35:25).")
        else:
            L.append(f"- {a} vs {b}: no order flip for financial weight between 0% and 90%.")
    L.append("")
    return "\n".join(L) + "\n"


def main():
    ap = argparse.ArgumentParser(description="Score acquisition targets against the shortlist framework.")
    ap.add_argument("csv_path")
    ap.add_argument("--out", default=None, help="Write the markdown report to this file.")
    args = ap.parse_args()
    targets = load_targets(args.csv_path)
    report = build_report(targets)
    print(report)
    if args.out:
        Path(args.out).write_text(report, encoding="utf-8")


if __name__ == "__main__":
    main()
