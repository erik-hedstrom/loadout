"""Build the backtest and final-holdout split schedule for weekly store forecasts.

Standard library only.  Usage:
    python build_splits.py [--out split_schedule.csv]

Conventions (provisional, see validation_strategy.md section 0):
  * Every date is a Monday = start of an ISO week.
  * An origin O is the Monday on which forecasts are issued. The information set
    is every week whose start is <= O - 7 (the last complete week ends Sunday O - 1).
  * Horizon h = 1..HORIZON forecasts the week starting O + (h - 1) * 7 days.
"""
import argparse
import csv
from datetime import date, timedelta

FIRST_WEEK = date(2022, 1, 3)       # first week start in history
LAST_WEEK = date(2026, 12, 14)      # last week start present in data (ends 2026-12-20)
HORIZON = 8                         # weeks ahead, h = 1..HORIZON
STEP = 4                            # weeks between backtest origins
MIN_TRAIN_WEEKS = 52                # history required before the first origin
ROLLING_WINDOW = 104                # sensitivity variant: rolling training window (weeks)
HOLDOUT_ORIGINS = [                 # final chronological holdout, touched once
    date(2026, 8, 24),
    date(2026, 9, 21),
    date(2026, 10, 19),
]

FIELDS = [
    "fold_id", "split", "origin", "h", "target_week_start", "target_week_end",
    "last_train_week_start", "n_train_weeks_expanding",
    "rolling_train_start", "n_train_weeks_rolling",
]


def weeks_between(a, b):
    return (b - a).days // 7


def fold_rows(fold_id, split, origin):
    assert origin.weekday() == 0, f"origin {origin} is not a Monday"
    rows = []
    for h in range(1, HORIZON + 1):
        target = origin + timedelta(weeks=h - 1)
        assert target <= LAST_WEEK, f"target {target} is beyond the data"
        rolling_start = max(FIRST_WEEK, origin - timedelta(weeks=ROLLING_WINDOW))
        rows.append({
            "fold_id": fold_id,
            "split": split,
            "origin": origin.isoformat(),
            "h": h,
            "target_week_start": target.isoformat(),
            "target_week_end": (target + timedelta(days=6)).isoformat(),
            "last_train_week_start": (origin - timedelta(weeks=1)).isoformat(),
            "n_train_weeks_expanding": weeks_between(FIRST_WEEK, origin),
            "rolling_train_start": rolling_start.isoformat(),
            "n_train_weeks_rolling": weeks_between(rolling_start, origin),
        })
    return rows


def build_schedule():
    holdout_start = min(HOLDOUT_ORIGINS)
    rows = []

    # Backtest: expanding window, origins every STEP weeks, and every target
    # week must finish before the holdout's first origin (purge gap before holdout).
    origin = FIRST_WEEK + timedelta(weeks=MIN_TRAIN_WEEKS)
    fold = 0
    while origin + timedelta(weeks=HORIZON - 1) < holdout_start:
        fold += 1
        rows.extend(fold_rows(f"BT{fold:02d}", "backtest", origin))
        origin += timedelta(weeks=STEP)

    for i, ho in enumerate(sorted(HOLDOUT_ORIGINS), start=1):
        rows.extend(fold_rows(f"HO{i:02d}", "holdout", ho))

    return rows


def check(rows):
    bt_targets = {r["target_week_start"] for r in rows if r["split"] == "backtest"}
    ho_targets = {r["target_week_start"] for r in rows if r["split"] == "holdout"}
    assert not bt_targets & ho_targets, "backtest and holdout targets overlap"
    assert max(bt_targets) < min(ho_targets), "backtest targets are not all before holdout"
    # Every training window must end before its own origin.
    for r in rows:
        assert r["last_train_week_start"] < r["origin"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="split_schedule.csv")
    args = parser.parse_args()

    rows = build_schedule()
    check(rows)

    with open(args.out, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)

    bt_origins = sorted({r["origin"] for r in rows if r["split"] == "backtest"})
    ho_targets = sorted({r["target_week_start"] for r in rows if r["split"] == "holdout"})
    bt_last_target = max(r["target_week_start"] for r in rows if r["split"] == "backtest")
    gap = []
    d = date.fromisoformat(bt_last_target) + timedelta(weeks=1)
    while d < min(HOLDOUT_ORIGINS):
        gap.append(d.isoformat())
        d += timedelta(weeks=1)

    print(f"wrote {len(rows)} rows to {args.out}")
    print(f"backtest origins: {len(bt_origins)}  first={bt_origins[0]}  last={bt_origins[-1]}")
    print(f"backtest last target week: {bt_last_target}")
    print(f"purge/gap weeks (unscored): {gap}")
    print(f"holdout origins: {[o.isoformat() for o in sorted(HOLDOUT_ORIGINS)]}")
    print(f"holdout target weeks: {len(ho_targets)}  {ho_targets[0]} .. {ho_targets[-1]}")


if __name__ == "__main__":
    main()
