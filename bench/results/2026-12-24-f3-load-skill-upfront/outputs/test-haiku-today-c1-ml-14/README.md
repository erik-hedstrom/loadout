# Purchase-history recommendations: baseline and leakage-safe evaluation

Files in this folder:

| File | Purpose |
|---|---|
| `README.md` | This design: baseline, splits, leakage rules, metrics, decision criteria |
| `make_sample_data.py` | Writes a synthetic purchase log to `sample_data/` (400 customers, 60 products, 2025-01 to 2026-11) |
| `recommend.py` | Popularity and item-item baselines, rolling-origin evaluation, JSON report. Standard library only, Python 3.10+ |

Run: `python make_sample_data.py`, then `python recommend.py --purchases sample_data/purchases.csv --cutoffs 2025-07-01,2026-01-01,2026-07-01,2026-12-01 --horizon-days 28 --k 10`.

---

## 0. Assumptions

Everything below rests on these. Change the design if any are wrong.

1. **Input is `customer_id, product_id, ts`.** `ts` is the event time in UTC, to the second. If purchases are backfilled late, you also need a *recorded-at* time, and "available at t" must use that time.
2. **Feedback is implicit and positive only.** No ratings, views, carts, or returns. Cancelled or refunded orders are ignored unless their cancellation time is known. Keep them out of the purchase log if they are recorded as separate rows.
3. **Quantity is ignored.** One row per (customer, product, timestamp). Exact duplicates are dropped.
4. **No reliable catalog history.** We have no trustworthy launch or delist dates in the purchase log. Candidate availability is therefore inferred from *past* purchases only (see §3.2). If you have a versioned catalog, use it instead.
5. **No customer attributes, prices, or sessions** are used by the baselines. Any later feature has to pass the same as-of rules.
6. **Scale is one machine.** Up to about 10M rows. A weekly or daily refresh is acceptable.
7. **The business goal is discovery:** recommend products the customer has not bought yet. Repeat purchases are handled separately (§4.1).

---

## 1. Baseline

Two models. The second is the one to beat, and the first is the floor.

### 1.1 Popularity (floor)

At serve time `t`, score each product by the number of distinct customers who bought it in `[t − W, t)`, with `W = 90` days by default. Remove products the customer already owns. Rank by score.

### 1.2 Item-item co-occurrence (baseline)

**Fit** (once per fold, on purchases with `ts < fold_start`):

- `n[a]` = number of training customers who bought product `a`.
- `co[a][b]` = number of training customers who bought both `a` and `b`. Order is ignored.
- `sim(a, b) = co[a][b] / sqrt(n[a] · n[b])` (cosine on binary customer × product data).

**Serve** (at time `t`, for customer `c` with history `H_c = {purchases with ts < t}`):

1. For each distinct owned product `a`, take the recency weight `w_a = 0.5^(age_days(a) / 60)`, where `age_days(a)` is measured from the customer's most recent purchase of `a`.
2. Score each candidate `q` (not owned, bought by anyone in `[t − W, t)`):
   `score(q) = Σ_a w_a · sim(a, q)`.
3. Rank by `score` descending. Break ties by popularity, then product ID, so output is deterministic.
4. **Cold customers** (empty history) have all scores equal to zero, so the ranking is popularity.

Why this baseline: it is cheap to fit, every score can be explained ("bought X, customers who bought X also bought this"), and item-item co-occurrence is hard to beat on purchase-only data without a lot of data.

---

## 2. Chronological splits

### 2.1 Layout

Rolling-origin folds with cutoffs `c0 < c1 < c2 < c3`:

```
 c0=2025-07-01        c1=2026-01-01        c2=2026-07-01        c3=2026-12-01
 |---- fold 0 (validation) ----|---- fold 1 (validation) ----|---- fold 2 (TEST) ----|
 fit: ts < c0                 fit: ts < c1                   fit: ts < c2
```

- Fold `k` is **fit** using only purchases with `ts < c_k`.
- Fold `k` is **scored** on serve times `t` in `[c_k, c_{k+1} − H]` (weekly), where `H` is the horizon (28 days). Each target window `[t, t + H)` ends by `c_{k+1}`, so no target spills into the next fold.
- Folds before the last are **validation**. Use them to choose `half_life`, `W`, `K`, and any shrinkage. The **last fold is test**. Run it once, after the choices are frozen.

### 2.2 Embargo for learned models

A model fit at `c_k` may use only labels that were fully observed by then. Training examples are `(customer, t)` pairs with `t + H ≤ c_k`. Without this, labels from the last `H` days before `c_k` would leak into the validation fold's features. The item-item baseline has no per-example training, so it needs no embargo beyond "fit data ends at `c_k`", but the rule must be kept when a learned model is added.

