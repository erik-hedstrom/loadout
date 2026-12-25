#!/usr/bin/env python3
"""Acquisition shortlist scorer (standard library only).

    python score_targets.py --inputs inputs --config config.json --out output

Reads gates.csv, valuation.csv, criteria.csv and config.json. It:
  1. Applies nonnegotiable gates (qualitative and numeric). Gates come first:
     a FAIL excludes a target no matter how high its weighted score is.
  2. Computes the risk-adjusted value of each target from its scenario inputs.
  3. Scores weighted criteria on a 1-5 scale, adjusts each score for confidence,
     and combines them into a 0-100 total.
  4. Runs sensitivity scenarios defined in config.json.

All sample figures are hypothetical.
"""
import argparse
import csv
import json
import os

PASS, OPEN, FAIL = "PASS", "OPEN", "FAIL"
STATUS_ORDER = {PASS: 0, OPEN: 1, FAIL: 2}
STATUS_LABEL = {PASS: "Eligible", OPEN: "Conditional", FAIL: "Excluded"}
SCEN = ("up", "base", "down")


class InputError(Exception):
    pass


def read_csv(path):
    if not os.path.exists(path):
        raise InputError(f"Missing input file: {path}")
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def num(value, field, target):
    try:
        return float(value)
    except (TypeError, ValueError):
        raise InputError(f"{target}: field '{field}' must be a number, got {value!r}")


def metric_score(x, worst, best):
    """Linear map: `worst` scores 1 and `best` scores 5, clipped to [1, 5].
    Works in either direction because `worst` may be larger than `best`."""
    frac = (x - worst) / (best - worst)
    return 1 + 4 * min(1.0, max(0.0, frac))


def load_inputs(folder):
    gates = {r["target"]: r for r in read_csv(os.path.join(folder, "gates.csv"))}
    vals = {r["target"]: r for r in read_csv(os.path.join(folder, "valuation.csv"))}
    crit = {}
    for r in read_csv(os.path.join(folder, "criteria.csv")):
        crit.setdefault(r["target"], {})[r["criterion"]] = r
    return gates, vals, crit


def valuation(t, v, adj, lim):
    """Price, scenario values, probability-weighted value and downside loss."""
    price_mult = adj.get("price_mult", 1.0)
    upfront = num(v["upfront_ev"], "upfront_ev", t) * price_mult
    earnout = num(v["expected_earnout"], "expected_earnout", t) * price_mult
    costs = num(v["transaction_costs"], "transaction_costs", t)
    price = upfront + earnout + costs

    probs = {s: num(v[f"p_{s}"], f"p_{s}", t) for s in SCEN}
    shift = adj.get("prob_shift", 0.0)          # moves weight from base to down
    probs["down"] += shift
    probs["base"] -= shift
    if abs(sum(probs.values()) - 1) > 1e-6 or min(probs.values()) < 0:
        raise InputError(f"{t}: scenario probabilities must be >= 0 and sum to 1")

    # Synergy value is PV of run-rate synergies times a realisation factor.
    syn_pv = (num(v["syn_runrate_at"], "syn_runrate_at", t)
              * num(v["syn_pv_multiplier"], "syn_pv_multiplier", t)
              * adj.get("syn_mult", 1.0))
    scen = {}
    for s in SCEN:
        standalone = num(v[f"v_{s}"], f"v_{s}", t)
        realisation = num(v[f"real_{s}"], f"real_{s}", t)
        integ = num(v[f"integ_{s}"], f"integ_{s}", t) * adj.get("integ_mult", 1.0)
        scen[s] = standalone + syn_pv * realisation - integ

    expected = sum(probs[s] * scen[s] for s in SCEN)
    ratio = expected / price
    loss = max(0.0, (price - scen["down"]) / price)
    return {
        "upfront": upfront,
        "price": price,
        "scen": scen,
        "expected": expected,
        "value_ratio": ratio,
        "downside_loss": loss,
        "pf_leverage": num(v["pf_leverage"], "pf_leverage", t),
        # Largest upfront cash that still meets the value hurdle, holding earnout and costs.
        "max_upfront_at_hurdle": expected / lim["min_value_ratio"] - earnout - costs,
    }


