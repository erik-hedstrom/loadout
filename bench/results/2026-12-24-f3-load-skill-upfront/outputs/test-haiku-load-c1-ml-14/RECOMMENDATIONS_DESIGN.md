# Purchase-based recommendations: baseline and leakage-safe evaluation

## 0. Contents and status

| File | Purpose |
|---|---|
| `RECOMMENDATIONS_DESIGN.md` | This proposal |
| `baseline.py` | Popularity and item-co-occurrence baselines, plus a time-correct evaluator. Standard library only. |
| `data/purchases_sample.csv` | Synthetic sample: 24 customers, 12 products, about 170 purchases, Jan–Aug 2026 |
| `data/products_sample.csv` | Synthetic catalog with `listed_at` and `discontinued_at` (P11 launches mid-period, P12 is discontinued before validation) |

The sample is for smoke-testing the pipeline only. Its metrics are not meaningful.

**Status:** I could not execute code in this session because the shell was unavailable. `baseline.py` has been checked by reading only. Run it first:

```
python baseline.py --purchases data/purchases_sample.csv --products data/products_sample.csv --val-start 2026-05-04 --test-start 2026-07-01 --end 2026-09-01
```

If it runs, it prints a leakage check and, for each period, mode, and method, NDCG@10, recall@10, hit@10, and the candidate ceiling, with customer-level bootstrap intervals.

## 1. Assumptions

1. **Schema.** Purchases have `customer_id`, `product_id`, and `purchased_at` (event time, one timezone, assumed UTC). One row per line item; quantity is ignored.
2. **Ingestion time.** If rows can arrive late, there is also an `ingested_at`. History eligibility should use it (see §4).
3. **Purchase means completed sale.** Refunds are either excluded or have their own timestamp.
4. **Catalog history.** Each product has `listed_at` and `discontinued_at` as an as-of history, not just a current status flag. If only current status is available, fix that before trusting any offline number.
5. **Implicit feedback only.** There are no impressions or clicks, so we don't know what customers were shown. Offline metrics measure agreement with purchases, not causal lift.
6. **Output.** Top K = 10 per customer, refreshed weekly, with any catalog product eligible.
7. **Success window.** A recommendation counts as useful if the product is bought within H = 28 days.
8. **Scale.** Assumed up to about 10⁷ purchases and 10⁵–10⁶ products. The baseline works at that scale with sparse storage and capped basket sizes (see §8).

## 2. The baseline

Two stages. The first is the floor; the second is the baseline any model must beat.

**(a) Popularity.** `score(p) = number of distinct customers who bought p in the 90 days before t`.

**(b) Item co-occurrence with popularity fallback (primary baseline).**

- *Fit (on data before the training cutoff):* for products a ≠ b, `cooc(a,b)` is the number of customers who have bought both. `n(a)` is the number of distinct buyers of a. Similarity is `sim(a,b) = cooc(a,b) / sqrt(n(a) · n(b))`.
- *Serve (at anchor t, using only purchases before t):* the seeds are the customer's `RECENT_N = 5` most recently bought distinct products. `score(b) = Σ_{a ∈ seeds} sim(a,b)` over the available candidates b.
- *Rank:* sort by score, then by popularity to break ties. Products with zero score are therefore ranked by popularity automatically. So cold customers and products with no co-purchase links degrade gracefully to popularity.

**Why this baseline.** It is about 50 lines, explainable ("customers who bought your recent products also bought this"), has no hyperparameters beyond the seed count and the time window, and is a strong reference on purchase data. A model that cannot beat it on a clean split is not worth the complexity.

## 3. Time model and splits

**Period and anchor definitions.**

- A period is `[start, end)`.
- Anchors are weekly times `t` in the period with `t + H ≤ end`. This keeps every label fully inside its own period, so validation labels never reach into test data.
- The co-occurrence model for a period is fit only on purchases with timestamp `< start`.

**Splits (strictly chronological, no shuffling):**

| Split | Model fit data | Anchors | Use |
|---|---|---|---|
| Train | purchases `< T_val` | — | Learns co-occurrence and owner counts |
| Validation `[T_val, T_test)` | purchases `< T_val` | `t ∈ [T_val, T_test − H]` | Chooses window, seed count, K-related options |
| Test `[T_test, T_end)` | purchases `< T_test` (includes all validation-period purchases, which are past by then) | `t ∈ [T_test, T_end − H]` | Touched once per locked configuration |

Sample dates: `T_val = 2026-05-04`, `T_test = 2026-07-01`, `T_end = 2026-09-01`, H = 28 days. That gives 5 validation anchors and 5 test anchors.

