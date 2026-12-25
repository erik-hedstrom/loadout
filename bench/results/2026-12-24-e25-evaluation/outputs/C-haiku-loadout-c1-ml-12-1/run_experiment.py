"""Compare class-imbalance remedies for a text classifier under fixed, leakage-free splits.

Arms (all trained on training folds only):
  baseline               plain multinomial logistic regression on TF-IDF
  class_weight_balanced  same model, class_weight="balanced" (weighted loss)
  oversample_full        duplicate minority rows until every class matches the largest
  oversample_sqrt        partial oversampling to sqrt(n_c * n_max) per class
  baseline_50pct_data    baseline on a stratified 50% of the training folds (learning-curve proxy
                         for "collect more data": shows how much data is still worth)

Each arm is also reported with probabilities recalibrated on the validation fold ("calibrated").

Splits: rows are de-duplicated on normalised text, conflicting labels are dropped, then
StratifiedGroupKFold (5 folds, fixed seed) assigns every row to exactly one fold. For outer
run k: fold k = test, fold k+1 = validation (C selection + calibration), the rest = train.
Every row is tested exactly once, so pooled out-of-fold (OOF) metrics cover all rows.

Usage (from this folder):
  python run_experiment.py --data data/synthetic_labeled_texts.csv --out results
Optional:
  --text-col text --label-col label
  --group-col COL                 rows sharing COL (customer, thread, ...) stay in one fold
  --deploy-prior '{"billing":0.8,"technical":0.16,"cancel_request":0.04}'
                                  reweight evaluation to deployment class shares
  --miss-cost '{"cancel_request":5}'
                                  cost of misclassifying a true example of that class (default 1)
  --bootstrap 300                 paired bootstrap resamples for differences vs baseline
"""
import argparse
import json
import os
import time

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.frozen import FrozenEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    balanced_accuracy_score,
    log_loss,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import make_pipeline

N_FOLDS = 5
SPLIT_SEED = 0
C_GRID = [0.3, 1.0, 3.0, 10.0]  # identical tuning budget for every arm
ARMS = ["baseline", "class_weight_balanced", "oversample_full", "oversample_sqrt", "baseline_50pct_data"]
BASE_KEY = ("baseline", "raw")


# ----------------------------------------------------------------------------- data
def load_clean(path, text_col, label_col, group_col):
    df = pd.read_csv(path)
    n_raw = len(df)
    df = df.dropna(subset=[text_col, label_col]).copy()
    df["_key"] = (
        df[text_col].astype(str).str.lower().str.replace(r"\s+", " ", regex=True).str.strip()
    )
    labels_per_key = df.groupby("_key")[label_col].nunique()
    conflict_keys = labels_per_key[labels_per_key > 1].index
    n_conflict_rows = int(df["_key"].isin(conflict_keys).sum())
    df = df[~df["_key"].isin(conflict_keys)]
    n_before_dedup = len(df)
    df = df.drop_duplicates("_key").reset_index(drop=True)
    info = {
        "rows_raw": n_raw,
        "rows_with_conflicting_labels_dropped": n_conflict_rows,
        "duplicate_rows_removed": n_before_dedup - len(df),
        "rows_used": len(df),
    }
    texts = df[text_col].astype(str).to_numpy()
    y = df[label_col].astype(str).to_numpy()
    groups = df[group_col].astype(str).to_numpy() if group_col else df["_key"].to_numpy()
    return texts, y, groups, info


def make_folds(y, groups):
    sgkf = StratifiedGroupKFold(n_splits=N_FOLDS, shuffle=True, random_state=SPLIT_SEED)
    fold = np.empty(len(y), dtype=int)
    for k, (_, te) in enumerate(sgkf.split(np.zeros(len(y)), y, groups)):
        fold[te] = k
    return fold


# ----------------------------------------------------------------------------- training arms
def arm_training_set(texts, y, arm, seed):
    """Return (texts, labels) for the training data of one arm. Never touches validation or test."""
    rng = np.random.default_rng(seed)
    classes, counts = np.unique(y, return_counts=True)
    max_n = counts.max()
    if arm in ("baseline", "class_weight_balanced"):
        return texts, y
    if arm == "baseline_50pct_data":
        keep = [rng.choice(np.flatnonzero(y == c), size=max(1, (y == c).sum() // 2), replace=False)
                for c in classes]
        idx = np.concatenate(keep)
        return texts[idx], y[idx]
    if arm in ("oversample_full", "oversample_sqrt"):
        keep = []
        for c, n_c in zip(classes, counts):
            idx_c = np.flatnonzero(y == c)
            target = max_n if arm == "oversample_full" else int(round(np.sqrt(n_c * max_n)))
            extra = (rng.choice(idx_c, size=target - n_c, replace=True)
                     if target > n_c else np.empty(0, dtype=int))
            keep.append(np.concatenate([idx_c, extra]))  # duplicates: no new information
        idx = rng.permutation(np.concatenate(keep))
        return texts[idx], y[idx]
    raise ValueError(f"unknown arm {arm}")


def build_model(C, class_weight):
    return make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True),
        LogisticRegression(C=C, max_iter=2000, class_weight=class_weight),
    )


