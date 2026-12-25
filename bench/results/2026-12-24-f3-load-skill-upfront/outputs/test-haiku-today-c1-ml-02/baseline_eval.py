"""
Baseline sentiment audit + models for a small labeled review set.

Usage:
    python baseline_eval.py reviews.csv

Expects a CSV with columns: text, label (other columns are ignored).
Writes into the same folder as the CSV:
    near_duplicates.csv, flagged_language.csv, split_assignments.csv, cv_results.csv

Order of operations (chosen to avoid leakage):
 1. Audit labels, balance, length, language triage, duplicates  (no model fitting)
 2. Build duplicate groups, then split so no group spans dev and test
 3. Cross-validate on dev; TF-IDF is refit inside every fold via a Pipeline
 4. Fit on all dev and score the held-out test set ONCE
"""
import os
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
from sklearn.model_selection import StratifiedGroupKFold, cross_validate
from sklearn.pipeline import make_pipeline

SEED = 42
N_FOLDS = 5
NEAR_DUP_THRESHOLD = 0.5    # cosine on normalized text; check the printed pairs and adjust
FLAG_ENGLISH_BELOW = 0.05   # crude triage only; use langdetect/fastText for real checks

ENGLISH_STOPWORDS = {
    "the", "and", "is", "it", "this", "a", "an", "of", "to", "was", "i", "for", "with",
    "but", "very", "my", "not", "on", "in", "that", "they", "are", "be", "as", "so",
    "would", "have", "has", "had", "at", "from", "all", "its", "me", "you", "we",
}


def normalize(text):
    text = str(text).lower()
    text = re.sub(r"[^a-z0-9\s]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def english_share(text):
    tokens = re.findall(r"[a-z']+", str(text).lower())
    if not tokens:
        return 0.0
    return sum(t in ENGLISH_STOPWORDS for t in tokens) / len(tokens)


def load(path):
    df = pd.read_csv(path)
    missing = {"text", "label"} - set(df.columns)
    if missing:
        sys.exit(f"Missing columns: {sorted(missing)}")
    df = df.dropna(subset=["text", "label"]).copy()
    df["text"] = df["text"].astype(str).str.strip()
    df["label"] = df["label"].astype(str).str.strip().str.lower()
    df = df[df["text"] != ""].reset_index(drop=True)
    return df


def find_groups(texts):
    """Connected components of near-duplicates. Exact duplicates land in one group."""
    norm = texts.map(normalize)
    X = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True).fit_transform(norm)
    sim = cosine_similarity(X)
    np.fill_diagonal(sim, 0.0)
    adj = csr_matrix(sim >= NEAR_DUP_THRESHOLD)
    _, groups = connected_components(adj, directed=False)
    return groups, sim, norm


