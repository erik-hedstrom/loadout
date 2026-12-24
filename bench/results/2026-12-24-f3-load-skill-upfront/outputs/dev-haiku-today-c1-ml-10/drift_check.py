#!/usr/bin/env python3
"""Post-deployment diagnostics for a binary classifier.

Compares a reference set (training or validation data, optionally with offline
scores and labels) against serving logs (one row per prediction). Reports:
  1. per-feature dtype, missingness, non-numeric values, PSI, median ratio,
     unseen categories
  2. timestamp coverage and hour-of-day shift (timezone / logging changes)
  3. score distribution, saturation, flag rate at the threshold
  4. matured-label performance by period, by week, and by segment

Requires pandas and numpy only. Keep this script in a different folder from the
data files and pass paths as arguments, e.g.:

  python -I drift_check.py --reference reference.csv --serve serving_log.csv \
      --features age income tenure channel --cat-features channel \
      --time-col ts --score-col score --label-col label --ref-label-col label \
      --threshold 0.5 --deploy-date 2026-10-15 --segment-cols channel \
      --out drift_report.md

Assumptions: timestamps without a timezone are treated as UTC. Labels are 0/1,
blank when not yet matured. Metrics on matured rows only.
"""
import argparse
import math
import sys

import numpy as np
import pandas as pd

EPS = 1e-6
NA_TOKEN = "__NA__"


def as_cat(x):
    return x.astype("string").fillna(NA_TOKEN)


def psi_numeric(ref, srv, bins=10):
    """Population Stability Index using reference quantile bins.
    Rule of thumb: <0.1 stable, 0.1-0.25 moderate, >0.25 major shift."""
    r = pd.to_numeric(ref, errors="coerce").dropna().to_numpy(dtype=float)
    s = pd.to_numeric(srv, errors="coerce").dropna().to_numpy(dtype=float)
    if len(r) < 20 or len(s) < 20 or np.unique(r).size < 3:
        return math.nan
    inner = np.unique(np.quantile(r, np.linspace(0, 1, bins + 1)[1:-1]))
    lo = min(r.min(), s.min()) - 1.0
    hi = max(r.max(), s.max()) + 1.0
    edges = np.concatenate(([lo], inner, [hi]))
    e = np.histogram(r, bins=edges)[0] / len(r)
    a = np.histogram(s, bins=edges)[0] / len(s)
    e = np.clip(e, EPS, None)
    a = np.clip(a, EPS, None)
    return float(np.sum((a - e) * np.log(a / e)))


def psi_categorical(ref, srv):
    r = as_cat(ref).value_counts(normalize=True)
    s = as_cat(srv).value_counts(normalize=True)
    cats = r.index.union(s.index)
    e = r.reindex(cats, fill_value=0.0).clip(lower=EPS)
    a = s.reindex(cats, fill_value=0.0).clip(lower=EPS)
    return float(((a - e) * np.log(a / e)).sum())


def unseen_share(ref, srv):
    known = list(set(as_cat(ref).unique()))
    return float((~as_cat(srv).isin(known)).mean())


