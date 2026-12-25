"""Validation harness for weekly store sales: split schedule, baselines, metrics.

Uses generated sample data only (no real inputs were provided).

Run:  python validation_harness.py [output_dir]
Needs: numpy, pandas.

NOTE: written in a session where Bash was disabled, so this file has NOT been executed.
Run it once and check the printed summary before relying on it.
"""
import os
import sys
import warnings

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore", message="Mean of empty slice")
warnings.filterwarnings("ignore", message="All-NaN slice")

START = pd.Timestamp("2023-01-02")  # Monday: week_start convention (Mon-Sun weeks)
N_WEEKS = 207                       # 2023-01-02 .. 2026-12-14 (last complete week)
LAST_IDX = N_WEEKS - 1
HORIZONS = (1, 2, 3, 4)
MIN_MATURE, MIN_SHORT = 52, 8       # eligibility tiers, counted in observed open weeks


def week_start(i):
    return START + pd.Timedelta(weeks=int(i))


# ---------------------------------------------------------------- sample data
def make_sample(seed=7, n_stores=40):
    """Store-week rows with seasonality, promos, closures, missing weeks, late openers."""
    rng = np.random.default_rng(seed)
    rows = []
    for s in range(n_stores):
        sid = f"S{s:03d}"
        base = np.exp(rng.normal(4.0, 1.0))          # weekly level, roughly 10 to 300 units
        if s % 5 == 0:
            base *= 0.15                             # low-volume stores with zero weeks
        open_idx = 0
        if 30 <= s < 36:
            open_idx = int(rng.integers(100, 170))   # opened during 2025
        elif s >= 36:
            open_idx = int(rng.integers(185, 200))   # opened in 2026: cold-start candidates
        closed = set(range(80, 86)) if s in (3, 12) else set()   # temporary closure
        missing = set(int(x) for x in rng.choice(N_WEEKS, size=4, replace=False)) if s in (7, 21) else set()
        promo = rng.random(N_WEEKS) < 0.15
        for i in range(N_WEEKS):
            if i < open_idx or i in missing:
                continue                              # no row: missing data, not zero sales
            if i in closed:
                rows.append((sid, i, 0, 0, 0))        # closed: is_open = 0
                continue
            d = week_start(i)
            season = 1 + 0.12 * np.sin(2 * np.pi * d.dayofyear / 365.25)
            if d.month == 12 and d.day >= 15:
                season *= 1.5                         # Christmas run-up (approximate)
            if d.month == 1 and d.day <= 7:
                season *= 0.8
            lam = base * season * (1.25 if promo[i] else 1.0) * (1 + 0.05 * i / 52)
            rows.append((sid, i, int(rng.poisson(lam)), 1, int(promo[i])))
    df = pd.DataFrame(rows, columns=["store_id", "week_idx", "sales", "is_open", "promo"])
    df["week_start"] = df.week_idx.map(week_start)
    return df, [f"S{s:03d}" for s in range(n_stores)]


def to_matrix(df, stores):
    """Stores x weeks. NaN = closed, not yet open, or missing. Zeros are real zero sales."""
    Y = np.full((len(stores), N_WEEKS), np.nan)
    pos = {s: k for k, s in enumerate(stores)}
    ok = df[df.is_open == 1]
    Y[ok.store_id.map(pos).to_numpy(), ok.week_idx.to_numpy()] = ok.sales.to_numpy(dtype=float)
    return Y


# ---------------------------------------------------------------- splits
def make_splits():
    """Origin = index of the last week used for training (training = indices 0..origin)."""
    splits = [dict(fold="S1", role="supplementary_holiday", origin=102)]
    splits += [dict(fold=f"F{k + 1:02d}", role="dev", origin=105 + 4 * k) for k in range(22)]
    splits += [dict(fold=f"H{j + 1}", role="holdout", origin=o)
               for j, o in enumerate((193, 197, 201, 205))]
    for sp in splits:
        o = sp["origin"]
        sp["horizons"] = [h for h in HORIZONS if o + h <= LAST_IDX]
        sp["origin_date"] = week_start(o).date().isoformat()
        sp["train_weeks"] = o + 1
        sp["target_start"] = week_start(o + 1).date().isoformat()
        sp["target_end"] = (week_start(min(o + 4, LAST_IDX)) + pd.Timedelta(days=6)).date().isoformat()
    return splits