**What is available at anchor t:**

| Information | Available at t? |
|---|---|
| Any customer's purchases with timestamp `< t` (the recommender's history) | Yes |
| Co-occurrence model | Yes, but fit on data before the period start (see staleness note below) |
| Catalog status as of t (listed, not yet discontinued) | Yes |
| Purchases in `[t, t + H)` | No. These are targets only. |
| Anything at or after `t + H` | Never |

**Staleness.** Fitting once per period means later anchors use a model that is up to a period old. That is conservative. In production, refit weekly with cutoff `t − retrain_lag`, and simulate that lag in evaluation once data volume allows.

**Stability.** Use rolling origin with three folds, for example four-week test windows, with earlier windows used for choices. Report the spread across folds, not only one test number.

## 4. Leakage controls

### Preprocessing
- Every filter, count, vocabulary, normalizer, or threshold (for example "drop products with fewer than 5 buyers") is computed from data before the cutoff only.
- Do not use whole-dataset features: lifetime totals, "bestseller" tags computed later, or final category labels.
- Deduplication and sessionization use timestamps only, not information from later orders.
- Convert to UTC once. The boundary is strict: a purchase at exactly `t` is a target, not history.
- Late-arriving data: use `ingested_at` to decide what counted as known at `t`. If it is missing, exclude rows within a safety lag (for example 24 hours) before `t`.

### Product availability
- Candidate pool at `t` = products with `listed_at ≤ t` and not discontinued at or before `t`.
- Do not filter candidates using current status flags, which contain future information.
- A target product that is unavailable at `t` (for example discontinued during the horizon) stays in the target, because the customer did buy it. It lowers the **candidate ceiling** (§6), which tells you how much ranking can't reach.

### Customer history
- Only events `< t`. Using a customer's own future purchases in "recent" features is the most common leak.
- Choose evaluation customers using pre-`t` activity only. Don't condition on whether they buy in the horizon. The target definition is the only place the future appears.
- Report cold and warm customers separately.

### Tests (run in CI)
1. **Future-perturbation test.** `leak_check` in `baseline.py` removes all purchases at or after `t` and checks that recommendations are unchanged. It runs automatically on the first anchor of each period.
2. **In-code assertion.** `recommend` asserts that every history row used is before `t`.
3. **Availability test.** A product discontinued at date D must be absent from candidates for `t ≥ D` and present for `t < D`.
4. **Model-cutoff test.** The model fit for a period must not depend on rows at or after the period start. The current script enforces this by stopping at `cutoff`. Add a test that changing rows after the cutoff leaves the model unchanged.

Note that `leak_check` tests the recommendation path, not the model fit. Test 4 covers the model.

## 5. Repeat purchases, new customers, and new products

### Repeat purchases
- **Target:** distinct products bought in the horizon. A product bought three times counts once.
- **Two modes are evaluated:**
  - `all`: repeats allowed. Owned products can be recommended and count as targets.
  - `new`: owned products are removed from both candidates and targets (discovery).
- **Decide the primary mode before looking at test.** I suggest `all` as primary for a consumables-heavy shop (beans, filters, tablets), and `new` for discovery surfaces.
- **Production policy:** allow repeats for consumables. Exclude owned durables (grinder, mug, kit) after the first purchase. This is a category flag, not a model decision.
- **Later (model stage):** add repeat timing, such as days since last purchase compared with the customer's median inter-purchase gap.

### New customers (cold start)
- A customer with no purchases before `t` has no seeds, so their scores are all zero and they receive popularity. Their metrics are reported separately as `cold`.
- Customers with one purchase already get co-occurrence recommendations from that single seed.
- If the segment is known (channel, region, first product), use popularity within that segment.

### New products
- A product with no pre-cutoff buyers has zero co-occurrence and zero popularity. It never reaches the top K until it is bought, so launches are invisible to this baseline. The mid-period product P11 in the sample shows this.
- Production options:
  - (a) Category-based seeding: borrow similarity from products in the same category.
  - (b) Launch slot: reserve one slot for products listed in the last 30 days, shown to customers who bought the category.
- Evaluate new-product launches as a segment: targets whose products were listed within the last 30 days of `t`. The candidate ceiling shows how many such targets are unreachable.

## 6. Target, candidates, and metrics

**Unit of evaluation:** a (customer, anchor) pair.

