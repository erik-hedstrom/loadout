# Handling class imbalance in a fine-tuned text classifier

Status: plan written from first principles. No data was attached, so the sample file (`sample_data/labels_sample.csv`, 30 hand-written rows) is only a format example and its counts mean nothing. Bash was disabled in this session, so `experiment_harness.py` was **not executed**.

## 0. Assumptions (change these if wrong)

| # | Assumption | Why it matters |
|---|---|---|
| A1 | Multi-class (K ≈ 4–10), English, single label per text | Determines metrics and whether `sigmoid` vs `softmax` loss applies |
| A2 | Largest class ≈ 40–70% of data; smallest 0.5–3% | Sets how much weighting or oversampling can change things |
| A3 | Deployment class mix ≈ the training mix (the natural distribution) | If false, the whole evaluation design changes (see §4) |
| A4 | Missing a minority class costs more than a false alarm on it (e.g. an escalation class) | Decides whether recall or precision drives the choice |
| A5 | Model is a transformer fine-tuned with cross-entropy, one GPU, runs of ~1–3 h | Fixes the compute budget per run |
| A6 | Labels come from humans, with a single annotator for most rows | Label noise is the main confound; see §1.3 |

If A3 is false (e.g. you deliberately over-sample rare events in production), the decision flips toward post-hoc prior correction and away from training changes.

## 1. Audit before any experiment

### 1.1 Class counts and deployment mix
- Count per class in **train, validation, test, and a sample of production traffic**. The production mix is the number that matters.
- Report minimum class support in the test set. At 30 test examples, a recall estimate of 0.80 has a 95% Wilson interval of about ±0.15. You need ~100+ test examples per minority class to detect a 5-point recall change.

### 1.2 Duplicates and near-duplicates (leakage)
- Exact and near-duplicate (MinHash / embedding cosine > 0.95) rate, **per class**. In `labels_sample.csv`, `g001` appears twice (one flagged `dup`). Real data will have many more.
- Define a `group_id` (same customer, ticket thread, template, source). Split **by group**, not by row. A random row split lets near-copies leak from train to validation and inflates minority scores, which is the most likely way the minority numbers look better than they are.

### 1.3 Label quality, per class
- Double-annotate a random 200 rows **plus every minority row you can afford**. Compute Cohen's κ (or Krippendorff's α) per class, not just overall.
- Run out-of-fold confident-learning (e.g. cleanlab) on the training set and list the rows flagged as likely mislabeled, grouped by class.
- Expected finding to check: minority classes often have *lower* agreement, because the boundary with the majority class is fuzzy (e.g. "escalation" vs. "bug" for angry messages). If κ for a minority class is below ~0.6, **fix the labels before touching the training procedure.**

Why this matters: weighting and oversampling both increase the influence of minority examples. If a minority label is wrong 25% of the time, those methods teach the model that noise, and they make the noise more confident.

### 1.4 Current per-class performance
- Train the unmodified baseline (§3, arm B0) and report per-class precision, recall, F1, support, and the confusion matrix. This tells you whether the problem is recall on one class, confusion between two classes, or both.

## 2. The options, compared

| Option | How it changes training | How it can help | Compute cost | Labeling cost | Main risks |
|---|---|---|---|---|---|
| **Do nothing (B0)** | none | Baseline. Often fine if minority recall is acceptable | none | none | Majority-biased decision boundary |
| **Post-hoc prior / threshold adjustment** | none; adjust decision rule on validation set | Trades precision for recall at the operating point; cheapest option; works on a trained model | ~0 | none (needs val set) | Only shifts the decision rule; cannot create minority features the model never learned; tune on val only |
| **Class-weighted loss** (weight w_c ∝ (n_c)^-α, α ∈ {0.5, 1}) | Multiplies each example's loss by w_c | Changes the gradient balance without changing the data; gradient mass per class is controlled by α | ~0 extra | none | Large weights (α=1 with 1% minority ≈ 100× weight) give high-variance gradients and unstable fine-tuning; weights amplify label noise in minority rows; changes the fitted probabilities (§5) |
| **Oversampling by duplication** (resample minority with replacement, to a target ratio) | Same data repeated more often per epoch | Equivalent to weighting in expectation, but with a different variance profile | Epoch/step count grows unless you hold steps fixed | none | **Duplicated examples are not new information.** The model can memorize the repeated minority examples; train loss drops while validation minority recall does not improve. Also duplicates leak across a random split (§1.2) |
| **Oversampling with augmentation** (paraphrase, back-translation, synonym swap on minority texts) | Adds new (synthetic) texts of minority classes | Gives more varied minority inputs than duplication | Generation cost + larger dataset | Needs QA on generated texts (sample 100 and label) | Generated text can drift from the real distribution or carry the generator's own biases; if the augmented examples are near-copies of originals, it is duplication with extra steps; synthetic data sits on the same side of any leak as its source, so augment only after the group split |
| **Collect more independent minority examples** | Adds new information | The only option that addresses the lack of minority *diversity*. Gains are usually largest for the smallest classes | Data collection + annotation | **Highest.** Needs sampling strategy to find rare cases (e.g. active learning or keyword/embedding search on unlabeled logs) | Slow; a new batch can carry new sampling bias (e.g. the search query is biased toward one subtype). Label quality may drop unless annotators are retrained on the minority boundary |
| **Fix or relabel existing minority data** | Corrects wrong targets | Often the highest-value change if §1.3 finds errors | Relabel time | Moderate | Relabeling by a model that you then train on is circular; relabel by humans |

