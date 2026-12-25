"""Audit class sizes, duplicates, label conflicts and suspicious labels before choosing a remedy.

Usage:
  python data_audit.py --data data/synthetic_labeled_texts.csv --out results
Writes results/audit_summary.json and results/review_queue.csv (rows whose given label the
out-of-fold model finds implausible, most suspicious first, for manual relabelling).

Note: "suspicious" means the given label disagrees with a cross-validated model. It is a
review queue, not proof of label error; a human should check the rows.
"""
import argparse
import json
import os

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--text-col", default="text")
    ap.add_argument("--label-col", default="label")
    ap.add_argument("--out", default="results")
    ap.add_argument("--threshold", type=float, default=0.10,
                    help="flag a row when the out-of-fold probability of its given label is below this")
    ap.add_argument("--queue-size", type=int, default=200)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    raw = pd.read_csv(args.data)
    df = raw.dropna(subset=[args.text_col, args.label_col]).copy()
    df["_key"] = (df[args.text_col].astype(str).str.lower()
                  .str.replace(r"\s+", " ", regex=True).str.strip())

    summary = {"rows_raw": len(raw), "rows_with_missing_text_or_label": len(raw) - len(df)}
    summary["raw_class_counts"] = df[args.label_col].value_counts().to_dict()
    summary["raw_class_shares"] = df[args.label_col].value_counts(normalize=True).round(4).to_dict()

    dup_rate = df.groupby(args.label_col)["_key"].apply(lambda s: float(s.duplicated(keep=False).mean()))
    summary["share_of_rows_that_are_duplicated_by_class"] = dup_rate.round(4).to_dict()

    labels_per_key = df.groupby("_key")[args.label_col].nunique()
    conflict_keys = labels_per_key[labels_per_key > 1].index
    summary["texts_with_conflicting_labels"] = int(len(conflict_keys))
    clean = df[~df["_key"].isin(conflict_keys)].drop_duplicates("_key").reset_index(drop=True)
    summary["unique_texts_without_conflicts"] = int(len(clean))
    summary["unique_class_counts"] = clean[args.label_col].value_counts().to_dict()

    # Suspicious labels: out-of-fold probability of the given label, on de-duplicated text so that
    # copies of one text cannot inflate agreement.
    X = clean[args.text_col].astype(str).to_numpy()
    y = clean[args.label_col].astype(str).to_numpy()
    classes = np.unique(y)
    model = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True),
                          LogisticRegression(C=3.0, max_iter=2000))
    oof = cross_val_predict(model, X, y, cv=StratifiedKFold(5, shuffle=True, random_state=0),
                            method="predict_proba")
    yi = np.searchsorted(classes, y)
    p_given = oof[np.arange(len(y)), yi]
    clean["p_given_label"] = p_given
    clean["predicted_label"] = classes[oof.argmax(1)]
    flagged = clean[p_given < args.threshold]
    summary["flag_threshold"] = args.threshold
    summary["flagged_share_by_class"] = (
        clean.assign(flag=p_given < args.threshold).groupby(args.label_col)["flag"].mean().round(4).to_dict()
    )
    summary["cv_accuracy_overall"] = float((oof.argmax(1) == yi).mean().round(4))

    queue = (flagged.sort_values("p_given_label")
             .head(args.queue_size)
             [[args.label_col, "predicted_label", "p_given_label", args.text_col]])
    queue.to_csv(os.path.join(args.out, "review_queue.csv"), index=False)

    with open(os.path.join(args.out, "audit_summary.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2, default=str)
    print(json.dumps(summary, indent=2, default=str))
    print(f"\nReview queue: {min(len(flagged), args.queue_size)} rows -> {args.out}/review_queue.csv")


if __name__ == "__main__":
    main()
