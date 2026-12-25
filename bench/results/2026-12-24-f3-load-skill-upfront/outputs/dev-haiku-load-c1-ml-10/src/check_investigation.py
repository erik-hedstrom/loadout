"""Checks for the v2.2 -> v2.3 churn-model regression (synthetic sample data).

Usage:
    python check_investigation.py data/prod_predictions_sample.csv data/model_v2_3_metadata.json

Needs pandas and numpy. Prints tables and does not modify any file.
NOTE: this was written alongside the sample data and has NOT been executed
(no interpreter was available in the authoring session). Run it and compare
the output with the expected values listed in report.md, section 9.
"""
import json
import math
import sys

import numpy as np
import pandas as pd


def wilson(k, n, z=1.96):
    """95% Wilson score interval for k successes out of n."""
    if n == 0:
        return (np.nan, np.nan)
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return round(centre - half, 2), round(centre + half, 2)


def metrics(g):
    tp = int(((g.pred == 1) & (g.label == 1)).sum())
    fp = int(((g.pred == 1) & (g.label == 0)).sum())
    fn = int(((g.pred == 0) & (g.label == 1)).sum())
    n = len(g)
    return pd.Series({
        "n": n,
        "accuracy": round((g.pred == g.label).mean(), 3) if n else np.nan,
        "precision": round(tp / (tp + fp), 3) if tp + fp else np.nan,
        "recall": round(tp / (tp + fn), 3) if tp + fn else np.nan,
        "pred_pos_rate": round(g.pred.mean(), 3) if n else np.nan,
        "observed_rate": round(g.label.mean(), 3) if n else np.nan,
        "mean_score": round(g.churn_score.mean(), 3) if n else np.nan,
    })


def table(groups):
    return pd.DataFrame({name: metrics(g) for name, g in groups}).T


def main(csv_path, meta_path):
    df = pd.read_csv(csv_path, parse_dates=["scored_at"])
    meta = json.load(open(meta_path))
    thr = meta["threshold"]
    aov_meta = meta["features"]["avg_order_value"]

    df["pred"] = (df.churn_score >= thr).astype(int)
    df["aov_null"] = df.avg_order_value_raw.isna()
    matured = df.churn_label_30d.notna()

    # 0. Pipeline and coverage sanity
    print("== Pipeline sanity ==")
    print(f"rows={len(df)} matured={int(matured.sum())} immature(excluded)={int((~matured).sum())}")
    print("rows where recomputed prediction != logged prediction:", int((df.pred != df.predicted_churn).sum()))
    print("duplicate request_ids:", int(df.request_id.duplicated().sum()))
    print("scored_at range:", df.scored_at.min().date(), "to", df.scored_at.max().date())
    print("first v2.3 scored_at:", df.loc[df.model_version == "v2.3", "scored_at"].min().date())

    # 1. Performance by model version (matured labels only)
    m = df[matured].copy()
    m["label"] = m.churn_label_30d.astype(int)
    print("\n== Performance by model version (matured rows, threshold", thr, ") ==")
    print(table(m.groupby("model_version")).to_string())
    print("\n== Precision with 95% Wilson CI ==")
    for ver, g in m.groupby("model_version"):
        tp = int(((g.pred == 1) & (g.label == 1)).sum())
        flagged = int((g.pred == 1).sum())
        print(f"{ver}: {tp}/{flagged} = {tp / flagged:.2f}, CI {wilson(tp, flagged)}")

    # 2. Segments: channel x AOV null, split by version
    is_app = m.channel == "app"
    m["segment"] = np.select(
        [is_app & m.aov_null, m.aov_null, is_app],
        ["app, AOV null", "other, AOV null", "app, AOV present"],
        default="other, AOV present",
    )
    m["cell"] = m.model_version + " | " + m.segment
    print("\n== Performance by version x segment (matured rows) ==")
    print(table(m.groupby("cell")).to_string())

    # 3. avg_order_value: raw vs logged (serving contract)
    print("\n== avg_order_value: raw vs logged ==")
    nulls = df[df.aov_null]
    print("null raw rows by version:", df.groupby("model_version")["aov_null"].sum().to_dict())
    print(f"null-raw rows logged as 0.0: {(nulls.avg_order_value_logged == 0).mean():.3f} (n={len(nulls)})")
    print(f"null-raw rows logged as training median {aov_meta['imputation_value']}: "
          f"{(nulls.avg_order_value_logged == aov_meta['imputation_value']).mean():.3f}")
    print(f"logged zero rate, all rows: {(df.avg_order_value_logged == 0).mean():.3f} "
          f"| training zero rate: {aov_meta['train_zero_rate']}")

    # 4. Input mix by version
    print("\n== Input mix by model version (all rows) ==")
    mix = df.assign(is_app=df.channel == "app").groupby("model_version").agg(
        rows=("request_id", "size"),
        app_share=("is_app", "mean"),
        aov_null_rate=("aov_null", "mean"),
    )
    print(mix.round(3).to_string())
    app_rows = df[df.channel == "app"]
    print("app-channel AOV null rate by version:",
          app_rows.groupby("model_version")["aov_null"].mean().round(3).to_dict())

    # 5. Category coverage (serving inputs, all rows)
    print("\n== Category coverage ==")
    for col in ["channel", "plan_type"]:
        vocab = set(meta["features"][col]["vocabulary"])
        unseen = df.loc[~df[col].isin(vocab), col].value_counts(dropna=False).to_dict()
        print(f"{col}: unseen={unseen if unseen else 'none'}")

    # 6. Unlabeled recent traffic (proxy only)
    im = df[~matured]
    print("\n== Unlabeled (immature) rows: proxy only ==")
    print(f"n={len(im)} pred_pos_rate={im.pred.mean():.3f} mean_score={im.churn_score.mean():.3f}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: python check_investigation.py <predictions.csv> <model_metadata.json>")
    main(sys.argv[1], sys.argv[2])