Key distinction (keep it in mind when reading results):
- **Collecting independent examples** adds information about the minority class: new wording, new users, new subtypes.
- **Resampling existing examples** (duplication, or weighting, which is duplication in expectation) changes how the existing information is used. It cannot make the model learn something the examples don't show. It can only make the model fit the existing minority examples more strongly, including their noise.

Rule of thumb: if the learning curve for the minority class is flat when you train on half the minority data, more data will not help much and you should look at labels or the decision rule. If it is still rising steeply, collect.

## 3. Experiment design

### 3.1 Splits (fixed, once)
- Create **one** group-stratified split: train / validation / test. Stratify by class and group so the classes are represented in each split.
- Test: held out, touched once at the end. Validation: used for early stopping, LR and weight tuning, and threshold/calibration fitting. Never for reporting.
- Dedupe and group-split **before** any resampling or augmentation. Oversampling and augmentation apply to the training split only.
- Keep the test set at the **deployment mix**. If you also want to see balanced behavior, report it as a separate metric, not as a second test set.

### 3.2 Arms (same splits, same architecture, same tokenizer)

| Arm | Training change | Notes |
|---|---|---|
| B0 | none | baseline |
| B0+T | B0 model, post-hoc threshold/prior adjustment fitted on validation | zero training cost |
| L | B0 training data with minority labels cleaned per §1.3 | only if §1.3 found issues; compare to B0 on the same cleaned test set **only if** test labels were also cleaned by the same rule (otherwise you measure a different task) |
| W-0.5 | class-weighted CE, w_c ∝ n_c^-0.5, normalized to mean 1 | tempered weights |
| W-1.0 | class-weighted CE, w_c ∝ n_c^-1 | full inverse frequency |
| S-0.5 | oversampling with sampling probability ∝ n_c^0.5 | duplication |
| S-1.0 | oversampling to balanced classes | duplication, strongest |
| A | S-0.5 plus augmentation of minority texts, augmentation applied to train split only | only if collection is not feasible |

Do not run every arm if the budget is tight. The priority is B0, B0+T, W-0.5, S-0.5, and the collection learning curve (§3.5).

### 3.3 Equal training budget
- Fix the **number of optimizer steps** (not epochs). Oversampling with the same epoch count gives the minority classes more steps and the run is not comparable.
- Fix batch size, maximum sequence length, scheduler, and warmup across arms.
- Give each arm the same LR grid (e.g. 3 values) and select the LR by validation **macro-F1 per arm**. Report the grid so nobody says one arm was tuned harder.
- Early stopping on validation loss is also a budget decision. Use the same rule in every arm, and choose the metric before looking at results.

### 3.4 Repeated runs
- At least **3 training seeds per arm** (5 if the minority recall differences are under ~3 points). Same data splits; vary only the training seed.
- Compare arms with **paired** differences across seeds, and report mean ± SD plus a bootstrap CI over the test set.
- If a seed diverges (weights 1.0 with a high LR is the usual case), report it. Do not drop it silently.

### 3.5 Collection learning curve (the question "collect more?" needs an answer to)
- Train B0 on 25%, 50%, 75%, 100% of the **minority** examples, keeping the majority fixed. Use the same budget and seeds.
- Plot minority recall and macro-F1 against minority count. Slope at the end of the curve is your evidence for collecting. A flat curve says more examples of the same kind won't help.

### 3.6 Metrics

Primary:
- **Macro-F1** as the single aggregate. It gives each class equal weight, which fits minority-class concerns. It is blind to the cost structure, though.
- If the costs are unequal (A4), report **expected cost** using the cost matrix: sum over (true, predicted) of P(true, predicted) × cost[true, predicted]. Agree the cost matrix with the people who own the consequences before running anything.

Per class (required):
- Precision, recall, F1, support, with a 95% CI on recall (Wilson) for minority classes.
- Confusion matrix (raw counts and row-normalized).

Secondary:
- Minority-class PR-AUC (one-vs-rest). It is threshold-free and useful when comparing arms before choosing an operating point.
- Accuracy and balanced accuracy, reported only so they can be shown to mislead. Accuracy on a 2% minority class can look fine while recall is 0.

Operating point: pick the decision threshold on **validation** for the chosen arm, then report test precision/recall at that point. Comparing arms at their own val-chosen thresholds is fair; comparing them at a single hand-picked threshold is not.

### 3.7 Calibration (matters only if you use the probabilities)
Ask first: does the system use the probability (ranking, routing by confidence, a human-review queue, a cost threshold) or only the argmax label? Calibration only matters in the first case.

