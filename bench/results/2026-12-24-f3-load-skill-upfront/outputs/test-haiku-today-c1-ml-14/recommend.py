#!/usr/bin/env python3
"""Leakage-safe popularity and item-item baselines for purchase-history recommendations.

Standard library only (Python 3.10+; uses bisect with key=).

Protocol (see README.md for the reasoning):
  * Cutoffs c0 < c1 < ... < cn define consecutive folds [c_k, c_{k+1}).
  * Fold k is fit using only purchases with ts < c_k.
  * Serve times t are weekly within the fold, with t + H <= c_{k+1}, so every target
    window [t, t + H) stays inside the fold.
  * At t, history = purchases with ts < t; candidates = products bought by anyone in [t - W, t).
  * Target = products the customer buys in [t, t + H) that they had not bought before t.
  * The last fold is the test fold. Earlier folds are validation; touch test once.

Example:
  python make_sample_data.py
  python recommend.py --purchases sample_data/purchases.csv ^
      --cutoffs 2025-07-01,2026-01-01,2026-07-01,2026-12-01 --horizon-days 28 --k 10
"""
import argparse
import bisect
import csv
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timedelta

TS_FMT = "%Y-%m-%d %H:%M:%S"


def parse_ts(s):
    return datetime.strptime(s.strip(), TS_FMT)


def load_purchases(path):
    """Return time-sorted (customer, product, ts) tuples. Exact duplicate rows are dropped."""
    seen, rows = set(), []
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            key = (r["customer_id"], r["product_id"], r["ts"])
            if key in seen:
                continue
            seen.add(key)
            rows.append((r["customer_id"], r["product_id"], parse_ts(r["ts"])))
    rows.sort(key=lambda r: r[2])
    return rows


def build_customer_index(rows):
    """customer -> (sorted timestamps, products in the same order). rows must be time-sorted."""
    idx = defaultdict(lambda: ([], []))
    for c, p, ts in rows:
        idx[c][0].append(ts)
        idx[c][1].append(p)
    return idx


def window_slice(rows, start, end):
    """Rows with start <= ts < end. rows must be time-sorted."""
    i = bisect.bisect_left(rows, start, key=lambda r: r[2])
    j = bisect.bisect_left(rows, end, key=lambda r: r[2])
    return rows[i:j]


def trailing_popularity(rows, t, window):
    """Number of distinct customers who bought each product in [t - window, t)."""
    buyers = defaultdict(set)
    for c, p, _ in window_slice(rows, t - window, t):
        buyers[p].add(c)
    return Counter({p: len(cs) for p, cs in buyers.items()})


# ---------------------------------------------------------------- models
class Popularity:
    """Ranks candidates by distinct buyers in the trailing window."""

    name = "popularity"

    def __init__(self, train_rows, **_):
        pass

    def score(self, owned, owned_ts, t, candidates, pop):
        return {p: float(pop[p]) for p in candidates}


class ItemItem:
    """Cosine item-item co-occurrence from training customers, weighted by how recently
    the target customer bought each owned product. Zero scores fall back to popularity."""

    name = "item_item"

    def __init__(self, train_rows, half_life_days=60.0, **_):
        self.half_life = half_life_days
        baskets = defaultdict(set)
        for c, p, _ in train_rows:
            baskets[c].add(p)
        self.n = Counter()              # n[a]: training customers who bought a
        self.co = defaultdict(Counter)  # co[a][b]: training customers who bought a and b
        for basket in baskets.values():
            for a in basket:
                self.n[a] += 1
                for b in basket:
                    if a != b:
                        self.co[a][b] += 1

    def sim(self, a, b):
        c = self.co.get(a, {}).get(b, 0)
        if c == 0:
            return 0.0
        return c / math.sqrt(self.n[a] * self.n[b])

    def score(self, owned, owned_ts, t, candidates, pop):
        last_ts = {}
        for p, ts in zip(owned, owned_ts):  # timestamps ascending, so the last write is the latest
            last_ts[p] = ts
        weights = {p: 0.5 ** ((t - ts).total_seconds() / 86400.0 / self.half_life)
                   for p, ts in last_ts.items()}
        return {q: sum(w * self.sim(a, q) for a, w in weights.items()) for q in candidates}


# ---------------------------------------------------------------- evaluation
def ranked_candidates(scores, pop, candidates):
    return sorted(candidates, key=lambda q: (-scores[q], -pop[q], q))


def rank_metrics(ranked, target, k):
    """Binary-relevance Recall@k, NDCG@k and HitRate@k. target must be non-empty."""
    hits = [i for i, p in enumerate(ranked[:k]) if p in target]
    dcg = sum(1.0 / math.log2(i + 2) for i in hits)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(min(k, len(target))))
    return {"recall": len(hits) / len(target),
            "ndcg": dcg / idcg,
            "hit": 1.0 if hits else 0.0}


