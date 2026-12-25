#!/usr/bin/env python3
"""Compare offline training data with production serving logs.

Example:
  python -I drift_check.py --train train.csv --prod prod_logs.csv --out report ^
      --score-col score --time-col event_time --label-col label ^
      --train-score-col score --ingest-col ingested_at --segment-col region ^
      --id-col request_id --threshold 0.5 --maturity-days 14 --offline-eval valid.csv

Writes to --out: report.md, feature_drift.csv, categorical_unseen.csv,
prediction_weekly.csv, performance_weekly.csv, performance_segments.csv,
performance_offline.csv.

Needs pandas and numpy only. This script was written in a session that could not
execute Python, so it has NOT been run. Before trusting its output, run it on a
small file where you already know the answer (for example, a prod file that is a
copy of the train file, which should show PSI ~0 and no flags).

Rules of thumb used for flags (not statistical tests):
  PSI > 0.1 moderate shift, > 0.25 major shift
  KS  > 0.1 noticeable distribution difference
  missing-rate difference > 2 points
  unseen category rate > 1 %
"""
import argparse
import os

import numpy as np
import pandas as pd


def psi(expected, actual, bins=10):
    """Population Stability Index with bins taken from the expected (train) distribution."""
    e = expected[~np.isnan(expected)]
    a = actual[~np.isnan(actual)]
    if len(e) < 20 or len(a) < 20:
        return np.nan
    interior = np.unique(np.quantile(e, np.linspace(0, 1, bins + 1))[1:-1])
    if len(interior) == 0:  # constant feature in training
        return np.nan
    e_counts = np.bincount(np.digitize(e, interior), minlength=len(interior) + 1)
    a_counts = np.bincount(np.digitize(a, interior), minlength=len(interior) + 1)
    e_p = np.clip(e_counts / e_counts.sum(), 1e-6, None)
    a_p = np.clip(a_counts / a_counts.sum(), 1e-6, None)
    return float(np.sum((a_p - e_p) * np.log(a_p / e_p)))


def ks_stat(a, b):
    """Two-sample Kolmogorov-Smirnov statistic (max ECDF gap)."""
    a = np.sort(a[~np.isnan(a)])
    b = np.sort(b[~np.isnan(b)])
    if len(a) == 0 or len(b) == 0:
        return np.nan
    grid = np.concatenate([a, b])
    cdf_a = np.searchsorted(a, grid, side="right") / len(a)
    cdf_b = np.searchsorted(b, grid, side="right") / len(b)
    return float(np.max(np.abs(cdf_a - cdf_b)))