def numeric_gates(V, lim):
    return [
        ("N1", "Upfront EV within budget", V["upfront"] <= lim["max_upfront_ev"],
         f"{V['upfront']:.0f} vs max {lim['max_upfront_ev']:.0f}"),
        ("N2", "Pro forma leverage within limit", V["pf_leverage"] <= lim["max_pf_leverage"],
         f"{V['pf_leverage']:.2f}x vs max {lim['max_pf_leverage']:.2f}x"),
        ("N3", "Expected value covers total price", V["value_ratio"] >= lim["min_value_ratio"],
         f"{V['value_ratio']:.3f} vs min {lim['min_value_ratio']:.2f}"),
        ("N4", "Downside loss tolerable", V["downside_loss"] <= lim["max_downside_loss"],
         f"{V['downside_loss']:.1%} vs max {lim['max_downside_loss']:.0%}"),
    ]


def score_target(t, cfg, inputs, adj, profile, conf_off=False, open_as=None):
    gates, vals, crit = inputs
    lim = cfg["buyer_limits"]
    V = valuation(t, vals[t], adj, lim)
    factors = ({k: 1.0 for k in cfg["confidence_factor"]} if conf_off
               else cfg["confidence_factor"])

    # ---- weighted criteria -------------------------------------------------
    rows = []
    for c in cfg["criteria"]:
        cid = c["id"]
        if c["type"] == "computed":
            x = V[c["metric"]]
            raw = metric_score(x, c["worst"], c["best"])
            conf = vals[t]["valuation_confidence"].strip().upper()
            evidence = f"{c['metric']} = {x:.3f} from scenario model"
        else:
            r = crit.get(t, {}).get(cid)
            if r is None:
                raise InputError(f"{t}: no row for {cid} in criteria.csv")
            x = num(r["raw"], cid, t)
            conf = r["confidence"].strip().upper()
            evidence = r.get("evidence", "")
            if c["type"] == "scale":
                if not 1 <= x <= 5:
                    raise InputError(f"{t} {cid}: scale score must be 1-5")
                raw = x
            elif c["type"] == "difficulty":
                if not 1 <= x <= 5:
                    raise InputError(f"{t} {cid}: difficulty must be 1-5")
                raw = 6 - x          # direction flip: less difficulty -> higher score
            else:                    # "metric": linear between worst and best anchors
                raw = metric_score(x, c["worst"], c["best"])
        if conf not in factors:
            raise InputError(f"{t} {cid}: confidence must be H, M or L")
        final = 3 + factors[conf] * (raw - 3)   # shrink toward neutral 3 when unsure
        rows.append({"id": cid, "name": c["name"], "dim": c["dim"], "weight": c["weight"],
                     "raw": raw, "conf": conf, "final": final, "evidence": evidence})

    dim_scores, total = {}, 0.0
    for dim, wd in profile.items():
        members = [r for r in rows if r["dim"] == dim]
        wsum = sum(r["weight"] for r in members)
        avg = sum(r["weight"] * r["final"] for r in members) / wsum
        dim_scores[dim] = avg
        total += wd * avg / 5            # 1..5 average -> 0..100 contribution

    # ---- gates ------------------------------------------------------------
    qual = []
    for gid, label in cfg["qualitative_gates"].items():
        s = gates[t][gid].strip().upper()
        if s not in (PASS, OPEN, FAIL):
            raise InputError(f"{t} {gid}: gate must be PASS, OPEN or FAIL")
        if s == OPEN and open_as:
            s = open_as
        qual.append((gid, label, s))
    nums = numeric_gates(V, lim)
    statuses = [s for _, _, s in qual] + [PASS if g[2] else FAIL for g in nums]
    if FAIL in statuses:
        status = FAIL
    elif OPEN in statuses:
        status = OPEN
    else:
        status = PASS

    flags = [f"{r['id']} {r['name']}: raw score {r['raw']:.1f}"
             for r in rows if r["raw"] <= 2.0]
    flags += [f"{gid} {label}: {s}" for gid, label, s in qual if s != PASS]
    flags += [f"{gid} {label} failed ({detail})" for gid, label, ok, detail in nums if not ok]

    return {"target": t, "V": V, "rows": rows, "dims": dim_scores, "total": total,
            "qual": qual, "nums": nums, "status": status, "flags": flags}


