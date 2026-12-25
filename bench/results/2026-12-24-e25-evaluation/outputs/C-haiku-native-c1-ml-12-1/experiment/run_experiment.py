"""Compare imbalance-handling options for a text classifier under one fixed protocol.

Arms (identical features, model family, C grid, and number of fits):
  none        plain multinomial logistic regression
  weighted    balanced class weights in the loss (training rows only)
  oversample  minority training rows duplicated up to OVERSAMPLE_TARGET x largest class
  none_half   plain model on a 50% stratified subsample (its gap to 'none' = value of more data)
Every arm is scored raw ("raw") and after deployment-prior correction ("pc").
pc is post-hoc and costs no extra fits.

Protocol
  * Outer: StratifiedGroupKFold(5, shuffled), repeated for --seeds seeds (15 folds by default).
    Rows sharing a group_id never cross train/test.
  * Test rows whose normalized text also occurs in the training fold are dropped (exact-duplicate leakage).
  * Inside each outer-train fold: a group-aware 80/20 inner split. Each arm fits one model per
    C in C_GRID on the inner-train part and picks C by deployment-weighted log loss on the
    inner-val part. The outer test fold is not used for any choice.
  * Scoring: outer-test rows are weighted so that class shares match DEPLOY_PRIOR.
  * Decision rules: argmax (drives per-class P/R) and expected-cost minimum (cost-aware).
  * Labels: the 'label' column (noisy, as you would have in practice). 'clean_label' is used
    only for the optional noise report.

Caveat: paired folds from repeated seeds share training data, so the 95% CIs in
paired_vs_none_raw.csv are optimistic. Treat them as a ranking aid, not as formal inference.

Usage:  python run_experiment.py [--data PATH] [--seeds 3]
Needs:  numpy, scipy, scikit-learn >= 1.3
"""
import argparse
import csv
import os
import time

import numpy as np
from scipy import stats
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, precision_recall_fscore_support
from sklearn.model_selection import StratifiedGroupKFold

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DATA = os.path.join(HERE, "..", "data", "sample_tickets.csv")
RESULTS_DIR = os.path.join(HERE, "..", "results")

CLASSES = ["billing", "technical", "account", "cancel_request", "safety_report"]
K = len(CLASSES)
# ASSUMED live traffic mix, in CLASSES order. Replace with the measured mix from logs.
DEPLOY_PRIOR = np.array([0.52, 0.24, 0.14, 0.06, 0.04])
# COST[true, predicted], arbitrary units. ASSUMED. Agree the real values with stakeholders.
COST = np.array([
    #   bill  tech  acct  canc  safe
    [0.0, 1.0, 1.0, 1.0, 2.0],    # billing
    [1.0, 0.0, 1.0, 1.0, 2.0],    # technical
    [1.0, 1.0, 0.0, 1.0, 2.0],    # account
    [5.0, 5.0, 5.0, 0.0, 2.0],    # cancel_request: a missed cancel costs 5
    [50.0, 50.0, 50.0, 50.0, 0.0],  # safety_report: a missed safety report costs 50
])

ARMS = ["none", "weighted", "oversample", "none_half"]
C_GRID = [0.3, 1.0, 3.0]
OVERSAMPLE_TARGET = 0.25  # minority classes are raised to this fraction of the largest class
TFIDF_KWARGS = {"ngram_range": (1, 2), "min_df": 2, "sublinear_tf": True}

KEY_COLS = ["seed", "fold", "arm", "variant", "C", "n_train_rows", "fit_seconds_3C",
            "test_rows", "dropped_test_dupes"]
BASE_METRICS = ["macro_f1", "macro_pr_auc", "dep_logloss", "brier", "ece",
                "cost_argmax", "cost_min_rule"]
PER_CLASS_METRICS = [f"{p}_{c}" for p in ("P", "R", "F1", "PRAUC") for c in CLASSES]
METRIC_COLS = BASE_METRICS + PER_CLASS_METRICS