### 2.3 What is known at serve time `t`

| Quantity | Available at `t`? | Notes |
|---|---|---|
| Purchases with `ts < t` | Yes | Customer history, popularity window |
| Purchases in `[t, t + H)` | **Target only** | Never a feature, never a candidate filter |
| Popularity over `[t − W, t)` | Yes | Recomputed every `t` |
| Co-occurrence fit on `ts < c_k` | Yes | Can be up to one fold stale; this mirrors production with a scheduled refit |
| Catalog attributes as of `t` | Only if versioned | Otherwise leave them out |
| Anything derived from the full log | **No** | Includes global ID maps, normalization, filters (§3.1) |

In production: refit at scheduled times `r` using `ts < r`, and serve until the next refit. This is exactly the fold structure above.

---

## 3. Leakage

### 3.1 Preprocessing

| Leak | Example | Guard |
|---|---|---|
| Global filtering | "Keep customers with ≥5 purchases" counted over the whole log | Apply thresholds using `ts < fold_start` only, or not at all |
| Global ID encoding or normalization | Scaling or IDF computed over all data | Fit transforms on the fit window only |
| Dedup across the boundary | Sessionizing or merging orders across `c_k` | Sessionize inside each window |
| Time zone or clock mismatch | Local dates shifted, so a purchase falls on the wrong side of `t` | Store UTC; compare event times, not dates |
| Boundary off-by-one | Purchase exactly at `t` placed in history and in target | History uses `ts < t`; target uses `t ≤ ts < t + H` |
| Ingestion lag | A purchase recorded later but with an earlier event time | Use recorded time for availability if you have it |

### 3.2 Product availability

- **Candidate set** = products with at least one purchase in `[t − W, t)`. This uses only the past. Do **not** use "products that appear anywhere in the file", because a product that first sells in the target window is then known to exist.
- **New launches** in the target window are unreachable under this rule. This is reported as the `ceiling` metric (§5.2), so the baseline's upper bound is visible.
- **Delisted or out-of-stock items** are not a problem for this rule, since they drop out of the window naturally. With a catalog, use `effective_from ≤ t`, never the current status.
- **Popularity counts** must come from the window ending at `t`, not from a table computed over the full period.

### 3.3 Customer history

- **Recency weights** are anchored at `t`, not at the end of the data. Anchoring at the end leaks future information.
- **Customer-level labels** (churn flags, segments derived from later behaviour) are off limits as features.
- **Co-occurrence** must not include the customer's own purchases from the target window. The fit uses only training customers and only `ts < c_k`, so this is satisfied by construction.
- **Target exclusion**: owned products are removed from both the candidates and the target, so the model cannot reward remembering a future purchase of something already owned.

### 3.4 Evaluation hygiene

- **Test is touched once.** Tuning on the test fold makes the reported number optimistic.
- **Conditioning on a target.** Only customers with at least one target purchase are scored. This conditions on the future, but only in the metric denominator. It is acceptable. Using the same condition as a feature is not. Report the counts so readers can see the scale of the effect.
- **Fixed design before running.** Choose `H`, `W`, `K`, the candidate rule, and the metric set before looking at the test fold.

### 3.5 Leakage checks (do these)

1. **Perturbation test.** Randomly change or delete every purchase with `ts ≥ t` for a sample of `t`. Predictions at `t` must not change. Implement this by running `run_fold` on a copy of the data with the future rows removed and comparing outputs.
2. **Shuffle test.** Shuffle the purchases inside each target window. Predictions must not change.
3. **Fit test.** Changing only purchases with `ts ≥ c_k` must leave the fitted model for fold `k` unchanged.

---

## 4. Repeat purchases, new customers, new products

### 4.1 Repeat purchases

The baseline targets **discovery** only: products the customer has not bought before `t`. Repeats are reported as a diagnostic (`repeat_share` in the output: the fraction of target-window purchases that are repeats).

If `repeat_share` is large (consumables, replenishment), add a separate repurchase model rather than mixing repeats into the discovery ranker:

