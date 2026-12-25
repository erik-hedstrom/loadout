"""Generate a synthetic, imbalanced, noisy, duplicated text dataset for the experiment.

This is a stand-in for your real export. Replace it with a file that has the columns:
    text, label, group_id
group_id = customer, thread, or document. Rows that share one stay in the same split.
clean_label exists only because synthetic data has a known truth. Real data won't have it,
and run_experiment.py only uses it for an optional label-noise report.

Usage:  python make_sample_data.py [n_rows=20000] [seed=0]
"""
import csv
import os
import random
import sys

CLASSES = ["billing", "technical", "account", "cancel_request", "safety_report"]
# ASSUMED traffic mix. Training pool follows it here, as a real log export usually would.
DEPLOY_PRIOR = {"billing": 0.52, "technical": 0.24, "account": 0.14,
                "cancel_request": 0.06, "safety_report": 0.04}
# ASSUMED annotator error rate per true class. Minority noise is set high on purpose.
LABEL_NOISE = {"billing": 0.02, "technical": 0.03, "account": 0.03,
               "cancel_request": 0.05, "safety_report": 0.12}

KEYWORDS = {
    "billing": ["invoice", "charge", "refund", "payment", "card", "subscription fee"],
    "technical": ["error", "crash", "login loop", "timeout", "bug", "sync failed"],
    "account": ["password", "email address", "profile", "two-factor", "username", "locked out"],
    "cancel_request": ["cancel", "close my account and stop", "terminate", "end my plan", "unsubscribe"],
    "safety_report": ["threatened me", "unsafe", "harassed", "stalking", "got hurt", "scared"],
}
FILLER = ["please", "today", "again", "since last week", "on my phone", "thanks",
          "urgent", "I tried twice", "for my team"]
OPENERS = ["Hi,", "Hello,", "Hey team,", "", "Quick question:"]
TEMPLATES = [
    "{open} I have a {k1} issue, {filler}. Also {k2}.",
    "{open} {k1} again {filler}.",
    "{k1} and {k2} - {filler}.",
    "{open} can you check the {k1}? {filler}.",
]


def make_text(rng, label):
    other = rng.choice([c for c in CLASSES if c != label])
    k1 = rng.choice(KEYWORDS[label])
    # 30% of the time the second cue comes from another class: this makes the task ambiguous.
    k2 = rng.choice(KEYWORDS[other] if rng.random() < 0.3 else KEYWORDS[label])
    template = rng.choice(TEMPLATES)
    return template.format(open=rng.choice(OPENERS), k1=k1, k2=k2,
                           filler=rng.choice(FILLER)).strip()


def generate(n, seed):
    rng = random.Random(seed)
    names = list(DEPLOY_PRIOR)
    weights = [DEPLOY_PRIOR[c] for c in names]
    n_groups = max(1, n // 3)
    rows = []
    for _ in range(n):
        if rows and rng.random() < 0.05:  # copy-paste duplicate of an earlier row
            src = rng.choice(rows)
            rows.append({"text": src["text"], "label": src["label"],
                         "clean_label": src["clean_label"],
                         "group_id": f"g{rng.randrange(n_groups)}"})
            continue
        clean = rng.choices(names, weights)[0]
        noisy = clean
        if rng.random() < LABEL_NOISE[clean]:
            noisy = rng.choice([c for c in names if c != clean])
        rows.append({"text": make_text(rng, clean), "label": noisy, "clean_label": clean,
                     "group_id": f"g{rng.randrange(n_groups)}"})
    return rows


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, "..", "data", "sample_tickets.csv")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    rows = generate(n, seed)
    with open(out, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["text", "label", "clean_label", "group_id"])
        writer.writeheader()
        writer.writerows(rows)
    counts = {c: 0 for c in CLASSES}
    for r in rows:
        counts[r["label"]] += 1
    print(f"wrote {len(rows)} rows to {os.path.normpath(out)}")
    for c in CLASSES:
        print(f"  {c:<15} labeled {counts[c]:>6}  ({counts[c] / len(rows):.3f})")


if __name__ == "__main__":
    main()
