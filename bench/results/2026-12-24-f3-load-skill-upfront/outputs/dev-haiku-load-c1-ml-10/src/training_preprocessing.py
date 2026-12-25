"""Training-time feature pipeline for churn model v2.3 (reference copy).

The fitted imputer and encoder are saved inside the model artifact. Serving
should load that fitted object instead of re-implementing the rules.
"""
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

NUMERIC = ["avg_order_value"]
CATEGORICAL = ["channel", "plan_type"]


def build_preprocessor():
    numeric = Pipeline([
        ("impute", SimpleImputer(strategy="median")),  # fitted value 42.0 in v2.3
    ])
    categorical = OneHotEncoder(handle_unknown="ignore")  # unseen values -> all zeros
    return ColumnTransformer([
        ("num", numeric, NUMERIC),
        ("cat", categorical, CATEGORICAL),
    ])