def run(cfg, inputs, profile_name, adj=None, conf_off=False, open_as=None):
    profile = cfg["profiles"][profile_name]
    results = [score_target(t, cfg, inputs, adj or {}, profile, conf_off, open_as)
               for t in inputs[1]]
    results.sort(key=lambda r: (STATUS_ORDER[r["status"]], -r["total"]))
    return results


def top_eligible(results):
    for r in results:
        if r["status"] == PASS:
            return r["target"]
    return "none"


# ---- rendering ---------------------------------------------------------------

def render(cfg, inputs, sens):
    base = sens[0][1]
    order = list(inputs[1].keys())
    out = []
    w = out.append
    lim = cfg["buyer_limits"]
    w("# Shortlist scoring results\n")
    w("Generated by `score_targets.py` from `inputs/` and `config.json`. All figures are hypothetical.\n")
    w("Buyer limits: " + ", ".join([
        f"upfront EV <= {lim['max_upfront_ev']:.0f}",
        f"pro forma leverage <= {lim['max_pf_leverage']:.1f}x",
        f"expected value / total price >= {lim['min_value_ratio']:.2f}",
        f"downside loss <= {lim['max_downside_loss']:.0%}"]) + ".\n")

    w("## 1. Ranking (base case)\n")
    w("Order: status first (Eligible, then Conditional, then Excluded), then total score.\n")
    w("| Rank | Target | Status | Score (0-100) | Strategic fit | Integration ease | Financial | Flags |")
    w("|---|---|---|---|---|---|---|---|")
    for i, r in enumerate(base, 1):
        d = r["dims"]
        flags = "; ".join(r["flags"]) if r["flags"] else "none"
        w(f"| {i} | {r['target']} | {STATUS_LABEL[r['status']]} | {r['total']:.1f} | "
          f"{d['strategic_fit']:.2f} | {d['integration_ease']:.2f} | {d['financial']:.2f} | {flags} |")
    w("\nDimension columns are 1-5 averages after confidence adjustment.\n")

    w("## 2. Gates (applied before weights)\n")
    qids = list(cfg["qualitative_gates"].keys())
    w("| Target | " + " | ".join(f"{g} {cfg['qualitative_gates'][g]}" for g in qids)
      + " | N1 Budget | N2 Leverage | N3 Value hurdle | N4 Downside |")
    w("|---|" + "---|" * (len(qids) + 4))
    for t in order:
        r = next(x for x in base if x["target"] == t)
        cells = [s for _, _, s in r["qual"]] + [PASS if g[2] else FAIL for g in r["nums"]]
        w(f"| {t} | " + " | ".join(cells) + " |")
    w("")
    w("Any FAIL excludes a target. Any OPEN (unknown) makes it Conditional, which means it cannot be shortlisted until resolved.\n")

    w("## 3. Valuation (base case, $M)\n")
    w("| Target | Upfront EV | Expected earnout + costs | Total price | Upside value | Base value | Downside value | Expected value | Value / price | Downside loss | Max upfront at hurdle |")
    w("|---|---|---|---|---|---|---|---|---|---|---|")
    for t in order:
        r = next(x for x in base if x["target"] == t)
        V = r["V"]
        w(f"| {t} | {V['upfront']:.0f} | {V['price'] - V['upfront']:.0f} | {V['price']:.0f} | "
          f"{V['scen']['up']:.0f} | {V['scen']['base']:.0f} | {V['scen']['down']:.0f} | "
          f"{V['expected']:.0f} | {V['value_ratio']:.3f} | {V['downside_loss']:.1%} | "
          f"{V['max_upfront_at_hurdle']:.0f} |")
    w("")

    w("## 4. Criterion scores (base case)\n")
    w("Each cell is `raw score -> confidence-adjusted score (confidence)`. Scores run 1-5, higher is better. Integration rows are shown after direction flip.\n")
    w("| Criterion | Weight | " + " | ".join(order) + " |")
    w("|---|---|" + "---|" * len(order))
    for i, c in enumerate(cfg["criteria"]):
        cells = []
        for t in order:
            r = next(x for x in base if x["target"] == t)
            row = r["rows"][i]
            cells.append(f"{row['raw']:.2f} -> {row['final']:.2f} ({row['conf']})")
        w(f"| {c['id']} {c['name']} | {c['weight']} | " + " | ".join(cells) + " |")
    w("")

    w("## 5. Sensitivity checks\n")
    w("Each cell shows `rank - score - status`. Row order is the scenario list in `config.json`.\n")
    w("| Scenario | " + " | ".join(order) + " | Top eligible |")
    w("|---|" + "---|" * len(order) + "---|")
    for name, res in sens:
        cells = []
        for t in order:
            idx = next(i for i, x in enumerate(res, 1) if x["target"] == t)
            x = res[idx - 1]
            cells.append(f"#{idx} - {x['total']:.1f} - {STATUS_LABEL[x['status']]}")
        w(f"| {name} | " + " | ".join(cells) + f" | {top_eligible(res)} |")
    w("")
    w("Read the table in three passes: (1) does the top eligible target change? (2) does any target move across the Eligible / Conditional / Excluded boundary? (3) which rank swaps depend only on weights, and which depend on valuation assumptions?\n")
    return "\n".join(out) + "\n"


