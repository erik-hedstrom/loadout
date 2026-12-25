"""Protocol helpers for comparing imbalance strategies. NOT EXECUTED (Bash was disabled
when this was written). Before relying on it, run:  python experiment_harness.py sample_data/labels_sample.csv
and check that the group split puts no group_id in two splits.

Design choices (see imbalance_experiment_plan.md):
- One group-stratified split, fixed seed, created before any resampling.
- Weights/oversampling applied to the training split only.
- Equal optimizer-step budget across arms (not equal epochs).
- Metrics: per-class P/R/F1, macro-F1, confusion matrix, Wilson CI on minority recall, ECE.
"""
import sys
import math
import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_recall_fscore_support, confusion_matrix, f1_score


def group_split(df, seed=0, test_size=0.2, val_size=0.2):
    """Return (train, val, test) DataFrames with no group_id shared across splits."""
    # Outer split: test
    n_splits_test = max(2, round(1 / test_size))
    sgkf = StratifiedGroupKFold(n_splits=n_splits_test, shuffle=True, random_state=seed)
    trainval_idx, test_idx = next(sgkf.split(df, df["label"], df["group_id"]))
    trainval, test = df.iloc[trainval_idx], df.iloc[test_idx]
    # Inner split: validation
    n_splits_val = max(2, round(1 / val_size))
    sgkf2 = StratifiedGroupKFold(n_splits=n_splits_val, shuffle=True, random_state=seed + 1)
    tr_idx, va_idx = next(sgkf2.split(trainval, trainval["label"], trainval["group_id"]))
    train, val = trainval.iloc[tr_idx], trainval.iloc[va_idx]
    assert not set(train.group_id) & set(val.group_id)
    assert not set(trainval.group_id) & set(test.group_id)
    return train, val, test


def class_weights(labels, alpha=0.5):
    """w_c proportional to n_c^-alpha, normalized so the mean weight over examples is 1."""
    counts = pd.Series(labels).value_counts()
    w = counts ** (-alpha)
    w = w / np.sum(w * counts) * len(labels)  # mean weight over examples = 1
    return w.to_dict()


def oversample_indices(labels, alpha=0.5, n_draws=None, seed=0):
    """Resample training row indices with P(class c) proportional to n_c^alpha.
    Returns indices into the training set; duplicates are expected."""
    rng = np.random.default_rng(seed)
    labels = np.asarray(labels)
    counts = pd.Series(labels).value_counts()
    per_row = np.array([counts[l] ** (alpha - 1) for l in labels])  # P(row) so that class mass ~ n_c^alpha
    p = per_row / per_row.sum()
    n_draws = n_draws or len(labels)
    return rng.choice(len(labels), size=n_draws, replace=True, p=p)


def wilson_ci(k, n, z=1.96):
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return centre - half, centre + half


def report(y_true, y_pred, labels):
    p, r, f, s = precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0)
    per_class = pd.DataFrame({"precision": p, "recall": r, "f1": f, "support": s}, index=labels)
    cm = pd.DataFrame(confusion_matrix(y_true, y_pred, labels=labels), index=labels, columns=labels)
    out = {"macro_f1": f1_score(y_true, y_pred, labels=labels, average="macro", zero_division=0),
           "per_class": per_class, "confusion": cm}
    return out


def ece(probs, y_true_idx, bins=15):
    conf = probs.max(axis=1)
    pred = probs.argmax(axis=1)
    correct = (pred == y_true_idx).astype(float)
    edges = np.linspace(0, 1, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            total += m.mean() * abs(correct[m].mean() - conf[m].mean())
    return total


def run_baseline(train, test, labels, weight_alpha=None, oversample_alpha=None, seed=0):
    """Sklearn stand-in for the transformer, so the protocol can be checked cheaply.
    Replace the fit/predict block with your fine-tuning loop; keep the split and metric code."""
    X_tr, y_tr = train["text"].values, train["label"].values
    if oversample_alpha is not None:
        idx = oversample_indices(y_tr, alpha=oversample_alpha, seed=seed)
        X_tr, y_tr = X_tr[idx], y_tr[idx]
    sw = None
    if weight_alpha is not None:
        w = class_weights(train["label"].values, alpha=weight_alpha)
        sw = np.array([w[l] for l in train["label"].values])
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
    Xtr = vec.fit_transform(X_tr)
    clf = LogisticRegression(max_iter=1000, random_state=seed)
    if oversample_alpha is None and sw is not None:
        clf.fit(Xtr, y_tr, sample_weight=sw)
    else:
        clf.fit(Xtr, y_tr)
    probs = clf.predict_proba(vec.transform(test["text"].values))
    pred = clf.classes_[probs.argmax(axis=1)]
    return pred, probs, clf.classes_


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "sample_data/labels_sample.csv"
    df = pd.read_csv(path)
    labels = sorted(df["label"].unique())
    train, val, test = group_split(df, seed=0)
    print("train/val/test sizes:", len(train), len(val), len(test))
    print("test class counts:\n", test["label"].value_counts())
    arms = {"B0": {}, "W-0.5": {"weight_alpha": 0.5}, "S-0.5": {"oversample_alpha": 0.5}}
    for name, kw in arms.items():
        for seed in range(3):
            pred, probs, classes = run_baseline(train, test, labels, seed=seed, **kw)
            rep = report(test["label"].values, pred, labels)
            print(f"{name} seed{seed} macro_f1={rep['macro_f1']:.3f}")
    print("\nLast arm per-class report:\n", rep["per_class"].round(3))
    print("\nConfusion:\n", rep["confusion"])