def deploy_weights(y_sub, deploy):
    """Per-row weights so the subset's class shares match deployment shares (None = as observed)."""
    if deploy is None:
        return None
    shares = pd.Series(y_sub).value_counts(normalize=True)
    return np.array([deploy.get(c, 0.0) / shares[c] for c in y_sub])


def fit_best(Xtr, ytr, Xva, yva, arm, classes, w_va):
    """Pick C by validation macro-F1 (same grid for every arm). Returns (C, model, seconds)."""
    cw = "balanced" if arm == "class_weight_balanced" else None
    t0 = time.perf_counter()
    best_f, best_C, best_model = -1.0, None, None
    for C in C_GRID:
        m = build_model(C, cw).fit(Xtr, ytr)
        f = precision_recall_fscore_support(
            yva, m.predict(Xva), labels=classes, zero_division=0, sample_weight=w_va
        )[2].mean()
        if f > best_f:
            best_f, best_C, best_model = f, C, m
    return best_C, best_model, time.perf_counter() - t0


# ----------------------------------------------------------------------------- metrics
def ece_top_label(probs, yi, w=None, n_bins=10):
    w = np.ones(len(yi)) if w is None else np.asarray(w, dtype=float)
    conf = probs.max(1)
    correct = (probs.argmax(1) == yi).astype(float)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            wm = w[m]
            ece += wm.sum() / w.sum() * abs(
                np.average(correct[m], weights=wm) - np.average(conf[m], weights=wm)
            )
    return float(ece)


