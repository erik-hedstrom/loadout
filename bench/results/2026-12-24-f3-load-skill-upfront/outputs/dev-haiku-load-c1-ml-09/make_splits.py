"""Regenerate split_schedule.csv for the store-week backtest.

Standard library only. Written without being executed in the session that
created it; diff its output against the committed split_schedule.csv before use.

Usage:
    python make_splits.py > split_schedule.csv
"""
import csv
import sys
from datetime import date, timedelta

WEEK = timedelta(days=7)

# Provisional settings (see validation_strategy.md, section 1)
DATA_START = date(2022, 1, 3)       # first week_start in the panel (Monday)
FIRST_ORIGIN = date(2024, 1, 1)     # first backtest issue date (Monday)
CADENCE_WEEKS = 4                   # origins every 4 weeks -> target windows do not overlap
HORIZON_WEEKS = 4                   # operational horizon h = 1..4
SELECTION_END = date(2026, 1, 1)    # origins before this = selection; later = confirmation
HOLDOUT_ORIGIN = date(2026, 9, 21)  # frozen holdout issue date
HOLDOUT_WEEKS = 13                  # frozen holdout horizon
MIN_TRAIN_WEEKS = 52                # minimum history for any backtest fold

FIELDS = [
    "fold_id", "phase", "origin_date", "train_start", "train_last_observed_week",
    "train_weeks", "horizon_weeks", "target_first_week", "target_last_week",
]


def make_row(fold_id, phase, origin, horizon):
    last_obs = origin - WEEK
    train_weeks = (last_obs - DATA_START).days // 7 + 1
    if train_weeks < MIN_TRAIN_WEEKS:
        raise ValueError(f"{fold_id}: only {train_weeks} training weeks")
    return {
        "fold_id": fold_id,
        "phase": phase,
        "origin_date": origin.isoformat(),
        "train_start": DATA_START.isoformat(),
        "train_last_observed_week": last_obs.isoformat(),
        "train_weeks": train_weeks,
        "horizon_weeks": horizon,
        "target_first_week": origin.isoformat(),
        "target_last_week": (origin + (horizon - 1) * WEEK).isoformat(),
    }


def main():
    for d in (DATA_START, FIRST_ORIGIN, HOLDOUT_ORIGIN):
        if d.weekday() != 0:
            raise ValueError(f"{d} is not a Monday")

    rows = []
    origin = FIRST_ORIGIN
    k = 0
    # Keep only origins whose full horizon ends before the holdout starts.
    while origin + (HORIZON_WEEKS - 1) * WEEK < HOLDOUT_ORIGIN:
        k += 1
        phase = "selection" if origin < SELECTION_END else "confirmation"
        rows.append(make_row(f"BT{k:02d}", phase, origin, HORIZON_WEEKS))
        origin += CADENCE_WEEKS * WEEK

    rows.append(make_row("HO01", "holdout", HOLDOUT_ORIGIN, HOLDOUT_WEEKS))

    writer = csv.DictWriter(sys.stdout, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


if __name__ == "__main__":
    main()