def run_fold(model_cls, rows, by_cust, fold_start, fold_end, H, step, W, K, model_kwargs):
    # Fit data: strictly before the fold start.
    train = [r for r in rows if r[2] < fold_start]
    if train:
        assert train[-1][2] < fold_start
    model = model_cls(train, **model_kwargs)

    out, recommended = [], set()
    t = fold_start
    while t + H <= fold_end:
        w_end = t + H
        pop = trailing_popularity(rows, t, W)           # uses only ts in [t - W, t)
        cands_all = list(pop)
        active = {c for c, _, _ in window_slice(rows, t, w_end)}
        for c in active:
            times, prods = by_cust[c]
            k_hist = bisect.bisect_left(times, t)        # history: ts < t
            hist_p, hist_t = prods[:k_hist], times[:k_hist]
            owned = set(hist_p)
            fut = prods[k_hist:bisect.bisect_left(times, w_end)]   # target window [t, t+H)
            target = set(fut) - owned                    # discovery target: new to the customer
            if not target:
                continue
            cands = [q for q in cands_all if q not in owned]
            scores = model.score(hist_p, hist_t, t, cands, pop)
            ranked = ranked_candidates(scores, pop, cands)
            recommended.update(ranked[:K])
            m = rank_metrics(ranked, target, K)
            m.update(slice="warm" if owned else "cold",
                     ceiling=len(target & set(cands)) / len(target),   # reachable at all?
                     repeat_share=len(set(fut) & owned) / len(set(fut)),
                     customer=c, t=t.isoformat())
            out.append(m)
        t += step
    return out, recommended, {p for _, p, _ in train}


def summarize(results):
    summary = {}
    for name in ("all", "warm", "cold"):
        sel = results if name == "all" else [r for r in results if r["slice"] == name]
        if not sel:
            continue
        n = len(sel)
        s = {"n": n,
             "ceiling": round(sum(r["ceiling"] for r in sel) / n, 4),
             "repeat_share": round(sum(r["repeat_share"] for r in sel) / n, 4)}
        for m in ("recall", "ndcg", "hit"):
            vals = [r[m] for r in sel]
            mu = sum(vals) / n
            var = sum((v - mu) ** 2 for v in vals) / (n - 1) if n > 1 else 0.0
            s[m] = round(mu, 4)
            s[m + "_se"] = round(math.sqrt(var / n), 4)   # naive SE; see README for clustering caveat
        summary[name] = s
    return summary


def build_argparser():
    ap = argparse.ArgumentParser(description="Evaluate popularity and item-item baselines.")
    ap.add_argument("--purchases", required=True, help="CSV with customer_id,product_id,ts")
    ap.add_argument("--cutoffs", required=True,
                    help="ascending YYYY-MM-DD list; all but last pair are validation, last is test")
    ap.add_argument("--horizon-days", type=int, default=28)
    ap.add_argument("--step-days", type=int, default=7)
    ap.add_argument("--pop-window-days", type=int, default=90)
    ap.add_argument("--half-life-days", type=float, default=60.0)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--out", default="results.json")
    return ap


def main():
    args = build_argparser().parse_args()
    cuts = [datetime.strptime(x.strip(), "%Y-%m-%d") for x in args.cutoffs.split(",")]
    if len(cuts) < 3 or cuts != sorted(cuts):
        raise SystemExit("--cutoffs needs >=3 ascending dates: validation fold(s), then one test fold")
    H = timedelta(days=args.horizon_days)
    step = timedelta(days=args.step_days)

    rows = load_purchases(args.purchases)
    by_cust = build_customer_index(rows)
    print(f"loaded {len(rows)} purchases, {len(by_cust)} customers, "
          f"{len({p for _, p, _ in rows})} products")

    models = {
        "popularity": (Popularity, {}),
        "item_item": (ItemItem, {"half_life_days": args.half_life_days}),
    }
    folds = list(zip(cuts[:-1], cuts[1:]))
    report = {}
    for fi, (fs, fe) in enumerate(folds):
        role = "test" if fi == len(folds) - 1 else "validation"
        for name, (cls, kw) in models.items():
            res, recommended, train_products = run_fold(
                cls, rows, by_cust, fs, fe, H, step, args.pop_window_days, args.k, kw)
            summ = summarize(res)
            summ["coverage"] = round(len(recommended) / max(1, len(train_products)), 4)
            report[f"{role}:{fs.date()}..{fe.date()}:{name}"] = summ
            a = summ.get("all", {})
            print(f"[{role}] {fs.date()}..{fe.date()} {name:<10} n={a.get('n', 0)} "
                  f"recall@{args.k}={a.get('recall', 0):.4f}+/-{a.get('recall_se', 0):.4f} "
                  f"ndcg@{args.k}={a.get('ndcg', 0):.4f}+/-{a.get('ndcg_se', 0):.4f} "
                  f"ceiling={a.get('ceiling', 0):.3f} coverage={summ['coverage']:.3f} "
                  f"repeat_share={a.get('repeat_share', 0):.3f}")
            for sl in ("warm", "cold"):
                if sl in summ:
                    s = summ[sl]
                    print(f"      {sl:<5} n={s['n']:<6} recall={s['recall']:.4f} ndcg={s['ndcg']:.4f}")

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
