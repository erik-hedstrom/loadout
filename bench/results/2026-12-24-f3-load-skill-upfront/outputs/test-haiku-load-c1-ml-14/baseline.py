#!/usr/bin/env python3
"""Popularity and item-co-occurrence baselines with leakage-safe offline evaluation.

Standard library only (Python 3.8+). Example:

    python baseline.py --purchases data/purchases_sample.csv --products data/products_sample.csv --val-start 2026-05-04 --test-start 2026-07-01 --end 2026-09-01

Time rules (details in RECOMMENDATIONS_DESIGN.md):
  * A period [start, end) has weekly anchors t with t + horizon <= end.
  * The co-occurrence model for a period is fit only on purchases with timestamp < start.
  * Recommendations at anchor t use only purchases with timestamp < t.
  * Targets are purchases with t <= timestamp < t + horizon.
  * Catalog availability is evaluated as of t.
"""
import argparse
import csv
import math
import random
from bisect import bisect_left
from collections import defaultdict
from datetime import datetime, timedelta

RECENT_N = 5  # number of most recently bought distinct products used as seeds


def ts(text):
    return datetime.fromisoformat(text.strip())


def load_purchases(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append((ts(r["purchased_at"]), r["customer_id"].strip(), r["product_id"].strip()))
    rows.sort()
    return rows


def load_products(path):
    catalog = {}
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            disc = r["discontinued_at"].strip()
            catalog[r["product_id"].strip()] = (ts(r["listed_at"]), ts(disc) if disc else None)
    return catalog


def is_available(catalog, pid, t):
    """As-of-t availability: listed by t and not yet discontinued at t."""
    if pid not in catalog:
        return False
    listed, disc = catalog[pid]
    return listed <= t and (disc is None or t < disc)


class History:
    """Per-customer and global purchase indexes. All queries are time-window based."""

    def __init__(self, rows):
        self.rows = rows  # sorted (timestamp, customer, product)
        self.all_ts = [r[0] for r in rows]
        self.items = defaultdict(list)  # customer -> [(timestamp, product)] ascending
        self.keys = defaultdict(list)   # customer -> [timestamp] ascending, for bisect
        for t_, c, p in rows:
            self.items[c].append((t_, p))
            self.keys[c].append(t_)

    def customers(self):
        return list(self.items)

    def upto(self, c, t):
        """Customer's purchases strictly before t."""
        return self.items.get(c, [])[: bisect_left(self.keys.get(c, []), t)]

    def between(self, c, start, end):
        """Customer's purchases with start <= timestamp < end."""
        keys = self.keys.get(c, [])
        return self.items.get(c, [])[bisect_left(keys, start): bisect_left(keys, end)]


def fit_item_model(rows, cutoff):
    """Owner counts and item-item co-occurrence from purchases strictly before cutoff."""
    baskets = defaultdict(set)
    owners = defaultdict(set)
    for t_, c, p in rows:  # rows are sorted by time, so we can stop at cutoff
        if t_ >= cutoff:
            break
        baskets[c].add(p)
        owners[p].add(c)
    n = {p: len(cs) for p, cs in owners.items()}
    cooc = defaultdict(lambda: defaultdict(int))
    for items in baskets.values():
        items = sorted(items)
        for i, a in enumerate(items):
            for b in items[i + 1:]:
                cooc[a][b] += 1
                cooc[b][a] += 1
    return n, cooc


def popularity(hist, t, window_days):
    """Distinct buyers per product in [t - window_days, t)."""
    lo = bisect_left(hist.all_ts, t - timedelta(days=window_days))
    hi = bisect_left(hist.all_ts, t)
    buyers = defaultdict(set)
    for _, c, p in hist.rows[lo:hi]:
        buyers[p].add(c)
    return {p: len(cs) for p, cs in buyers.items()}


def recommend(c, t, hist, catalog, model, pop, method, mode, k):
    """Top-k product ids for customer c at time t.

    method: "popularity" or "cooccurrence" (co-occurrence score, ties broken by popularity)
    mode:   "all" (repeat purchases allowed) or "new" (exclude products owned before t)
    Returns (top_k, candidates, owned).
    """
    n, cooc = model
    past = hist.upto(c, t)
    assert all(t_ < t for t_, _ in past), "future purchase reached the recommender"
    owned = {p for _, p in past}
    last_seen = {}
    for t_, p in past:  # ascending, so the last write is the most recent purchase
        last_seen[p] = t_
    seeds = sorted(last_seen, key=last_seen.get, reverse=True)[:RECENT_N]
    cands = [p for p in catalog
             if is_available(catalog, p, t) and (mode == "all" or p not in owned)]
    scored = []
    for b in cands:
        s = 0.0
        if method == "cooccurrence":
            for a in seeds:
                cnt = cooc.get(a, {}).get(b, 0)
                if cnt:  # cnt > 0 implies both a and b are in n
                    s += cnt / math.sqrt(n[a] * n[b])
        scored.append((-s, -pop.get(b, 0), b))
    scored.sort()
    return [b for _, _, b in scored[:k]], cands, owned


def metrics(top, target, cands, k):
    """Return (recall@k, ndcg@k, hit@k, candidate_ceiling) for one (customer, anchor)."""
    hits = [1.0 if p in target else 0.0 for p in top]
    rel = len(target)
    dcg = sum(h / math.log2(i + 2) for i, h in enumerate(hits))
    idcg = sum(1.0 / math.log2(i + 2) for i in range(min(k, rel)))
    recall = sum(hits) / rel
    hit = 1.0 if any(hits) else 0.0
    ceiling = sum(1 for p in target if p in cands) / rel
    return recall, dcg / idcg, hit, ceiling


def anchors_for(start, end, horizon):
    """Weekly anchors whose full horizon fits inside [start, end)."""
    out, t = [], start
    while t + horizon <= end:
        out.append(t)
        t += timedelta(days=7)
    return out


def leak_check(rows, catalog, start, t, args):
    """Recommendations at t must not change when every purchase at or after t is removed."""
    full = History(rows)
    trunc = History([r for r in rows if r[0] < t])
    model = fit_item_model(rows, start)
    pop_full = popularity(full, t, args.pop_window)
    pop_trunc = popularity(trunc, t, args.pop_window)
    for c in full.customers():
        a, _, _ = recommend(c, t, full, catalog, model, pop_full, "cooccurrence", "all", args.k)
        b, _, _ = recommend(c, t, trunc, catalog, model, pop_trunc, "cooccurrence", "all", args.k)
        if a != b:
            raise AssertionError(f"future leakage for {c} at {t.date()}: {a} != {b}")


def run_period(rows, hist, catalog, start, end, args, mode, method):
    horizon = timedelta(days=args.horizon)
    model = fit_item_model(rows, start)  # only purchases before the period start
    records = []
    for t in anchors_for(start, end, horizon):
        pop = popularity(hist, t, args.pop_window)
        for c in hist.customers():
            future = {p for _, p in hist.between(c, t, t + horizon)}
            if not future:
                continue
            top, cands, owned = recommend(c, t, hist, catalog, model, pop, method, mode, args.k)
            target = future - owned if mode == "new" else future
            if not target:
                continue
            recall, ndcg, hit, ceiling = metrics(top, target, set(cands), args.k)
            records.append({"customer": c, "anchor": t, "cold": not owned,
                            "recall": recall, "ndcg": ndcg, "hit": hit, "ceiling": ceiling})
    return records


def bootstrap_ci(groups, iters, rng):
    """95% customer-level bootstrap interval for the mean of the row values."""
    keys = list(groups)
    stats = []
    for _ in range(iters):
        total, count = 0.0, 0
        for key in (rng.choice(keys) for _ in keys):
            total += sum(groups[key])
            count += len(groups[key])
        stats.append(total / count)
    stats.sort()
    return stats[int(0.025 * iters)], stats[int(0.975 * iters) - 1]


def avg(rows, key):
    return sum(r[key] for r in rows) / len(rows)


def report(title, records, k, iters):
    print(title)
    if not records:
        print("  no evaluable rows")
        return
    rng = random.Random(42)
    for seg in ("all", "warm", "cold"):
        rs = [r for r in records if seg == "all" or r["cold"] == (seg == "cold")]
        if not rs:
            print(f"  {seg:<5} no rows")
            continue
        groups = defaultdict(list)
        for r in rs:
            groups[r["customer"]].append(r["ndcg"])
        lo, hi = bootstrap_ci(groups, iters, rng)
        print(f"  {seg:<5} rows={len(rs):4d} customers={len(groups):3d} "
              f"ndcg@{k}={avg(rs, 'ndcg'):.3f} [95% CI {lo:.3f}, {hi:.3f}] "
              f"recall@{k}={avg(rs, 'recall'):.3f} hit@{k}={avg(rs, 'hit'):.3f} "
              f"candidate_ceiling={avg(rs, 'ceiling'):.3f}")


def main():
    ap = argparse.ArgumentParser(description="Leakage-safe evaluation of popularity and co-occurrence baselines.")
    ap.add_argument("--purchases", required=True, help="CSV: customer_id, product_id, purchased_at")
    ap.add_argument("--products", required=True, help="CSV: product_id, listed_at, discontinued_at (blank = none)")
    ap.add_argument("--val-start", required=True, help="first day of validation period, e.g. 2026-05-04")
    ap.add_argument("--test-start", required=True, help="first day of test period (validation ends here)")
    ap.add_argument("--end", required=True, help="end of test period (exclusive)")
    ap.add_argument("--horizon", type=int, default=28, help="purchase window in days")
    ap.add_argument("--k", type=int, default=10, help="list length")
    ap.add_argument("--pop-window", type=int, default=90, help="popularity lookback in days")
    ap.add_argument("--bootstrap", type=int, default=1000, help="bootstrap iterations (>= 1)")
    args = ap.parse_args()

    rows = load_purchases(args.purchases)
    catalog = load_products(args.products)
    hist = History(rows)
    horizon = timedelta(days=args.horizon)
    periods = [("validation", ts(args.val_start), ts(args.test_start)),
               ("test", ts(args.test_start), ts(args.end))]

    for name, start, end in periods:
        anchors = anchors_for(start, end, horizon)
        if not anchors:
            print(f"\n### {name}: no anchors fit in the period")
            continue
        print(f"\n### {name}: model fit on purchases < {start.date()}; "
              f"{len(anchors)} weekly anchors from {anchors[0].date()} to {anchors[-1].date()}")
        leak_check(rows, catalog, start, anchors[0], args)
        print("  leakage check passed (recommendations unchanged when future purchases removed)")
        for mode in ("all", "new"):
            for method in ("popularity", "cooccurrence"):
                records = run_period(rows, hist, catalog, start, end, args, mode, method)
                report(f"  mode={mode} method={method}", records, args.k, args.bootstrap)


if __name__ == "__main__":
    main()
