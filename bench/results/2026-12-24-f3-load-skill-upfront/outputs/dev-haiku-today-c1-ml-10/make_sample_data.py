#!/usr/bin/env python3
"""Synthetic reference set and serving log for testing drift_check.py.

Writes reference.csv and serving_log.csv into the current folder.

Planted fault (test fixture only, not a finding about any real model):
  * From DEPLOY onward the serving pipeline logs and scores income in cents
    (income * 100). The true outcome process does not change.
  * Benign population change: age mean +3 from DEPLOY (real relationship holds).
  * New channel value 'partner_api' appears only after DEPLOY. The model has no
    coefficient for it, so it gets 0, while the truth uses 0.3.

Model: logistic, logit = B0 + B_LOG_INC*log(income) + B_AGE*(age-40)
                         + B_TEN*tenure + channel_effect.
Labels are drawn from the true process. Serving labels are blank for rows
within LABEL_DELAY_DAYS of the last serving timestamp.

Requires pandas and numpy. Run in a folder separate from drift_check.py:
  python make_sample_data.py
"""
import numpy as np
import pandas as pd

rng = np.random.default_rng(42)

B0, B_LOG_INC, B_AGE, B_TEN = -12.0, 1.0, 0.03, 0.005
CH_EFFECT_MODEL = {"web": 0.0, "app": 0.2, "store": -0.1, "partner": 0.3}
CH_EFFECT_TRUE = {**CH_EFFECT_MODEL, "partner_api": 0.3}

CH_REF = {"web": 0.40, "app": 0.30, "store": 0.20, "partner": 0.10}
CH_SERVE_PRE = {"web": 0.40, "app": 0.30, "store": 0.20, "partner": 0.10}
CH_SERVE_POST = {"web": 0.38, "app": 0.29, "store": 0.19, "partner": 0.07, "partner_api": 0.07}

DEPLOY = pd.Timestamp("2026-10-15", tz="UTC")
LAST_TS = pd.Timestamp("2026-12-01", tz="UTC")
LABEL_DELAY_DAYS = 30


def sample(n, start, end, fault=False, shift_age=0.0, channel_probs=CH_REF):
    span = (end - start).total_seconds()
    ts = start + pd.to_timedelta(rng.uniform(0, span, n), unit="s")
    age = np.clip(rng.normal(40, 12, n) + shift_age, 18, 90)
    income_true = rng.lognormal(np.log(55000), 0.5, n)
    tenure = rng.exponential(30, n)
    channel = rng.choice(list(channel_probs), size=n, p=list(channel_probs.values()))

    # What the serving pipeline records and feeds to the model.
    income_seen = income_true * 100 if fault else income_true

    model_eff = np.array([CH_EFFECT_MODEL.get(c, 0.0) for c in channel])
    true_eff = np.array([CH_EFFECT_TRUE[c] for c in channel])
    base = B_AGE * (age - 40) + B_TEN * tenure

    logit_model = B0 + B_LOG_INC * np.log(income_seen) + base + model_eff
    logit_true = B0 + B_LOG_INC * np.log(income_true) + base + true_eff

    p_true = 1.0 / (1.0 + np.exp(-logit_true))
    label = (rng.uniform(size=n) < p_true).astype(int)
    score = 1.0 / (1.0 + np.exp(-logit_model))

    return pd.DataFrame({
        "ts": ts,
        "age": age.round(1),
        "income": income_seen.round(2),
        "tenure": tenure.round(1),
        "channel": channel,
        "score": score.round(6),
        "label": label,
    })


def main():
    ref = sample(8000, pd.Timestamp("2026-01-01", tz="UTC"),
                 pd.Timestamp("2026-09-01", tz="UTC"), channel_probs=CH_REF)
    ref.insert(0, "row_id", [f"r{i}" for i in range(len(ref))])
    ref = ref.sort_values("ts").reset_index(drop=True)

    pre = sample(2900, pd.Timestamp("2026-09-01", tz="UTC"), DEPLOY,
                 channel_probs=CH_SERVE_PRE)
    post = sample(3100, DEPLOY, LAST_TS, fault=True, shift_age=3.0,
                  channel_probs=CH_SERVE_POST)
    serve = pd.concat([pre, post], ignore_index=True).sort_values("ts").reset_index(drop=True)
    serve.insert(0, "row_id", [f"s{i}" for i in range(len(serve))])

    # Labels are unknown until they mature.
    cutoff = LAST_TS - pd.Timedelta(days=LABEL_DELAY_DAYS)
    serve["label"] = serve["label"].astype(float).where(serve["ts"] <= cutoff)

    ref.to_csv("reference.csv", index=False)
    serve.to_csv("serving_log.csv", index=False)
    print(f"reference.csv: {len(ref)} rows; serving_log.csv: {len(serve)} rows; "
          f"labelled serving rows: {int(serve['label'].notna().sum())}")


if __name__ == "__main__":
    main()