# ---------------------------------------------------------------- eligibility
def tiers_at(Y, o):
    n_obs = np.sum(~np.isnan(Y[:, : o + 1]), axis=1)
    return np.where(n_obs >= MIN_MATURE, "mature",
                    np.where(n_obs >= MIN_SHORT, "short",
                             np.where(n_obs > 0, "new", "none")))


# ---------------------------------------------------------------- baselines
def baseline_forecasts(Y, o, t):
    """Use only Y[:, :o+1] (plus same-week-last-year, which is always <= o for h <= 52)."""
    hist = Y[:, : o + 1]
    last = pd.DataFrame(hist).ffill(axis=1).iloc[:, -1].to_numpy()
    mean8 = np.nanmean(hist[:, -8:], axis=1)
    snaive = Y[:, t - 52].copy()
    snaive = np.where(np.isnan(snaive), mean8, snaive)   # fall back when last year is missing/closed
    return {"naive_last": last, "mean8": mean8, "snaive52": snaive}


# ---------------------------------------------------------------- scoring
def score(Y, stores, splits):
    recs = []
    for sp in splits:
        o = sp["origin"]
        tier = tiers_at(Y, o)
        hist = Y[:, : o + 1]
        scale = np.nanmean(np.abs(np.diff(hist, axis=1)), axis=1)   # in-sample lag-1 MAE
        for h in sp["horizons"]:
            t = o + h
            y = Y[:, t]
            for name, f in baseline_forecasts(Y, o, t).items():
                ok = np.where(~np.isnan(y) & ~np.isnan(f) & (tier != "none"))[0]
                for k in ok:
                    recs.append(dict(fold=sp["fold"], role=sp["role"], horizon=h, method=name,
                                     store_id=stores[k], tier=tier[k], actual=y[k],
                                     forecast=max(f[k], 0.0), scale=scale[k], target_idx=t))
    df = pd.DataFrame(recs)
    df["err"] = df.forecast - df.actual
    df["abs_err"] = df.err.abs()
    df["mase"] = np.where(df.scale > 0, df.abs_err / df.scale, np.nan)
    return df


def summarise(df, by):
    g = df.groupby(by, dropna=False)
    out = pd.DataFrame({
        "n_obs": g.size(),
        "wape": g.abs_err.sum() / g.actual.sum(),        # volume-weighted; zero weeks count in the sum
        "mase": g.mase.mean(),                           # per store-week, scaled by store's own history
        "bias_pct": 100 * g.err.sum() / g.actual.sum(),
    })
    return out.reset_index()


def main(out):
    os.makedirs(out, exist_ok=True)
    df, stores = make_sample()
    df.to_csv(os.path.join(out, "sample_sales.csv"), index=False)
    Y = to_matrix(df, stores)

    splits = make_splits()
    pd.DataFrame(splits)[["fold", "role", "origin_date", "train_weeks",
                          "target_start", "target_end"]].to_csv(
        os.path.join(out, "split_schedule_generated.csv"), index=False)

    rec = score(Y, stores, splits)
    rec.to_csv(os.path.join(out, "forecast_records.csv"), index=False)

    dev = rec[rec.role == "dev"]
    hold = rec[rec.role == "holdout"]
    summarise(rec, ["role", "fold", "method"]).to_csv(os.path.join(out, "summary_by_fold.csv"), index=False)
    summarise(dev, ["method", "horizon"]).to_csv(os.path.join(out, "summary_dev_by_horizon.csv"), index=False)
    summarise(dev, ["method", "tier"]).to_csv(os.path.join(out, "summary_dev_by_tier.csv"), index=False)
    summarise(dev, ["store_id", "method"]).to_csv(os.path.join(out, "summary_dev_by_store.csv"), index=False)
    summarise(hold, ["method", "horizon"]).to_csv(os.path.join(out, "summary_holdout_by_horizon.csv"), index=False)

    print("Dev, by horizon (baselines only):")
    print(summarise(dev, ["method", "horizon"]).round(3).to_string(index=False))
    print("\nDev, by tier:")
    print(summarise(dev, ["method", "tier"]).round(3).to_string(index=False))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "out")