def score(y_true, pred, probs, classes, miss_arr, w):
    k = len(classes)
    yi = np.searchsorted(classes, y_true)
    p, r, f, _ = precision_recall_fscore_support(
        y_true, pred, labels=classes, zero_division=0, sample_weight=w
    )
    out = {}
    for j, c in enumerate(classes):
        out[f"precision_{c}"] = p[j]
        out[f"recall_{c}"] = r[j]
        out[f"f1_{c}"] = f[j]
    onehot = np.eye(k)[yi]
    ap = [average_precision_score(onehot[:, j], probs[:, j], sample_weight=w) for j in range(k)]
    out.update(
        macro_f1=float(f.mean()),                       # primary: every class counts equally
        balanced_acc=float(balanced_accuracy_score(y_true, pred, sample_weight=w)),
        macro_pr_auc=float(np.mean(ap)),                # threshold-free, minority-sensitive
        mean_error_cost=float(np.average(np.where(pred != y_true, miss_arr[yi], 0.0), weights=w)),
        log_loss=float(log_loss(yi, probs, labels=list(range(k)), sample_weight=w)),
        brier=float(np.average(((probs - onehot) ** 2).sum(1), weights=w)),
        ece=ece_top_label(probs, yi, w),
    )
    return out


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--text-col", default="text")
    ap.add_argument("--label-col", default="label")
    ap.add_argument("--group-col", default=None)
    ap.add_argument("--deploy-prior", default=None)
    ap.add_argument("--miss-cost", default="{}")
    ap.add_argument("--out", default="results")
    ap.add_argument("--bootstrap", type=int, default=300)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    deploy = json.loads(args.deploy_prior) if args.deploy_prior else None
    miss = json.loads(args.miss_cost)

    texts, y, groups, info = load_clean(args.data, args.text_col, args.label_col, args.group_col)
    classes = np.unique(y)
    miss_arr = np.array([float(miss.get(c, 1.0)) for c in classes])
    counts = {c: int((y == c).sum()) for c in classes}
    minority = min(classes, key=lambda c: counts[c])
    mi = int(np.flatnonzero(classes == minority)[0])
    fold = make_folds(y, groups)
    info["class_counts_used"] = counts
    info["minority_class"] = str(minority)

    pd.DataFrame({"text": texts, "label": y, "fold": fold}).to_csv(
        os.path.join(args.out, "split_manifest.csv"), index=False)

    per_fold, chosen_C = [], {}
    oof = {}
    n = len(y)
    for k in range(N_FOLDS):
        te = fold == k
        va = fold == (k + 1) % N_FOLDS
        tr = ~(te | va)
        w_va = deploy_weights(y[va], deploy)
        w_te = deploy_weights(y[te], deploy)
        for a_i, arm in enumerate(ARMS):
            Xtr, ytr = arm_training_set(texts[tr], y[tr], arm, seed=1000 + 10 * k + a_i)
            C, model, fit_s = fit_best(Xtr, ytr, texts[va], y[va], arm, classes, w_va)
            chosen_C[f"{arm}|fold{k}"] = C
            # Calibrator is fit on the validation fold only; test is untouched.
            cal = CalibratedClassifierCV(FrozenEstimator(model), method="sigmoid").fit(texts[va], y[va])
            min_train = int(pd.Series(ytr).value_counts().min())
            for variant, est in (("raw", model), ("calibrated", cal)):
                probs = est.predict_proba(texts[te])
                pred = est.classes_[probs.argmax(1)]
                rec = score(y[te], pred, probs, classes, miss_arr, w_te)
                rec.update(arm=arm, variant=variant, fold=k, C=C, n_train=len(ytr),
                           min_class_train=min_train, fit_seconds=round(fit_s, 2))
                per_fold.append(rec)
                key = (arm, variant)
                if key not in oof:
                    oof[key] = {"pred": np.empty(n, dtype=y.dtype), "probs": np.zeros((n, len(classes)))}
                oof[key]["pred"][te] = pred
                oof[key]["probs"][te] = probs
        print(f"fold {k} done")

    # Pooled out-of-fold metrics: every row predicted exactly once.
    w_all = deploy_weights(y, deploy)
    pooled, per_class = [], []
    for (arm, variant), d in oof.items():
        rec = score(y, d["pred"], d["probs"], classes, miss_arr, w_all)
        rec.update(arm=arm, variant=variant)
        pooled.append(rec)
        p, r, f, s = precision_recall_fscore_support(
            y, d["pred"], labels=classes, zero_division=0, sample_weight=w_all)
        for j, c in enumerate(classes):
            per_class.append({"arm": arm, "variant": variant, "class": c,
                              "precision": p[j], "recall": r[j], "f1": f[j], "support": s[j]})

    # Paired bootstrap of differences vs baseline (same resampled rows for every arm).
    rng = np.random.default_rng(0)
    boot_idx = [rng.integers(0, n, n) for _ in range(args.bootstrap)]
    base = oof[BASE_KEY]
    boot = []
    for key, d in oof.items():
        if key == BASE_KEY:
            continue
        d_f1, d_rec = [], []
        for idx in boot_idx:
            yb = y[idx]
            wb = None if w_all is None else w_all[idx]
            pa = precision_recall_fscore_support(yb, d["pred"][idx], labels=classes, zero_division=0, sample_weight=wb)
            pb = precision_recall_fscore_support(yb, base["pred"][idx], labels=classes, zero_division=0, sample_weight=wb)
            d_f1.append(pa[2].mean() - pb[2].mean())
            d_rec.append(pa[1][mi] - pb[1][mi])
        boot.append({
            "arm": key[0], "variant": key[1],
            "delta_macro_f1": np.mean(d_f1),
            "delta_macro_f1_lo95": np.percentile(d_f1, 2.5),
            "delta_macro_f1_hi95": np.percentile(d_f1, 97.5),
            f"delta_recall_{minority}": np.mean(d_rec),
            f"delta_recall_{minority}_lo95": np.percentile(d_rec, 2.5),
            f"delta_recall_{minority}_hi95": np.percentile(d_rec, 97.5),
        })

    pf = pd.DataFrame(per_fold)
    pooled_df = pd.DataFrame(pooled)
    fold_sd = pf.groupby(["arm", "variant"])[["macro_f1", f"recall_{minority}"]].agg(["mean", "std"])
    fold_sd.columns = [f"fold_{a}_{b}" for a, b in fold_sd.columns]
    summary = pooled_df.merge(fold_sd.reset_index(), on=["arm", "variant"])

    pf.to_csv(os.path.join(args.out, "per_fold_metrics.csv"), index=False)
    summary.to_csv(os.path.join(args.out, "pooled_summary.csv"), index=False)
    pd.DataFrame(per_class).to_csv(os.path.join(args.out, "pooled_per_class.csv"), index=False)
    pd.DataFrame(boot).to_csv(os.path.join(args.out, "bootstrap_vs_baseline.csv"), index=False)
    with open(os.path.join(args.out, "run_info.json"), "w", encoding="utf-8") as fh:
        json.dump({"data": info, "chosen_C": chosen_C, "C_grid": C_GRID, "arms": ARMS,
                   "deploy_prior": deploy, "miss_cost": miss, "bootstrap": args.bootstrap},
                  fh, indent=2, default=str)

    show = ["arm", "variant", "macro_f1", f"recall_{minority}", f"precision_{minority}",
            "balanced_acc", "macro_pr_auc", "mean_error_cost", "log_loss", "brier", "ece"]
    print("\nPooled out-of-fold results (raw and calibrated):")
    print(summary[show].round(3).to_string(index=False))
    print("\nDifference vs baseline (raw), paired bootstrap:")
    print(pd.DataFrame(boot).round(3).to_string(index=False))
    print(f"\nWrote results to {args.out}/")


if __name__ == "__main__":
    main()