# ---------- data ----------

def load(path):
    with open(path, newline="", encoding="utf-8") as f:
        recs = list(csv.DictReader(f))
    texts = np.array([r["text"] for r in recs], dtype=object)
    y = np.array([CLASSES.index(r["label"]) for r in recs])
    groups = np.array([r["group_id"] for r in recs])
    clean = None
    if "clean_label" in recs[0]:
        clean = np.array([CLASSES.index(r["clean_label"]) for r in recs])
    return texts, y, groups, clean


def normalize(text):
    return " ".join(text.lower().split())


def diagnostics(y, groups, norm, clean):
    counts = np.bincount(y, minlength=K)
    share = counts / counts.sum()
    print(f"rows={len(y)}  unique normalized texts={len(set(norm))}  groups={len(set(groups))}")
    print(f"{'class':<16}{'count':>8}{'share':>8}{'deploy':>8}")
    for c, name in enumerate(CLASSES):
        print(f"{name:<16}{counts[c]:>8}{share[c]:>8.3f}{DEPLOY_PRIOR[c]:>8.3f}")
    if clean is not None:
        print("label noise (share of rows labeled c whose clean label differs):")
        for c, name in enumerate(CLASSES):
            m = y == c
            print(f"  {name:<16}{np.mean(clean[m] != c):.3f}")
    print()


# ---------- weights, fitting, prediction ----------

def dep_weights(y_true):
    """Per-row weights so that weighted class shares equal DEPLOY_PRIOR."""
    share = np.bincount(y_true, minlength=K) / len(y_true)
    ratio = DEPLOY_PRIOR / np.maximum(share, 1e-12)
    return ratio[y_true]


def stratified_subsample(idx, frac, rng, y):
    keep = []
    for c in range(K):
        pool = idx[y[idx] == c]
        n = max(1, int(round(frac * len(pool))))
        keep.append(rng.choice(pool, size=n, replace=False))
    return np.concatenate(keep)


def fit(arm, idx, texts, y, C, rng):
    """Fit one arm on training rows idx. Returns a dict with vectorizer, model, effective prior q."""
    if arm == "none_half":
        idx = stratified_subsample(idx, 0.5, rng, y)
    vec = TfidfVectorizer(**TFIDF_KWARGS)
    X0 = vec.fit_transform(texts[idx])  # vocabulary from original rows only, never duplicates
    y0 = y[idx]
    rows = np.arange(len(y0))
    if arm == "oversample":
        counts = np.bincount(y0, minlength=K)
        target = int(round(OVERSAMPLE_TARGET * counts.max()))
        extra = [rng.choice(np.where(y0 == c)[0], size=target - counts[c], replace=True)
                 for c in range(K) if 0 < counts[c] < target]
        rows = np.concatenate([rows] + extra)
    X, yy = X0[rows], y0[rows]
    sw = np.ones(len(yy))
    if arm == "weighted":
        cnt = np.maximum(np.bincount(yy, minlength=K), 1)
        sw = (len(yy) / (K * cnt))[yy]  # balanced weights; the effective prior becomes uniform
    model = LogisticRegression(C=C, max_iter=2000)
    model.fit(X, yy, sample_weight=sw)
    q = np.bincount(yy, weights=sw, minlength=K)
    q = q / q.sum()  # class shares the model effectively saw
    return {"vec": vec, "model": model, "q": q, "n_rows": int(len(yy))}


def predict(fitted, texts_eval):
    P = fitted["model"].predict_proba(fitted["vec"].transform(texts_eval))
    assert P.shape[1] == K, "a class is missing from a training fold"
    return P


def prior_correct(P, q):
    """Label-shift correction: rescale probabilities from the trained prior q to DEPLOY_PRIOR."""
    Q = P * (DEPLOY_PRIOR / np.maximum(q, 1e-12))
    return Q / Q.sum(axis=1, keepdims=True)


# ---------- metrics ----------

