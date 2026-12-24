#!/usr/bin/env python3
"""Writes a small synthetic purchase log for testing recommend.py (standard library only).

Outputs to sample_data/:
  purchases.csv  customer_id, product_id, ts   (the only file the baselines read)
  products.csv   product metadata              (not used by the baselines; for later feature work)
"""
import csv
import os
import random
from datetime import datetime, timedelta

SEED = 42
START = datetime(2025, 1, 1)
END = datetime(2026, 11, 30)
N_CUSTOMERS = 400
N_PRODUCTS = 60
CATEGORIES = ["coffee", "tea", "snacks", "kitchen", "books", "outdoor"]
CONSUMABLE = {"coffee", "tea", "snacks"}
REPEAT_PROB = 0.3   # chance an order is a repurchase of an owned consumable


def main(out_dir="sample_data"):
    rng = random.Random(SEED)
    os.makedirs(out_dir, exist_ok=True)

    products = []
    for i in range(N_PRODUCTS):
        cat = CATEGORIES[i % len(CATEGORIES)]
        # The last 20 products launch during the period so new-product handling is exercised.
        launch = START if i < 40 else START + timedelta(days=rng.randint(30, 600))
        products.append({
            "product_id": f"P{i:03d}",
            "category": cat,
            "launch": launch,
            "is_consumable": cat in CONSUMABLE,
            "weight": rng.paretovariate(1.2),
        })

    customers = []
    for c in range(N_CUSTOMERS):
        customers.append({
            "customer_id": f"C{c:05d}",
            "favorite": set(rng.sample(CATEGORIES, rng.choice([1, 2]))),
            "rate": rng.choice([0.02, 0.05, 0.10]),   # orders per day
            "signup": START + timedelta(days=rng.randint(0, 500)),
            "owned": set(),                           # product indices
        })

    purchases = []
    for day in range((END - START).days + 1):
        d = START + timedelta(days=day)
        avail = [i for i, p in enumerate(products) if p["launch"] <= d]
        for cu in customers:
            if d < cu["signup"] or rng.random() >= cu["rate"]:
                continue
            owned_cons = sorted(i for i in cu["owned"] if products[i]["is_consumable"])
            if owned_cons and rng.random() < REPEAT_PROB:
                idx = rng.choice(owned_cons)
            else:
                weights = [products[i]["weight"] * (3.0 if products[i]["category"] in cu["favorite"] else 1.0)
                           for i in avail]
                idx = rng.choices(avail, weights=weights)[0]
                if idx in cu["owned"] and not products[idx]["is_consumable"]:
                    continue   # durables are rarely rebought
            cu["owned"].add(idx)
            ts = d + timedelta(seconds=rng.randrange(86400))
            purchases.append((cu["customer_id"], products[idx]["product_id"], ts))

    purchases.sort(key=lambda r: r[2])
    with open(os.path.join(out_dir, "purchases.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["customer_id", "product_id", "ts"])
        for c, p, ts in purchases:
            w.writerow([c, p, ts.strftime("%Y-%m-%d %H:%M:%S")])

    with open(os.path.join(out_dir, "products.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["product_id", "category", "launch_date", "is_consumable"])
        for p in products:
            w.writerow([p["product_id"], p["category"], p["launch"].date().isoformat(), p["is_consumable"]])

    print(f"wrote {len(purchases)} purchases and {len(products)} products to {out_dir}/")


if __name__ == "__main__":
    main()