If it matters:
- Report ECE (15 bins, and a classwise ECE for minority classes), Brier score, and a reliability diagram per class, on the **test** set at the deployment mix.
- Weighting and oversampling both shift predicted probabilities toward minority classes. For inverse-frequency weights, the shift can be undone analytically: p'(y|x) ∝ p(y|x) / w_y. Oversampling does not have a clean inverse because the duplicated examples also change what the model memorizes, so fit a correction on validation instead (temperature scaling, or a prior correction fitted on validation).
- If you use the probability, add a recalibration step to every arm. Compare calibrated arms only.

## 4. Deployment representativeness

- Confirm the test set matches **production** class proportions. If you sample a test set to balance classes for labeling, reweight the metrics back to the deployment mix using known sampling weights, and report that.
- Check that the test set is drawn from the same time window and sources as production. A minority class that has changed since training is a distribution-shift problem, not an imbalance problem.

## 5. Prioritized plan

Work in this order. Stop early if an earlier step answers the question.

1. **Audit (1–2 days, mostly human time).** §1.1–1.4: counts, duplicates, group split, κ per class, confident-learning review, baseline per-class report.
2. **Zero-cost moves (hours).** B0+T: fit a threshold or prior correction on validation. If this gives an acceptable operating point, stop here.
3. **Label fix (1–2 days).** Relabel the flagged minority rows, re-run B0 on the cleaned train set, and compare on the original test set. Only if §1.3 found real problems.
4. **Weighting (3 seeds, W-0.5 and W-1.0 at a fixed step budget).** About one training run per seed. If W-0.5 helps and W-1.0 is unstable, you're done with weighting.
5. **Oversampling (3 seeds, S-0.5 and S-1.0).** Compare to the weighting result at the same steps. If it's no better than W-0.5, skip it; it only adds memorization risk.
6. **Learning curve (§3.5).** Decide whether collection is worth the cost.
7. **Collection** (if §3.5 is steep). Use active learning or a targeted search over unlabeled logs to find minority examples the current model gets wrong or is unsure about. Collect a batch, relabel with double annotation, re-run the best arm with the same budget.
8. **Augmentation** (only if collection is blocked). Generate, QA-sample 100 items, and check that group split and dedup still hold.

Estimated compute: arms 1–6 are about 15–20 training runs at ~1–3 h each. Plan on 2–3 days of GPU time before any collection.

## 6. Criteria for choosing

Choose the simplest option that meets the target on the test set at the deployment mix:

- **Target met by B0+T:** ship the threshold change. No retraining.
- **Failures are mostly boundary confusion between two classes, and labels are noisy (κ < 0.6):** fix the labels. Do not weight or oversample noisy minority data.
- **Minority recall is low, labels are clean, and W-0.5 gives a clear paired gain over B0 across seeds:** use weighting. Prefer it over oversampling because it doesn't duplicate data or add memorization risk.
- **W-0.5 is unstable (high seed variance) or W-1.0 is required to hit the target:** the data is missing minority diversity. Collect.
- **Oversampling beats weighting only at the cost of a larger train-set fit gap or a worse validation loss:** prefer weighting.
- **Learning curve (§3.5) is steep at 100% of minority data:** collect. Flat: do not collect; the problem is the labels or the decision rule.
- **Probabilities are used downstream:** whatever arm wins, add calibration and report it. Do not ship weights without a recalibration step.

Reject an arm if its gain is smaller than seed-to-seed variation on the test set, even if the point estimate is higher.

## 7. When better labels or more minority examples beat changing the training procedure

- **Better labels win** when §1.3 shows minority κ < 0.6, or when confident-learning flags a large fraction of minority rows. Any reweighting of wrong labels is a loss.
- **More minority examples win** when the learning curve is steep, when errors cluster on sub-types absent from training (inspect misclassified test examples by hand, not just by count), or when minority classes have fewer than ~200 training examples and the weighted arms are unstable.
- **Training procedure wins** when labels are clean, the minority class has enough examples, the learning curve is flat, and the issue is only the decision boundary. Post-hoc threshold or weighting is usually enough here.

## 8. Risks summary

- **Overfitting duplicated examples:** train loss falls, minority validation recall stalls. Watch the minority recall curve over steps, not only loss.
- **Emphasizing noisy minority labels:** weighting or oversampling increases the cost of each mislabeled minority example. Fix §1.3 first.
- **Leakage through duplicates across the split:** inflates minority metrics. Group split before any resampling.
- **Test set too small:** minority differences look like noise. Check CIs before claiming a gain.
- **Choosing the threshold on test:** inflates results. Choose on validation.
- **Changing the cost structure after seeing results:** decide A4 before the experiment.

## 9. Files in this folder

- `imbalance_experiment_plan.md`: this document.
- `sample_data/labels_sample.csv`: 30 synthetic rows in the expected format (`text,label,annotator,group_id,note`). Illustrative only; contains one deliberate duplicate group (`g001`).
- `experiment_harness.py`: splitting, weighting, oversampling, metrics, and calibration helpers, with a runnable sklearn baseline for checking the protocol. **Not executed**; see the header for what to check first.
