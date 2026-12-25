"""Serving-time feature builder for churn model v2.3 (suspect).

Rewritten during the app-channel refactor. It re-implements the feature rules
instead of loading the fitted preprocessor from the model artifact.
"""
import pandas as pd


def build_features(raw: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=raw.index)
    # Differs from training: training fills missing AOV with the median (42.0).
    out["avg_order_value"] = raw["avg_order_value"].fillna(0.0)
    out["channel"] = raw["channel"]
    out["plan_type"] = raw["plan_type"]
    return out