- Score = P(repurchase within `H` | days since last purchase, customer's typical interval for that product).
- Evaluate it on the **repeat target** (owned products bought again in `[t, t + H)`), with its own recall@K.
- Serve a hybrid list with a fixed slot allocation, e.g. 3 repurchase slots and 7 discovery slots. Choose the split on validation.

### 4.2 New customers (no purchases before `t`)

- Serve popularity. This is the `cold` slice in the output.
- Do **not** use the customer's later purchases to decide they were "new" beyond what `ts < t` says.
- If a signup date is available and is earlier than the first purchase, you may use it, as long as it is recorded by `t`.

### 4.3 New products (no purchases before `t`)

- They are not in the candidate set, so they cannot be recommended. The `ceiling` metric shows how many targets are unreachable for this reason.
- Improving this needs catalog content: category, attributes, or an exploration slot. Both are outside the baseline and need their own as-of rules.

### 4.4 Sparse products

- Shrink the cosine to reduce noise from products with few buyers: `sim = co / (sqrt(n_a · n_b) + λ)`, with `λ` around 5. Tune on validation. This is not implemented in `recommend.py`, since the baseline is kept minimal.

---

## 5. Metrics

### 5.1 Primary and secondary

| Metric | Role | Definition |
|---|---|---|
| **Recall@10** | Primary, business-readable | Fraction of the customer's target products that appear in the top 10 |
| **NDCG@10** | Primary, rank-aware | Binary relevance, `DCG / IDCG` over the top 10 |
| HitRate@10 | Secondary | Share of customers with at least one hit in the top 10 |
| Catalog coverage@10 | Secondary, guards against popularity collapse | Distinct products recommended in the top 10 ÷ distinct products in the fit window |

Report `K = 10` as primary. Also report `K = 5` and `K = 20` when comparing models, so the shape of the curve is visible.

### 5.2 Diagnostics

- **Ceiling**: share of targets that are in the candidate set. Recall is capped by this.
- **Repeat share**: share of target-window purchases that are repeats.
- **Warm vs cold**: report separately. Cold customers score popularity by construction.
- **Counts**: number of evaluated (customer, `t`) pairs per fold and slice.

### 5.3 Uncertainty

`recommend.py` reports a naive standard error over (customer, `t`) rows. Those rows are not independent, since one customer appears at many `t`. Use a **customer-level bootstrap** (resample customers, keep all their rows) for any decision. Treat the naive SE as a rough guide only.

---

## 6. Prediction target and candidates

- **Unit**: a pair `(customer c, serve time t)`, with `t` weekly inside the fold.
- **History**: all purchases of `c` with `ts < t`.
- **Target**: `T(c, t) = { p : c buys p at ts ∈ [t, t + H) } \ owned_c(t)`, with `H = 28` days.
- **Candidates**: `C(t) = { p : some customer buys p at ts ∈ [t − W, t) } \ owned_c(t)`, with `W = 90` days.
- **Ranking**: score all candidates, return the top `K`.

Choosing `H` = 28 days matches a monthly replenishment cadence. If your natural cadence is different, change `H` before looking at results.

---

## 7. Implementation steps

1. **Validate the input.** Check the schema and types, nulls, unknown IDs, and rows dated after the export date. Count exact duplicates.
2. **Freeze the design.** Cutoffs, `H`, `W`, `K`, the candidate rule, and the metrics. Write them down with the date.
3. **Run `recommend.py` on validation folds.** Grid over `half_life ∈ {30, 60, 120}` and `W ∈ {30, 90, 180}` if you want. Keep the grid small. Pick on validation only.
4. **Run the leakage checks (§3.5).** Do this before the test run.
5. **Run the test fold once.** Report recall@10 and NDCG@10 with customer-level bootstrap CIs, warm and cold slices, coverage, ceiling, and repeat share.
6. **Compare to the floor.** The item-item baseline must beat popularity on warm customers, or the co-occurrence signal is not working.

---

## 8. When to try a more complex model

Set these thresholds **before** running the test fold. The numbers are starting points, not laws.

**Do not add complexity yet if any of these hold:**

- Item-item is within the fold-to-fold spread of popularity on warm customers. The signal is weak; more model will not create it.
- Recall@50 is close to recall@10. The problem is candidate generation or sparsity, not ranking, so a better ranker will not help much.
- The ceiling is low (for example under 60% of targets are reachable). Fix the candidate set or add catalog content first.
- The evaluation has fewer than about 5,000 warm (customer, `t`) rows per fold. A learned model will overfit.
- The gap between models is smaller than the customer-level bootstrap SE.

**A more complex model (implicit ALS, BPR, a sequential model, or a gradient-boosted ranker with features) is justified when all of these hold:**

- It beats the best baseline by at least about **5–10% relative** on both Recall@10 and NDCG@10 on validation **and** on test.
- The gain is larger than the fold-to-fold standard deviation, and positive in at least 3 of 4 folds.
- The gain holds on the **warm** slice and on the **discovery** target, not only on the most popular products.
- Coverage does not drop sharply (for example, below 70% of the baseline's coverage).
- The business value of the lift covers the extra latency, training cost, and maintenance.

If the complex model wins only on one fold, or only on the warm slice of one fold, treat that as noise.

Simpler improvements to try first, because they are cheap: tuning `half_life` and `W`, shrinkage (§4.4), a popularity blend, and a repurchase model for consumables (§4.1). If these close most of the gap, stop there.