def rank_auc(y, s):
    """AUC via Mann-Whitney rank statistic. y must be 0/1 with no NaN."""
    y = np.asarray(y).astype(int)
    n1 = int(y.sum())
    n0 = len(y) - n1
    if n1 == 0 or n0 == 0:
        return math.nan
    ranks = pd.Series(np.asarray(s, dtype=float)).rank(method="average").to_numpy()
    return float((ranks[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def perf(g, thr):
    """Metrics on a frame with columns _y (0/1 or NaN) and _s (score)."""
    y = g["_y"].to_numpy(dtype=float)
    sc = g["_s"].to_numpy(dtype=float)
    keep = ~np.isnan(y) & ~np.isnan(sc)
    y, sc = y[keep], sc[keep]
    if len(y) == 0:
        return {"labeled": 0, "base_rate": math.nan, "mean_pred": math.nan,
                "auc": math.nan, "precision": math.nan, "recall": math.nan,
                "flag_rate": math.nan}
    pred = sc >= thr
    tp = int(np.sum(pred & (y == 1)))
    fp = int(np.sum(pred & (y == 0)))
    fn = int(np.sum(~pred & (y == 1)))
    return {
        "labeled": int(len(y)),
        "base_rate": float(y.mean()),
        "mean_pred": float(sc.mean()),
        "auc": rank_auc(y, sc),
        "precision": tp / (tp + fp) if tp + fp else math.nan,
        "recall": tp / (tp + fn) if tp + fn else math.nan,
        "flag_rate": float(pred.mean()),
    }


def md_table(df, float_fmt="{:.4g}"):
    if df is None or len(df) == 0:
        return "_(no rows)_"
    cols = list(df.columns)
    lines = ["| " + " | ".join(str(c) for c in cols) + " |",
             "|" + "---|" * len(cols)]
    for _, row in df.iterrows():
        cells = []
        for v in row.tolist():
            if isinstance(v, float):
                cells.append("nan" if math.isnan(v) else float_fmt.format(v))
            else:
                cells.append(str(v))
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def score_stats(x, thr):
    return {
        "n": int(len(x)),
        "null_share": float(x.isna().mean()),
        "outside_0_1_share": float(((x < 0) | (x > 1)).mean()),
        "mean": float(x.mean()),
        "p05": float(x.quantile(0.05)),
        "p50": float(x.median()),
        "p95": float(x.quantile(0.95)),
        "share_above_0.99": float((x > 0.99).mean()),
        "share_below_0.01": float((x < 0.01).mean()),
        "flag_rate_at_threshold": float((x >= thr).mean()),
    }


def main():
    ap = argparse.ArgumentParser(description="Post-deployment drift and performance report.")
    ap.add_argument("--reference", required=True, help="training or validation CSV")
    ap.add_argument("--serve", required=True, help="serving log CSV, one row per prediction")
    ap.add_argument("--features", nargs="+", required=True)
    ap.add_argument("--cat-features", nargs="*", default=[])
    ap.add_argument("--time-col", required=True)
    ap.add_argument("--score-col", required=True, help="prediction column, same name in both files")
    ap.add_argument("--label-col", help="outcome column in serve file; blank = not matured")
    ap.add_argument("--ref-label-col", help="outcome column in reference file, for offline comparison")
    ap.add_argument("--threshold", type=float, default=0.5)
    ap.add_argument("--deploy-date", help="YYYY-MM-DD; rows before/after labelled pre/post")
    ap.add_argument("--segment-cols", nargs="*", default=[])
    ap.add_argument("--min-n", type=int, default=100, help="minimum labelled rows per segment")
    ap.add_argument("--out", default="drift_report.md")
    a = ap.parse_args()

    ref = pd.read_csv(a.reference)
    srv = pd.read_csv(a.serve)
    for df in (ref, srv):
        df[a.time_col] = pd.to_datetime(df[a.time_col], utc=True, errors="coerce")

    needed = a.features + [a.time_col, a.score_col]
    missing_ref = [c for c in needed if c not in ref.columns]
    missing_srv = [c for c in needed if c not in srv.columns]
    if missing_ref or missing_srv:
        sys.exit(f"Missing columns. reference: {missing_ref}  serve: {missing_srv}")
    for c in a.cat_features:
        if c not in a.features:
            sys.exit(f"--cat-features entry '{c}' is not in --features")

    deploy = pd.Timestamp(a.deploy_date, tz="UTC") if a.deploy_date else None
    rs = pd.to_numeric(ref[a.score_col], errors="coerce")
    ss = pd.to_numeric(srv[a.score_col], errors="coerce")

    out = [
        "# Drift and performance report",
        f"- Reference: `{a.reference}` (n={len(ref)}), serving: `{a.serve}` (n={len(srv)})",
        f"- Threshold: {a.threshold}; deploy date: {a.deploy_date or 'not set'}",
        "- PSI guide: <0.1 stable, 0.1-0.25 moderate, >0.25 major. PSI shows input change, "
        "not cause. Median ratio near 1 is normal; near 100 or 0.01 suggests a unit change.",
        "",
    ]

    # 1. Features
    out.append("## 1. Features")
    feat_rows = []
    for c in a.features:
        row = {"feature": c,
               "ref_dtype": str(ref[c].dtype), "srv_dtype": str(srv[c].dtype),
               "ref_null": ref[c].isna().mean(), "srv_null": srv[c].isna().mean()}
        if c in a.cat_features:
            row["psi"] = psi_categorical(ref[c], srv[c])
            row["unseen_share"] = unseen_share(ref[c], srv[c])
        else:
            rn = pd.to_numeric(ref[c], errors="coerce")
            sn = pd.to_numeric(srv[c], errors="coerce")
            row["srv_non_numeric"] = (sn.isna() & srv[c].notna()).mean()
            row["psi"] = psi_numeric(rn, sn)
            row["ref_median"] = rn.median()
            row["srv_median"] = sn.median()
            row["median_ratio"] = sn.median() / rn.median() if rn.median() else math.nan
            row["ref_max"] = rn.max()
            row["srv_max"] = sn.max()
        feat_rows.append(row)
    out.append(md_table(pd.DataFrame(feat_rows)))
    out.append("")

    for c in a.cat_features:
        r = as_cat(ref[c]).value_counts(normalize=True).rename("ref")
        v = as_cat(srv[c]).value_counts(normalize=True).rename("serve")
        d = pd.concat([r, v], axis=1).fillna(0).rename_axis("category").reset_index()
        unseen = sorted(set(as_cat(srv[c]).unique()) - set(as_cat(ref[c]).unique()))
        out.append(f"### Category shares: {c}")
        out.append(f"- serving values never seen in reference: {unseen or 'none'}")
        out.append(md_table(d))
        out.append("")

    # 2. Timestamps
    out.append("## 2. Timestamps")
    now = pd.Timestamp.now(tz="UTC")
    rt = ref[a.time_col]
    st = srv[a.time_col]
    out.append(f"- reference: {rt.min()} to {rt.max()}; null {rt.isna().mean():.2%}")
    out.append(f"- serving: {st.min()} to {st.max()}; null {st.isna().mean():.2%}")
    out.append(f"- serving rows dated before reference end (overlap, replay, backfill): "
               f"{(st < rt.max()).mean():.2%}")
    out.append(f"- serving rows dated after now ({now:%Y-%m-%d} UTC): {int((st > now).sum())}")
    out.append(f"- hour-of-day (UTC) PSI, reference vs serving: "
               f"{psi_categorical(rt.dt.hour, st.dt.hour):.4g} "
               f"(large value suggests a timezone or logging change)")
    out.append("")

    # 3. Predictions
    out.append("## 3. Predictions")
    stats = pd.DataFrame({"reference": score_stats(rs, a.threshold),
                          "serving": score_stats(ss, a.threshold)})
    out.append(md_table(stats.rename_axis("stat").reset_index()))
    out.append(f"- score PSI, reference vs serving: {psi_numeric(rs, ss):.4g}")
    if a.ref_label_col:
        ry = pd.to_numeric(ref[a.ref_label_col], errors="coerce")
        bad = set(ry.dropna().unique()) - {0.0, 1.0}
        if bad:
            sys.exit(f"--ref-label-col must be 0/1; found {sorted(bad)[:5]}")
        p = perf(pd.DataFrame({"_y": ry, "_s": rs}), a.threshold)
        out.append(f"- offline reference metrics: AUC {p['auc']:.3f}, base rate "
                   f"{p['base_rate']:.3f}, mean prediction {p['mean_pred']:.3f}, "
                   f"precision {p['precision']:.3f}, recall {p['recall']:.3f} "
                   f"(n={p['labeled']})")
    out.append("")

    # 4. Performance on matured labels
    out.append("## 4. Performance on matured labels")
    if not a.label_col:
        out.append("_No --label-col given; performance not computed._")
    else:
        s = srv.copy()
        s["_y"] = pd.to_numeric(s[a.label_col], errors="coerce")
        bad = set(s["_y"].dropna().unique()) - {0.0, 1.0}
        if bad:
            sys.exit(f"--label-col must be 0/1; found {sorted(bad)[:5]}")
        s["_s"] = ss
        s["_week"] = (s[a.time_col].dt.tz_localize(None).dt.to_period("W-MON")
                      .dt.start_time.dt.strftime("%Y-%m-%d"))
        s["_period"] = np.where(s[a.time_col] < deploy, "pre", "post") if deploy is not None else "all"
        out.append(f"- matured labels: {s['_y'].notna().mean():.1%} of serving rows. "
                   "Recent weeks are under-labelled; do not read them as healthy or broken.")
        lab = s[s["_y"].notna()]

        out.append("### By period (matured rows only)")
        per_rows = [{"period": per, **perf(g, a.threshold)} for per, g in lab.groupby("_period")]
        out.append(md_table(pd.DataFrame(per_rows)))
        out.append("")

        out.append("### By prediction week")
        wk_rows = []
        for wk, g in s.groupby("_week"):
            gl = g[g["_y"].notna()]
            r = {"week": wk, "rows": len(g),
                 "labeled_share": len(gl) / len(g),
                 "mean_score_all": g["_s"].mean(),
                 "flag_rate_all": (g["_s"] >= a.threshold).mean()}
            r.update(perf(gl, a.threshold))
            wk_rows.append(r)
        out.append(md_table(pd.DataFrame(wk_rows)))
        out.append("")

        if a.segment_cols:
            out.append(f"### By segment (matured rows, n >= {a.min_n})")
            seg_rows = []
            for seg in a.segment_cols:
                if seg not in lab.columns:
                    out.append(f"- segment column '{seg}' not found")
                    continue
                tmp = lab.assign(_seg=lab[seg].astype("string").fillna(NA_TOKEN))
                for (lvl, per), g in tmp.groupby(["_seg", "_period"]):
                    if len(g) < a.min_n:
                        continue
                    seg_rows.append({"segment": seg, "level": lvl, "period": per, **perf(g, a.threshold)})
            out.append(md_table(pd.DataFrame(seg_rows)) if seg_rows else "_(no segment with enough labels)_")
            out.append("")

    out.append("## Caveats")
    out.append("- Matured labels are not a random sample: fast outcomes mature first, and only "
               "served or acted-on units have labels if the model gates decisions.")
    out.append("- Small groups give noisy AUC and precision; check the labelled count before trusting a difference.")
    out.append("- This report shows association. Confirm causes with feature-parity replay and "
               "a fixed-model comparison (see INVESTIGATION_PLAN.md).")

    text = "\n".join(out) + "\n"
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(text)
    print(text)


if __name__ == "__main__":
    main()