- **Target** `R(c,t)` = distinct products bought by c in `[t, t + H)`. In `new` mode, remove products bought before `t`.
- **Candidates** `C(t)` = catalog products available at `t`. In `new` mode, remove products owned before `t`.
- **Prediction:** top-K from `C(t)`.
- **Excluded:** pairs with empty `R(c,t)`. They cannot score recall. Report how many are excluded and their share. Because they are still real customers, track a separate purchase-rate metric in production.

**Metrics (small set):**

| Metric | Role | Definition |
|---|---|---|
| **NDCG@10** | Primary | Ranking quality, rewarding bought products near the top |
| **Recall@10** | Secondary | Share of `R(c,t)` recovered in the top 10 |
| **Hit@10** | Secondary, for readability | Share of pairs with at least one hit |
| **Candidate ceiling** | Diagnostic, not a model score | Share of `R(c,t)` inside `C(t)`. Upper bound on any ranker. |

**Reporting:**
- Segment by all, warm, cold, and new-product targets.
- Customer-level bootstrap 95% intervals (`baseline.py` does this).
- For comparisons, use paired differences on the same (customer, anchor) rows. A change is real only if its paired interval excludes zero.
- Avoid AUC over all candidates (dominated by negatives) and accuracy.

## 7. Implementation steps

1. **Data contract.** Check IDs are non-null, timestamps parse, timezones are consistent, duplicates are understood, and purchase times are not before listing dates (flag these rows).
2. **Catalog as-of table.** If `listed_at` and `discontinued_at` history is missing, stop and build it.
3. **Lock the configuration.** Choose `T_val`, `T_test`, `T_end`, H, weekly anchors, and the primary mode. Commit this before looking at test results.
4. **Validation.** Run `baseline.py` on validation only. Choose the popularity window (30, 90, or 180 days), `RECENT_N` (3, 5, or 10), and the similarity normalization among a few options.
5. **Test.** Run once with the locked configuration. Then run the rolling folds for stability.
6. **Shared code path.** Use the same feature-building code for evaluation and serving to avoid training-serving skew.
7. **Comparisons.** Add paired bootstrap differences against popularity and against the current production system. Save results to a file.
8. **Ship.** Weekly batch writes top-K per customer. Monitor the hit rate on the following week's purchases, which is an approximate online check.

## 8. Scale notes for the baseline

- Co-occurrence pairs grow with the square of basket size. Cap each customer's basket (for example to the 50 most recent distinct products) before building pairs, and document it.
- Store `cooc` as a sparse matrix or a top-N list per product (for example 200 neighbors), not a full dictionary.
- Popularity should be precomputed per day, not scanned per anchor, as `baseline.py` does.

## 9. When to try a more complex model

### Fix these first (a better model cannot help)
- **Candidate ceiling below roughly 0.5** for the target mode. Targets outside the candidate pool are unreachable. Fix candidate generation: new products, category fallback, consumables.
- **Co-occurrence not better than popularity** beyond the interval. Purchases may contain little personal signal. Gather more data or features before modeling.
- **Warm customers worse than popularity.** The personal signal is probably broken. Debug the pipeline.

### Evidence that justifies a more complex model (all should hold)
1. **Baseline beats popularity.** Paired interval for NDCG@10 (co-occurrence minus popularity) excludes zero on validation and on test.
2. **Headroom.** The candidate ceiling is high, but NDCG@10 divided by the ceiling is well below 1. Ranking, not candidates, is the bottleneck.
3. **Clear margin.** The candidate model beats co-occurrence by at least about 5% relative NDCG@10 on validation, and its paired interval excludes zero on validation and on at least two of three rolling test folds.
4. **Not just the head.** Warm, cold, and new-product segments are no worse than the baseline. Gains are not concentrated in the top 100 products. The gain survives the leakage tests and a production-like refit lag.
5. **Enough data.** Roughly 10k or more customers with at least three purchases and roughly 1k or more products with at least 20 buyers. Below that, matrix factorization or gradient-boosted rankers usually overfit and the baseline wins.
6. **Operational fit.** Latency and retraining cost are within budget. If an A/B test is possible, its direction matches the offline result.

The thresholds are starting points for calibration, not guarantees. Choose them before the comparison.

### Next models, in order
1. Tuned co-occurrence: time decay, category fallback, and basket caps.
2. Implicit-feedback matrix factorization (ALS or BPR) on the customer-by-product matrix, trained on data before each cutoff.
3. A gradient-boosted ranker over candidates. Features: baseline scores, recency, repeat gap, product age, and category affinity. Train on anchors using the same leakage rules.

Only consider sequence neural models if step 3 is clearly limited by sequence signal.
