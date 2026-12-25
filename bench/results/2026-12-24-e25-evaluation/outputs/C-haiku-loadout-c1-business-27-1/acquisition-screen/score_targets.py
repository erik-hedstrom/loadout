#!/usr/bin/env python3
"""Shortlist scorer for the acquisition screen. Standard library only.

Usage:
    python -I score_targets.py <folder>

<folder> must contain criteria.csv, scores.csv and gates.csv.
Prints the report and writes shortlist_results.md into <folder>.

Scoring (see FRAMEWORK.md):
  adjusted = 3 + c * (raw - 3)          c = 1.0 high, 0.75 medium, 0.5 low
  points   = weight * (adjusted - 1) / 4
  total    = sum over dimensions of dimension_weight * dimension_points / dimension_max
Gates are checked first: any FAIL excludes the target; any UNKNOWN marks it OPEN.
"""
import csv
import sys
from collections import defaultdict
from pathlib import Path

CONFIDENCE = {"high": 1.0, "medium": 0.75, "low": 0.5}
DIM_WEIGHTS = {"Strategic": 40.0, "Integration": 30.0, "Financial": 30.0}

# (name, dimension weights, which points table to use)
SCENARIOS = [
    ("Base 40/30/30", {"Strategic": 40, "Integration": 30, "Financial": 30}, "adj"),
    ("Equal thirds", {"Strategic": 100 / 3, "Integration": 100 / 3, "Financial": 100 / 3}, "adj"),
    ("Financial-heavy 30/25/45", {"Strategic": 30, "Integration": 25, "Financial": 45}, "adj"),
    ("Integration-heavy 30/45/25", {"Strategic": 30, "Integration": 45, "Financial": 25}, "adj"),
    ("Strategic-heavy 50/25/25", {"Strategic": 50, "Integration": 25, "Financial": 25}, "adj"),
    ("Base weights, confidence adjustment off", DIM_WEIGHTS, "raw"),
]


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def dimension_points(inputs, weight, dim_of, use_confidence=True):
    """inputs: {criterion: (raw, label)} -> {dimension: points}."""
    points = defaultdict(float)
    for cid, (raw, label) in inputs.items():
        c = CONFIDENCE[label] if use_confidence else 1.0
        adjusted = 3 + c * (raw - 3)
        points[dim_of[cid]] += weight[cid] * (adjusted - 1) / 4
    return points


def total(points, dim_max, dim_weights):
    return sum(dim_weights[d] * points[d] / dim_max[d] for d in DIM_WEIGHTS)


def main(folder):
    folder = Path(folder)

    # --- criteria and weights -------------------------------------------
    criteria = read_csv(folder / "criteria.csv")
    weight = {r["id"]: float(r["weight"]) for r in criteria}
    dim_of = {r["id"]: r["dimension"] for r in criteria}
    dim_max = defaultdict(float)
    for cid, w in weight.items():
        dim_max[dim_of[cid]] += w
    for d in DIM_WEIGHTS:
        if abs(dim_max[d] - DIM_WEIGHTS[d]) > 1e-9:
            sys.exit(f"criteria.csv: {d} weights sum to {dim_max[d]}, expected {DIM_WEIGHTS[d]}")

    # --- raw scores ------------------------------------------------------
    inputs = defaultdict(dict)
    for r in read_csv(folder / "scores.csv"):
        label = r["confidence"].strip().lower()
        if label not in CONFIDENCE:
            sys.exit(f"scores.csv: unknown confidence '{r['confidence']}' for {r['target']} {r['criterion']}")
        raw = float(r["raw"])
        if not 1 <= raw <= 5:
            sys.exit(f"scores.csv: raw score {raw} outside 1-5 for {r['target']} {r['criterion']}")
        if r["criterion"] not in weight:
            sys.exit(f"scores.csv: unknown criterion {r['criterion']}")
        inputs[r["target"]][r["criterion"]] = (raw, label)
    for t, rows in inputs.items():
        missing = sorted(set(weight) - set(rows))
        if missing:
            sys.exit(f"scores.csv: {t} is missing criteria {missing}")

    # --- gates -----------------------------------------------------------
    gates = defaultdict(list)
    for r in read_csv(folder / "gates.csv"):
        gates[r["target"]].append((r["gate"], r["result"].strip().upper(), r.get("note", "")))

    status = {}
    for t in inputs:
        results = [res for _, res, _ in gates.get(t, [])]
        if "FAIL" in results:
            status[t] = "EXCLUDED"
        elif "UNKNOWN" in results or not results:
            status[t] = "OPEN"
        else:
            status[t] = "ELIGIBLE"

    pts_adj = {t: dimension_points(inputs[t], weight, dim_of, True) for t in inputs}
    pts_raw = {t: dimension_points(inputs[t], weight, dim_of, False) for t in inputs}

    lines = ["# Shortlist results", ""]

    lines += ["## Gates", "", "| Target | Status | Gate results |", "|---|---|---|"]
    for t in inputs:
        res = ", ".join(f"{g}={x}" for g, x, _ in gates.get(t, []))
        lines.append(f"| {t} | {status[t]} | {res} |")
    lines.append("")
    for t in inputs:
        for g, x, note in gates.get(t, []):
            if x != "PASS":
                lines.append(f"- {t} {g} {x}: {note}")
    lines.append("")

    lines += ["## Weighted scores (base weights, confidence-adjusted)", "",
              "| Target | Status | Strategic /40 | Integration /30 | Financial /30 | Total /100 |",
              "|---|---|---|---|---|---|"]
    for t in inputs:
        p = pts_adj[t]
        lines.append(f"| {t} | {status[t]} | {p['Strategic']:.2f} | {p['Integration']:.2f} | "
                     f"{p['Financial']:.2f} | {total(p, dim_max, DIM_WEIGHTS):.1f} |")
    lines.append("")

    lines += ["## Sensitivity: totals and ranking (excluded targets shown, not ranked)", ""]
    targets = list(inputs)
    lines.append("| Scenario | " + " | ".join(targets) + " | Ranking (non-excluded) |")
    lines.append("|---|" + "---|" * len(targets) + "---|")
    for name, dw, table in SCENARIOS:
        pts = pts_adj if table == "adj" else pts_raw
        tot = {t: total(pts[t], dim_max, dw) for t in targets}
        ranked = sorted((t for t in targets if status[t] != "EXCLUDED"), key=lambda t: -tot[t])
        cells = " | ".join(f"{tot[t]:.1f}" for t in targets)
        lines.append(f"| {name} | {cells} | {' > '.join(ranked)} |")
    lines.append("")

    report = "\n".join(lines) + "\n"
    print(report)
    (folder / "shortlist_results.md").write_text(report, encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -I score_targets.py <folder>")
    main(sys.argv[1])