def dep_logloss(P, y_true, w):
    p = np.clip(P[np.arange(len(y_true)), y_true], 1e-12, 1.0)
    return float(-np.sum(w * np.log(p)) / np.sum(w))


def ece(P, y_true, w, bins=10):
    """Top-label expected calibration error, weighted to deployment shares."""
    conf = P.max(axis=1)
    correct = (P.argmax(axis=1) == y_true).astype(float)
    edges = np.linspace(0.0, 1.0, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            total += w[m].sum() * abs(np.average(correct[m], weights=w[m])
                                      - np.average(conf[m], weights=w[m]))
    return float(total / w.sum())


def expected_cost(decisions, y_true, w):
    """Weighted cost per 1000 messages, using the true labels."""
    return float(1000.0 * np.sum(w * COST[y_true, decisions]) / np.sum(w))


def score(P, y_true, w):
    onehot = np.eye(K)[y_true]
    pred = P.argmax(axis=1)
    pred_cost = (P @ COST).argmin(axis=1)  # expected cost of predicting each class, then the min
    p, r, f, _ = precision_recall_fscore_support(y_true, pred, labels=list(range(K)),
                                                 sample_weight=w, zero_division=0)
    pr_auc = [average_precision_score(onehot[:, c], P[:, c], sample_weight=w) for c in range(K)]
    out = {
        "macro_f1": float(np.mean(f)),
        "macro_pr_auc": float(np.mean(pr_auc)),
        "dep_logloss": dep_logloss(P, y_true, w),
        "brier": float(np.sum(w[:, None] * (P - onehot) ** 2) / np.sum(w)),
        "ece": ece(P, y_true, w),
        "cost_argmax": expected_cost(pred, y_true, w),
        "cost_min_rule": expected_cost(pred_cost, y_true, w),
    }
    for c, name in enumerate(CLASSES):
        out[f"P_{name}"] = float(p[c])
        out[f"R_{name}"] = float(r[c])
        out[f"F1_{name}"] = float(f[c])
        out[f"PRAUC_{name}"] = float(pr_auc[c])
    return out


# ---------- protocol ----------

def run(texts, y, groups, norm, seeds):
    rows = []
    for seed in range(seeds):
        outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
        for fold, (tr, te) in enumerate(outer.split(texts, y, groups)):
            # Exact-duplicate leakage guard: drop test rows whose text also appears in training.
            train_norm = set(norm[tr])
            keep = np.array([n not in train_norm for n in norm[te]], dtype=bool)
            n_dropped = int((~keep).sum())
            te = te[keep]

            # Inner group-aware split, used only for choosing C.
            inner = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
            p_tr, p_va = next(inner.split(texts[tr], y[tr], groups[tr]))
            itr, iva = tr[p_tr], tr[p_va]
            itr_norm = set(norm[itr])
            iva = iva[np.array([n not in itr_norm for n in norm[iva]], dtype=bool)]

            w_va = dep_weights(y[iva])
            w_te = dep_weights(y[te])
            rng = np.random.default_rng(1000 * seed + fold)

            for arm in ARMS:
                t0 = time.perf_counter()
                best = None
                for C in C_GRID:
                    fitted = fit(arm, itr, texts, y, C, rng)
                    loss = dep_logloss(predict(fitted, texts[iva]), y[iva], w_va)
                    if best is None or loss < best[0]:
                        best = (loss, C, fitted)
                fit_seconds = time.perf_counter() - t0
                _, C_best, fitted = best

                P = predict(fitted, texts[te])
                for variant, Pv in (("raw", P), ("pc", prior_correct(P, fitted["q"]))):
                    row = {"seed": seed, "fold": fold, "arm": arm, "variant": variant,
                           "C": C_best, "n_train_rows": fitted["n_rows"],
                           "fit_seconds_3C": round(fit_seconds, 3), "test_rows": int(len(te)),
                           "dropped_test_dupes": n_dropped}
                    row.update(score(Pv, y[te], w_te))
                    rows.append(row)
    return rows


def summarize(rows):
    out = []
    for arm in ARMS:
        for variant in ("raw", "pc"):
            sub = [r for r in rows if r["arm"] == arm and r["variant"] == variant]
            if not sub:
                continue
            rec = {"arm": arm, "variant": variant, "runs": len(sub)}
            for m in METRIC_COLS:
                vals = np.array([r[m] for r in sub], dtype=float)
                rec[f"{m}_mean"] = float(vals.mean())
                rec[f"{m}_sd"] = float(vals.std(ddof=1))
            rec["n_train_rows_mean"] = float(np.mean([r["n_train_rows"] for r in sub]))
            rec["fit_seconds_mean"] = float(np.mean([r["fit_seconds_3C"] for r in sub]))
            out.append(rec)
    return out


def paired_vs_baseline(rows, metrics):
    """Paired differences against none/raw, per (seed, fold). See the caveat in the docstring."""
    base = {(r["seed"], r["fold"]): r for r in rows if r["arm"] == "none" and r["variant"] == "raw"}
    out = []
    for arm in ARMS:
        for variant in ("raw", "pc"):
            if arm == "none" and variant == "raw":
                continue
            sub = {(r["seed"], r["fold"]): r for r in rows
                   if r["arm"] == arm and r["variant"] == variant}
            keys = sorted(set(base) & set(sub))
            for m in metrics:
                d = np.array([sub[k][m] - base[k][m] for k in keys], dtype=float)
                n = len(d)
                mean = float(d.mean())
                se = float(d.std(ddof=1) / np.sqrt(n))
                tcrit = float(stats.t.ppf(0.975, n - 1))
                out.append({"arm": arm, "variant": variant, "metric": m, "n_pairs": n,
                            "mean_diff": mean, "ci95_low": mean - tcrit * se,
                            "ci95_high": mean + tcrit * se})
    return out


def write_csv(path, rows):
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        for r in rows:
            writer.writerow({k: (round(v, 5) if isinstance(v, float) else v) for k, v in r.items()})


def print_summary(summary):
    r_safe, p_safe = f"R_{CLASSES[4]}", f"P_{CLASSES[4]}"
    print(f"{'arm':<11}{'var':<5}{'macroF1':>16}{'R_safety':>16}{'P_safety':>16}"
          f"{'ECE':>16}{'cost/1k(min)':>18}{'train rows':>12}")
    for s in summary:
        def cell(m, fmt="{:.3f}"):
            return f"{fmt.format(s[m + '_mean'])}±{fmt.format(s[m + '_sd'])}"
        print(f"{s['arm']:<11}{s['variant']:<5}{cell('macro_f1'):>16}{cell(r_safe):>16}"
              f"{cell(p_safe):>16}{cell('ece'):>16}{cell('cost_min_rule', '{:.1f}'):>18}"
              f"{s['n_train_rows_mean']:>12.0f}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=DEFAULT_DATA)
    ap.add_argument("--seeds", type=int, default=3)
    args = ap.parse_args()

    texts, y, groups, clean = load(args.data)
    norm = np.array([normalize(t) for t in texts], dtype=object)
    diagnostics(y, groups, norm, clean)

    os.makedirs(RESULTS_DIR, exist_ok=True)
    rows = run(texts, y, groups, norm, args.seeds)
    summary = summarize(rows)
    write_csv(os.path.join(RESULTS_DIR, "runs.csv"), rows)
    write_csv(os.path.join(RESULTS_DIR, "summary.csv"), summary)
    write_csv(os.path.join(RESULTS_DIR, "paired_vs_none_raw.csv"),
              paired_vs_baseline(rows, METRIC_COLS))
    print_summary(summary)
    print(f"\nwrote runs.csv, summary.csv, paired_vs_none_raw.csv to {os.path.normpath(RESULTS_DIR)}")


if __name__ == "__main__":
    main()
