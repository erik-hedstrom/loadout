"""Create a synthetic support-ticket dataset with class imbalance, label noise and duplicates.

Only a stand-in for your data, so the experiment can be run end to end. Results on this data
say nothing about your data.

Usage:
  python make_synthetic_data.py --out data/synthetic_labeled_texts.csv --n 8000 --seed 7

Built-in properties (what the experiment should detect):
  - base rates billing 80%, technical 16%, cancel_request 4% (the "deployment" mix)
  - 10% of cancel_request labels are wrong (they read billing): noisy minority labels
  - 3% label noise on billing and technical
  - 10% of cancel_request rows and 2% of others are duplicated verbatim
"""
import argparse
import os

import numpy as np
import pandas as pd

PHRASES = {
    "billing": [
        "I was charged twice this month",
        "why is my invoice higher than usual",
        "please refund the extra payment",
        "the amount on my statement looks wrong",
        "update the card on file for billing",
    ],
    "technical": [
        "the app crashes when I open settings",
        "login keeps failing with an error",
        "the page does not load on my phone",
        "the export button produces an empty file",
        "sync stopped working after the update",
    ],
    "cancel_request": [
        "I want to close my account today",
        "please cancel my subscription effective now",
        "how do I stop my plan from renewing",
        "terminate my contract and delete my data",
        "I am leaving the service so cancel everything",
    ],
}
PREFIX = ["hi", "hello team", "quick question", "urgent", "hey", "", "sorry but", "again"]
SUFFIX = ["thanks", "asap", "since yesterday", "please help", "", "on my account",
          "for the second time", "today"]
PRODUCT = ["Plus", "Pro", "Basic", "Team", "Home", "Mobile", "Enterprise", "Starter",
           "Family", "Student"]
MIX = {"billing": 0.80, "technical": 0.16, "cancel_request": 0.04}
NOISE = {"cancel_request": 0.10, "technical": 0.03, "billing": 0.03}
CONFUSE = {"cancel_request": "billing", "technical": "billing", "billing": "technical"}
DUP_RATE = {"cancel_request": 0.10, "billing": 0.02, "technical": 0.02}


def make_text(rng, cls):
    parts = [rng.choice(PREFIX), rng.choice(PHRASES[cls]), rng.choice(SUFFIX)]
    return " ".join(p for p in parts if p) + f" ({rng.choice(PRODUCT)} plan)"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/synthetic_labeled_texts.csv")
    ap.add_argument("--n", type=int, default=8000)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    rng = np.random.default_rng(args.seed)

    true_labels = rng.choice(list(MIX), size=args.n, p=list(MIX.values()))
    df = pd.DataFrame({"text": [make_text(rng, c) for c in true_labels], "label": true_labels})
    orig = df["label"].copy()

    # Label noise: flip a fraction of each class to its confusable class (text unchanged).
    for cls, rate in NOISE.items():
        idx = orig.index[orig == cls]
        flip = rng.choice(idx, size=int(rate * len(idx)), replace=False)
        df.loc[flip, "label"] = CONFUSE[cls]

    # Verbatim duplicates (same text, same label as the stored row).
    extra = []
    for cls, rate in DUP_RATE.items():
        idx = orig.index[orig == cls]
        pick = rng.choice(idx, size=int(rate * len(idx)), replace=True)
        extra.append(df.loc[pick])
    df = pd.concat([df] + extra, ignore_index=True)
    df = df.sample(frac=1, random_state=args.seed).reset_index(drop=True)
    df.insert(0, "ticket_id", range(len(df)))

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    df.to_csv(args.out, index=False)
    print(f"Wrote {len(df)} rows to {args.out}")
    print("label counts:\n", df["label"].value_counts().to_string())
    print("true-label noise: cancel_request rows labelled billing ~",
          int(round(NOISE["cancel_request"] * (orig == "cancel_request").sum())))


if __name__ == "__main__":
    main()