def auc(y, s):
    """ROC AUC via the Mann-Whitney rank formula."""
    y = np.asarray(y, dtype=int)
    s = np.asarray(s, dtype=float)
    pos, neg = s[y == 1], s[y == 0]
    if len(pos) == 0 or len(neg) == 0:
        return np.nan
    ranks = pd.Series(np.concatenate([pos, neg])).rank(method="average").to_numpy()
    return float((ranks[: len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))


def logloss(y, p):
    y = np.asarray(y, dtype=float)
    p = np.clip(np.asarray(p, dtype=float), 1e-7, 1 - 1e-7)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def frac(n, d):
    return float(n) / d if d else np.nan


def gt(x, t):
    return bool(np.isfinite(x) and x > t)


def perf_row(df, label, score, threshold):
    d = df[[label, score]].dropna()
    if d.empty:
        return {"n": 0}
    y = d[label].to_numpy(dtype=float).astype(int)
    p = d[score].to_numpy(dtype=float)
    pred = p >= threshold
    tp = int(np.sum(pred & (y == 1)))
    return {
        "n": len(d),
        "observed_rate": float(y.mean()),
        "mean_score": float(p.mean()),
        "calibration_gap": float(p.mean() - y.mean()),  # >0 means over-predicting
        "auc": auc(y, p),
        "logloss": logloss(y, p),
        "alert_rate": float(pred.mean()),
        "precision_at_thr": frac(tp, int(pred.sum())),
        "recall_at_thr": frac(tp, int(np.sum(y == 1))),
    }


def week_label(ts):
    return ts.dt.tz_convert(None).dt.to_period("W").astype(str)


def main():
    ap = argparse.ArgumentParser(description="Offline vs production drift and performance checks.")
    ap.add_argument("--train", required=True, help="Training table (CSV) with the features used by the model")
    ap.add_argument("--prod", required=True, help="Production serving log (CSV), one row per prediction")
    ap.add_argument("--out", required=True, help="Output directory")
    ap.add_argument("--score-col", required=True, help="Production prediction column")
    ap.add_argument("--time-col", required=True, help="Event time column (used for weeks and maturity)")
    ap.add_argument("--label-col", default=None, help="Outcome column (0/1), when labels exist in prod")
    ap.add_argument("--train-score-col", default=None, help="Offline prediction column, if present in train")
    ap.add_argument("--offline-eval", default=None, help="Held-out validation file with label and offline score columns")
    ap.add_argument("--ingest-col", default=None, help="Time the row reached the logging/feature system")
    ap.add_argument("--segment-col", default=None)
    ap.add_argument("--id-col", default=None)
    ap.add_argument("--features", default=None, help="Comma-separated feature list (default: shared columns)")
    ap.add_argument("--threshold", type=float, default=0.5)
    ap.add_argument("--maturity-days", type=float, default=14.0,
                    help="Only rows older than this (relative to the newest prod row) count as labelled for performance")
    args = ap.parse_args()

    os.makedirs(args.out, exist_ok=True)
    t = args.time_col
    s = args.score_col
    lab = args.label_col
    tr = pd.read_csv(args.train, low_memory=False)
    pr = pd.read_csv(args.prod, low_memory=False)

    pr[t] = pd.to_datetime(pr[t], utc=True, errors="coerce")
    if t in tr.columns:
        tr[t] = pd.to_datetime(tr[t], utc=True, errors="coerce")
    pr[s] = pd.to_numeric(pr[s], errors="coerce")
    if args.train_score_col and args.train_score_col in tr.columns:
        tr[args.train_score_col] = pd.to_numeric(tr[args.train_score_col], errors="coerce")
    if lab:
        pr[lab] = pd.to_numeric(pr[lab], errors="coerce")
    if lab and lab in tr.columns:
        tr[lab] = pd.to_numeric(tr[lab], errors="coerce")

    pr["_week"] = week_label(pr[t])
    if args.ingest_col and args.ingest_col in pr.columns:
        pr["_lag_h"] = (pd.to_datetime(pr[args.ingest_col], utc=True, errors="coerce") - pr[t]).dt.total_seconds() / 3600

    md = []

    def say(text=""):
        md.append(text)

    # ---------- 1. Overview and schema ----------
    say("# Drift and performance report")
    say()
    say(f"- Train rows: {len(tr):,}; prod rows: {len(pr):,}")
    say(f"- Prod event time (UTC): {pr[t].min()} to {pr[t].max()}; unparseable timestamps: {int(pr[t].isna().sum())}")
    say(f"- Prod score: min {pr[s].min()}, max {pr[s].max()}, distinct {pr[s].nunique()}, missing {pr[s].isna().mean():.2%}")
    if "_lag_h" in pr.columns:
        q = pr["_lag_h"].quantile([0.5, 0.95, 0.99])
        say(f"- Ingest lag hours p50/p95/p99: {q.iloc[0]:.2f} / {q.iloc[1]:.2f} / {q.iloc[2]:.2f} (negative = ingest before event: timezone or clock bug)")
    if args.id_col and args.id_col in pr.columns:
        say(f"- Duplicate ids: train {int(tr[args.id_col].duplicated().sum())}, prod {int(pr[args.id_col].duplicated().sum())}")

    excluded = {s, lab, t, args.ingest_col, args.segment_col, args.id_col, args.train_score_col, "_lag_h", "_week"}
    excluded.discard(None)
    if args.features:
        candidate = [c.strip() for c in args.features.split(",") if c.strip()]
    else:
        candidate = [c for c in tr.columns if c in pr.columns and c not in excluded]
    feats = [c for c in candidate if c in tr.columns and c in pr.columns]
    missing_feats = [c for c in candidate if c not in feats]
    say(f"- Features compared: {len(feats)}")
    say(f"- Columns only in train: {[c for c in tr.columns if c not in pr.columns] or 'none'}")
    say(f"- Columns only in prod: {[c for c in pr.columns if c not in tr.columns and not c.startswith('_')] or 'none'}")
    if missing_feats:
        say(f"- Requested features missing on one side (skipped): {missing_feats}")
    say()

    # ---------- 2. Feature drift ----------
    feat_rows, cat_rows = [], []
    for f in feats:
        a, b = tr[f], pr[f]
        rec = {
            "feature": f,
            "train_dtype": str(a.dtype),
            "prod_dtype": str(b.dtype),
            "train_missing": round(float(a.isna().mean()), 4),
            "prod_missing": round(float(b.isna().mean()), 4),
        }
        rec["missing_diff"] = rec["prod_missing"] - rec["train_missing"]
        flags = []

        if pd.api.types.is_numeric_dtype(a):
            a_num = pd.to_numeric(a, errors="coerce")
            b_num = pd.to_numeric(b, errors="coerce")
            bad = b.notna() & b_num.isna()  # prod strings that cannot be parsed as numbers
            rec["kind"] = "numeric"
            rec["prod_unparseable"] = int(bad.sum())
            if bad.sum():
                flags.append("unparseable prod values")
                cat_rows.append({"feature": f, "unseen_value": "UNPARSEABLE: " + ", ".join(map(str, b[bad].unique()[:5])),
                                 "prod_count": int(bad.sum())})
            rec.update({
                "train_mean": a_num.mean(), "prod_mean": b_num.mean(),
                "train_median": a_num.median(), "prod_median": b_num.median(),
                "train_p01": a_num.quantile(0.01), "prod_p01": b_num.quantile(0.01),
                "train_p99": a_num.quantile(0.99), "prod_p99": b_num.quantile(0.99),
                "train_min": a_num.min(), "train_max": a_num.max(),
                "prod_min": b_num.min(), "prod_max": b_num.max(),
            })
            lo, hi = a_num.quantile(0.001), a_num.quantile(0.999)
            outside = ((b_num < lo) | (b_num > hi)).sum()
            rec["prod_outside_train_99.8pct"] = round(frac(outside, b_num.notna().sum()), 4)
            rec["prod_zero_rate"] = round(frac((b_num == 0).sum(), b_num.notna().sum()), 4)
            rec["train_zero_rate"] = round(frac((a_num == 0).sum(), a_num.notna().sum()), 4)
            rec["psi"] = round(psi(a_num.to_numpy(dtype=float), b_num.to_numpy(dtype=float)), 4)
            rec["ks"] = round(ks_stat(a_num.to_numpy(dtype=float), b_num.to_numpy(dtype=float)), 4)
            if gt(rec["psi"], 0.25):
                flags.append("PSI>0.25")
            elif gt(rec["psi"], 0.1):
                flags.append("PSI>0.1")
            if gt(rec["ks"], 0.1):
                flags.append("KS>0.1")
            if abs(rec["missing_diff"]) > 0.02:
                flags.append("missing-rate shift")
            if gt(rec["prod_outside_train_99.8pct"], 0.01):
                flags.append("prod outside train range")
            if gt(abs(rec["prod_zero_rate"] - rec["train_zero_rate"]), 0.05):
                flags.append("zero-rate shift (default value?)")
        else:
            ta = a.astype("string").fillna("<NA>")
            tb = b.astype("string").fillna("<NA>")
            seen = list(pd.unique(ta))
            unseen = ~tb.isin(seen)
            pa = ta.value_counts(normalize=True)
            pb = tb.value_counts(normalize=True)
            cats = pa.index.union(pb.index)
            tvd = 0.5 * float((pa.reindex(cats, fill_value=0) - pb.reindex(cats, fill_value=0)).abs().sum())
            rec["kind"] = "categorical"
            rec["unseen_rate"] = round(float(unseen.mean()), 4)
            rec["tvd"] = round(tvd, 4)
            rec["train_levels"] = len(seen)
            rec["prod_levels"] = int(tb.nunique())
            for val, cnt in tb[unseen].value_counts().head(10).items():
                cat_rows.append({"feature": f, "unseen_value": val, "prod_count": int(cnt)})
            if gt(rec["unseen_rate"], 0.01):
                flags.append("unseen categories")
            if gt(tvd, 0.1):
                flags.append("category mix shift")
        if abs(rec["missing_diff"]) > 0.02 and "missing-rate shift" not in flags:
            flags.append("missing-rate shift")
        rec["flags"] = ";".join(flags)
        feat_rows.append(rec)

    feat_df = pd.DataFrame(feat_rows)
    feat_df.to_csv(os.path.join(args.out, "feature_drift.csv"), index=False)
    pd.DataFrame(cat_rows).to_csv(os.path.join(args.out, "categorical_unseen.csv"), index=False)

    say("## Feature drift (flagged features)")
    say()
    flagged = feat_df[feat_df["flags"] != ""] if len(feat_df) else feat_df
    if len(flagged):
        cols = ["feature", "kind", "train_missing", "prod_missing", "psi", "ks", "unseen_rate", "tvd", "flags"]
        cols = [c for c in cols if c in flagged.columns]
        say("```")
        say(flagged[cols].to_string(index=False))
        say("```")
    else:
        say("No feature crossed a flag threshold. This does not rule out drift in joint or label relationships.")
    say()
    if cat_rows:
        say("Top unseen categorical or unparseable values are in `categorical_unseen.csv`.")
        say()

    # ---------- 3. Predictions ----------
    say("## Prediction distribution")
    say()
    thr = args.threshold
    pr["_alert"] = (pr[s] >= thr).astype(float)
    pw = pr.groupby("_week").agg(n=(s, "size"), mean_score=(s, "mean"), median_score=(s, "median"),
                                 alert_rate=("_alert", "mean"), missing_score=(s, lambda x: x.isna().mean()))
    if "_lag_h" in pr.columns:
        pw = pw.join(pr.groupby("_week")["_lag_h"].quantile(0.95).rename("ingest_lag_p95_h"))
    pw.to_csv(os.path.join(args.out, "prediction_weekly.csv"))
    say(f"Weekly table in `prediction_weekly.csv`. Alert rate uses threshold {thr}.")
    if args.train_score_col and args.train_score_col in tr.columns:
        ts = tr[args.train_score_col]
        say()
        say(f"- Offline score mean {ts.mean():.4f}, median {ts.median():.4f}, alert rate {(ts >= thr).mean():.2%}")
        say(f"- Prod score mean {pr[s].mean():.4f}, median {pr[s].median():.4f}, alert rate {pr['_alert'].mean():.2%}")
        say(f"- PSI(offline score vs prod score): {psi(ts.to_numpy(dtype=float), pr[s].to_numpy(dtype=float)):.4f}")
    if pr[s].dropna().between(0, 1).mean() < 0.999:
        say("- WARNING: prod scores fall outside [0, 1]; the score may be a raw logit or a different model version.")
    if pr[s].nunique() <= 2:
        say("- WARNING: prod score has almost no distinct values; check for a fallback/default score.")
    say()

    # ---------- 4. Performance with labels ----------
    if lab and lab in pr.columns:
        say("## Performance (labelled production rows)")
        say()
        tmax = pr[t].max()
        cutoff = tmax - pd.Timedelta(days=args.maturity_days)
        pr["_labeled"] = pr[lab].notna().astype(float)
        cov = pr.groupby("_week").agg(n=(s, "size"), label_coverage=("_labeled", "mean"))
        cov.to_csv(os.path.join(args.out, "label_coverage_weekly.csv"))
        say(f"Label coverage is in `label_coverage_weekly.csv`. Maturity cutoff: {cutoff} (rows at or before it count).")
        say("Check label coverage before reading the metrics: if recent weeks show low coverage, the metric is measuring only the labels that have arrived.")
        say()

        m = pr[(pr[t] <= cutoff) & pr[lab].notna() & pr[s].notna()]
        if len(m):
            pf = pd.DataFrame([{"week": wk, **perf_row(g, lab, s, thr)} for wk, g in m.groupby("_week")])
            pf.to_csv(os.path.join(args.out, "performance_weekly.csv"), index=False)
            say("Weekly performance (mature rows only) is in `performance_weekly.csv`. Compare calibration_gap and auc with the offline baseline.")
        else:
            say("No mature labelled rows. Labels are either not yet mature or absent. Performance cannot be assessed yet.")
        say()

        if args.offline_eval:
            ov = pd.read_csv(args.offline_eval, low_memory=False)
            off_score = args.train_score_col or s
            ov[off_score] = pd.to_numeric(ov[off_score], errors="coerce")
            ov[lab] = pd.to_numeric(ov[lab], errors="coerce")
            op = pd.DataFrame([{"source": "offline_eval", **perf_row(ov, lab, off_score, thr)}])
            op.to_csv(os.path.join(args.out, "performance_offline.csv"), index=False)
            say("Offline baseline is in `performance_offline.csv`.")
            say()

        if args.segment_col and args.segment_col in pr.columns and len(m):
            seg = pd.DataFrame([{"segment": sg, **perf_row(g, lab, s, thr),
                                 "labelled_share_all_rows": float(pr.loc[pr[args.segment_col] == sg, "_labeled"].mean())}
                                for sg, g in m.groupby(args.segment_col)])
            seg["low_n_warning"] = seg["n"] < 200
            seg.to_csv(os.path.join(args.out, "performance_segments.csv"), index=False)
            say("Segment performance (mature rows) is in `performance_segments.csv`. Segments with n < 200 are unreliable.")
            say()

    say("## Limits of this report")
    say()
    say("- Feature and prediction drift describe inputs and outputs. They cannot show that the outcome relationship changed.")
    say("- Performance uses only mature labelled rows. If labels are delayed or only collected for some decisions, these metrics are biased (selection bias).")
    say("- PSI and KS thresholds are rules of thumb. Use them to rank, not to decide.")
    say("- Train-serve skew needs a replay test: recompute features offline for a sample of logged requests and compare them value by value.")

    with open(os.path.join(args.out, "report.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(md) + "\n")
    print("Wrote", os.path.abspath(args.out))


if __name__ == "__main__":
    main()