def write_criteria_csv(path, base):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh)
        wr.writerow(["target", "criterion", "name", "dimension", "weight",
                     "raw_score", "confidence", "final_score", "evidence"])
        for r in base:
            for row in r["rows"]:
                wr.writerow([r["target"], row["id"], row["name"], row["dim"], row["weight"],
                             f"{row['raw']:.3f}", row["conf"], f"{row['final']:.3f}",
                             row["evidence"]])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument("--inputs", default=os.path.join(here, "inputs"))
    ap.add_argument("--config", default=os.path.join(here, "config.json"))
    ap.add_argument("--out", default=os.path.join(here, "output"))
    args = ap.parse_args()

    with open(args.config, encoding="utf-8") as fh:
        cfg = json.load(fh)
    for name, prof in cfg["profiles"].items():
        if abs(sum(prof.values()) - 100) > 0.05:
            raise InputError(f"profile '{name}' weights must sum to 100")
    crit_sum = sum(c["weight"] for c in cfg["criteria"])
    if abs(crit_sum - 100) > 0.05:
        raise InputError(f"criterion weights must sum to 100, got {crit_sum}")

    inputs = load_inputs(args.inputs)
    sens = []
    for sc in cfg["scenarios"]:
        res = run(cfg, inputs, sc.get("profile", "base"), sc.get("adj"),
                  sc.get("conf_off", False), sc.get("open_as"))
        sens.append((sc["name"], res))

    os.makedirs(args.out, exist_ok=True)
    text = render(cfg, inputs, sens)
    with open(os.path.join(args.out, "results.md"), "w", encoding="utf-8") as fh:
        fh.write(text)
    write_criteria_csv(os.path.join(args.out, "criterion_scores.csv"), sens[0][1])
    print(text)


if __name__ == "__main__":
    try:
        main()
    except InputError as e:
        raise SystemExit(f"Input error: {e}")