def main(path):
    out_dir = os.path.dirname(os.path.abspath(path))
    df = load(path)
    print(f"Rows: {len(df)}   Labels: {sorted(df['label'].unique())}")

    # 1a. Class balance
    counts = df["label"].value_counts()
    print("\n== Class balance ==")
    print(pd.DataFrame({"n": counts, "share": (counts / len(df)).round(3)}).to_string())
    print(f"Constant-majority accuracy: {counts.iloc[0] / len(df):.3f}")

    # 1b. Length
    words = df["text"].str.split().str.len()
    print(f"\n== Length (words): min {words.min()}, median {words.median()}, max {words.max()} ==")

    # 1c. Language triage
    df["english_share"] = df["text"].map(english_share)
    flagged = df[df["english_share"] < FLAG_ENGLISH_BELOW]
    print(f"\n== Possible non-English rows: {len(flagged)} (review by hand) ==")
    print(flagged[["text", "label"]].to_string())
    flagged[["text", "label", "english_share"]].to_csv(
        os.path.join(out_dir, "flagged_language.csv"), index=False)

    # 1d. Duplicates and near-duplicates
    groups, sim, norm = find_groups(df["text"])
    df["norm"] = norm
    df["group"] = groups
    exact = df[df.duplicated("norm", keep=False)]
    print(f"\n== Exact duplicates after normalization: {len(exact)} rows ==")
    print(exact[["text", "label"]].sort_values("text").to_string())

    pairs = np.argwhere(np.triu(sim >= NEAR_DUP_THRESHOLD, k=1))
    pair_rows = []
    for i, j in pairs:
        pair_rows.append({
            "text_a": df.text[i], "label_a": df.label[i],
            "text_b": df.text[j], "label_b": df.label[j],
            "similarity": round(float(sim[i, j]), 3),
            "label_conflict": df.label[i] != df.label[j],
        })
    pair_df = pd.DataFrame(pair_rows)
    print(f"\n== Near-duplicate pairs (cosine >= {NEAR_DUP_THRESHOLD}): {len(pair_df)} ==")
    if len(pair_df):
        print(pair_df.to_string())
        print(f"Pairs with conflicting labels (label-noise candidates): {int(pair_df.label_conflict.sum())}")
    pair_df.to_csv(os.path.join(out_dir, "near_duplicates.csv"), index=False)

    group_sizes = pd.Series(groups).value_counts()
    print(f"\nDuplicate groups: {len(group_sizes)} groups from {len(df)} rows; "
          f"largest group = {group_sizes.iloc[0]} rows")

    # 2. Split: a stratified, group-aware 20% test fold; groups never cross dev/test
    outer = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    dev_idx, test_idx = next(outer.split(df, df["label"], df["group"]))
    df["split"] = "dev"
    df.loc[test_idx, "split"] = "test"
    df[["text", "label", "group", "split"]].to_csv(
        os.path.join(out_dir, "split_assignments.csv"), index=False)
    dev = df[df["split"] == "dev"].reset_index(drop=True)
    test = df[df["split"] == "test"].reset_index(drop=True)
    print(f"\n== Split: dev {len(dev)} rows, test {len(test)} rows (test used once, at the end) ==")
    print("Dev label counts:", dev["label"].value_counts().to_dict())
    print("Test label counts:", test["label"].value_counts().to_dict())

    # 3. Cross-validation on dev. TF-IDF is fit inside each training fold only.
    cv = list(StratifiedGroupKFold(n_splits=N_FOLDS, shuffle=True, random_state=SEED)
              .split(dev, dev["label"], dev["group"]))
    X_dev, y_dev = dev["text"], dev["label"]

    models = {
        "majority": DummyClassifier(strategy="most_frequent"),
        "tfidf_logreg": make_pipeline(
            TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True),
            LogisticRegression(C=1.0, max_iter=1000, class_weight="balanced"),
        ),
    }
    scoring = ["accuracy", "balanced_accuracy", "f1_macro"]

    rows = []
    for name, model in models.items():
        res = cross_validate(model, X_dev, y_dev, cv=cv, scoring=scoring)
        row = {"model": name}
        for s in scoring:
            vals = res[f"test_{s}"]
            row[s] = f"{vals.mean():.3f} +/- {vals.std():.3f}"
        rows.append(row)
    cv_table = pd.DataFrame(rows)
    print(f"\n== {N_FOLDS}-fold stratified group CV on dev ==")
    print(cv_table.to_string(index=False))
    cv_table.to_csv(os.path.join(out_dir, "cv_results.csv"), index=False)

    # 4. Final fit on all dev, one look at test
    labels = sorted(y_dev.unique())
    print("\n== Held-out test (fit on all dev, scored once) ==")
    for name, model in models.items():
        model.fit(X_dev, y_dev)
        pred = model.predict(test["text"])
        rep = classification_report(test["label"], pred, labels=labels, zero_division=0)
        cm = pd.DataFrame(confusion_matrix(test["label"], pred, labels=labels),
                          index=[f"true_{l}" for l in labels],
                          columns=[f"pred_{l}" for l in labels])
        print(f"\n-- {name} --\n{rep}\n{cm.to_string()}")


if __name__ == "__main__":
    default = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_reviews.csv")
    main(sys.argv[1] if len(sys.argv) > 1 else default)
