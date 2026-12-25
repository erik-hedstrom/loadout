"""Sentiment baseline: data audit, leakage checks, majority baseline, TF-IDF + logistic regression.

Usage:
    python baseline.py reviews.csv

Expected columns: review_text, sentiment. Optional: review_id, product_id.
Not yet executed in this environment (no Python access); verify on first run.
"""
import re
import sys

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold, cross_validate
from sklearn.pipeline import make_pipeline

RANDOM_STATE = 42
NEAR_DUP_THRESHOLD = 0.8  # char n-gram cosine; a starting point, inspect the pairs by hand
N_SPLITS = 5
SCORING = {"accuracy": "accuracy", "balanced_acc": "balanced_accuracy", "macro_f1": "f1_macro"}


def normalise(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", "", text.lower()).split())


def audit(df: pd.DataFrame) -> pd.DataFrame:
    print("== Label distribution (after normalising case/whitespace) ==")
    counts = df["sentiment"].value_counts()
    print(pd.DataFrame({"n": counts, "share": (counts / len(df)).round(3)}))
    print(f"Majority-class accuracy ceiling for a constant guess: {counts.iloc[0] / len(df):.3f}\n")

    words = df["review_text"].str.split().str.len()
    print("== Review length (words) ==")
    print(words.describe().round(1), "\n")

    # Near-duplicate graph on normalised text. Components become CV groups, so near
    # copies never straddle a train/test boundary.
    norm = df["review_text"].map(normalise)
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))
    sim = cosine_similarity(vec.fit_transform(norm))
    upper = np.argwhere(np.triu(sim >= NEAR_DUP_THRESHOLD, k=1))
    print(f"== Near-duplicate pairs (cosine >= {NEAR_DUP_THRESHOLD}) ==")
    for i, j in upper:
        same = "same label" if df["sentiment"].iat[i] == df["sentiment"].iat[j] else "LABEL CONFLICT"
        print(f"  rows {i} & {j}  sim={sim[i, j]:.2f}  {same}")
    exact = int(norm.duplicated(keep=False).sum())
    print(f"Rows involved in exact (normalised) duplicates: {exact}\n")

    adj = csr_matrix(sim >= NEAR_DUP_THRESHOLD)
    _, groups = connected_components(adj, directed=False)
    df = df.assign(group=groups)
    print(f"Near-duplicate groups: {groups.max() + 1} (from {len(df)} rows)\n")
    return df


def mean_std(res: dict, key: str) -> str:
    vals = res[f"test_{key}"]
    return f"{vals.mean():.3f} +/- {vals.std():.3f}"


def main(path: str) -> None:
    df = pd.read_csv(path)
    missing = {"review_text", "sentiment"} - set(df.columns)
    if missing:
        raise SystemExit(f"Missing columns: {missing}")

    n_before = len(df)
    df = df.dropna(subset=["review_text", "sentiment"]).copy()
    df["sentiment"] = df["sentiment"].astype(str).str.strip().str.lower()
    df["review_text"] = df["review_text"].astype(str)
    print(f"Rows: {n_before} read, {len(df)} kept after dropping blank text/label\n")

    df = audit(df)

    X = df["review_text"].to_numpy()
    y = df["sentiment"].to_numpy()
    groups = df["group"].to_numpy()

    # One outer split: hold out a test set that is touched once, at the end.
    outer = StratifiedGroupKFold(n_splits=N_SPLITS, shuffle=True, random_state=RANDOM_STATE)
    dev_idx, test_idx = next(outer.split(X, y, groups))
    X_dev, y_dev, g_dev = X[dev_idx], y[dev_idx], groups[dev_idx]
    X_test, y_test = X[test_idx], y[test_idx]
    print(f"Dev (CV) rows: {len(dev_idx)}   Held-out test rows: {len(test_idx)}\n")

    cv = StratifiedGroupKFold(n_splits=N_SPLITS, shuffle=True, random_state=RANDOM_STATE)

    # Vectoriser lives inside the pipeline, so IDF and vocabulary are refit per fold.
    tfidf_lr = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True),
        LogisticRegression(class_weight="balanced", max_iter=2000),
    )
    # Inner tuning of C, also group-aware and confined to the dev set.
    tuned = GridSearchCV(
        tfidf_lr,
        param_grid={"logisticregression__C": [0.1, 1.0, 10.0]},
        scoring="f1_macro",
        cv=StratifiedGroupKFold(n_splits=N_SPLITS, shuffle=True, random_state=RANDOM_STATE + 1),
    )

    models = {
        "majority (most_frequent)": DummyClassifier(strategy="most_frequent"),
        "stratified random": DummyClassifier(strategy="stratified", random_state=RANDOM_STATE),
        "tfidf + logreg (C tuned)": tuned,
    }

    print("== Outer CV on dev set (mean +/- sd over folds) ==")
    for name, model in models.items():
        res = cross_validate(model, X_dev, y_dev, groups=g_dev, cv=cv, scoring=SCORING)
        print(f"{name:28s} acc {mean_std(res, 'accuracy')}  "
              f"bal_acc {mean_std(res, 'balanced_acc')}  macro_f1 {mean_std(res, 'macro_f1')}")

    print("\n== Held-out test (run once) ==")
    for name, model in models.items():
        model.fit(X_dev, y_dev)
        pred = model.predict(X_test)
        print(f"\n--- {name} ---")
        print(classification_report(y_test, pred, zero_division=0))

    labels = sorted(set(y))
    print("Confusion matrix, tfidf + logreg (rows=true, cols=pred), labels:", labels)
    print(confusion_matrix(y_test, models["tfidf + logreg (C tuned)"].predict(X_test), labels=labels))
    print("\nChosen C:", models["tfidf + logreg (C tuned)"].best_params_)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "reviews_sample.csv")
