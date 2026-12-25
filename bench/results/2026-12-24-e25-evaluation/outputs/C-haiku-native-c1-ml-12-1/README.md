# Imbalanced text classification: weighting vs. oversampling vs. more data

Deliverables in this folder:

| File | What it is |
|---|---|
| `README.md` | This memo: assumptions, option comparison, experiment design, plan, decision criteria |
| `experiment/make_sample_data.py` | Makes a synthetic imbalanced, noisy, duplicated dataset (stand-in for your data) |
| `experiment/run_experiment.py` | Runs the fair comparison and writes `results/*.csv` |

**Status:** No data was attached, so I used synthetic data. I also could not execute anything in this session (the shell tool was disabled). The scripts were checked by reading, not by running. Run them once before relying on them (see "How to run"). No results are reported here, because none exist yet.

---

## 1. Assumptions (change these to match your project)

1. **Task:** single-label text classification, 5 classes: `billing`, `technical`, `account`, `cancel_request`, `safety_report`. `safety_report` is the rare, high-cost class.
2. **Deployment mix (assumed):** 52 / 24 / 14 / 6 / 4 %. Replace with the measured share from 30–90 days of live traffic.
3. **Costs (assumed):** missing a `safety_report` costs 50 units; missing a `cancel_request` costs 5; every other error costs 1; a false alarm into the safety queue costs 2. Agree the real numbers with the people who own the queues.
4. **Labels:** human-assigned, with noise. The assumed rate is around 2–3% for majority classes and about 12% for `safety_report`. This is the part I'm least sure of, and it matters most (see §5).
5. **Data source:** logged messages. Some messages are copy-paste duplicates, and several messages come from the same customer or thread. A real `group_id` column (customer, thread, or document) is required. If you don't have one, don't fall back to the row id: that leaks near-duplicates across splits.
6. **Baseline model:** TF-IDF (1–2 grams) with multinomial logistic regression. This is cheap enough to run many repeats. If your production model is a transformer, the ranking of options usually carries over, but the magnitudes change, and the weighted-loss step should be re-tuned.
7. **Scale:** I assumed about 20k labeled rows. The minority classes then have about 800 (safety) and about 1,200 (cancel) examples. If yours are in the low hundreds, the variance across folds will be large, and the "collect more data" option moves up the list.
8. **Accuracy is not the target.** Per-class recall and precision for the rare classes, and expected cost, are.

---

## 2. Diagnostics to run on your real data first

These come before any training change. The script's `diagnostics()` prints the first few items.

- **Class counts per split** and the share of each class against the deployment mix. If the training pool doesn't match deployment, a prior correction is needed (see §6).
- **Duplicates:** exact and normalized (lowercase, whitespace-collapsed) duplicate counts, and how many texts appear in more than one class. Cross-split duplicates are the leakage risk.
- **Group overlap:** confirm no `group_id` spans train and test. This is enforced by construction in the script.
- **Label quality:** pull about 150–200 items per minority class and have a second annotator label them blind. Report per-class agreement and the confusion pairs (for example `billing` vs `cancel_request`). If minority-class agreement is below roughly 0.85, fix the labels first.
- **Baseline per-class precision and recall** on a group-aware split, plus a reliability plot. Get these before any change, so you have something to compare against.
- **Cost matrix and deployment mix** from the people who own the queues and the logs.

---

## 3. Option comparison

Each option is judged on what it changes. The table shows whether it adds information or only moves the decision boundary.

| Option | What it changes | How it could help | Compute cost | Labeling cost | Main risks | Verdict for this situation |
|---|---|---|---|---|---|---|
| **Class-weighted loss** (training only) | The loss gives each minority row a larger weight, so the gradient and boundary move toward the minority | Cheap way to raise minority recall without new data; needs no extra rows | About zero extra; same epochs | None | Probabilities are pushed toward the minority, so they are miscalibrated. Large weights (about 12× for `safety_report`) make training noisy and amplify label noise. | **Try first.** Cap or soften the weights (for example, weights proportional to count^-0.5) if precision collapses. |
| **Oversampling by duplication** (training only) | Repeats minority rows so the minority appears more often per epoch | For a convex linear model, it is essentially equivalent to weighting (see §4). It can matter more for minibatch or neural training, where batches see the minority more often. | More rows, so longer epochs and fits. With the 25%-of-largest target and the assumed mix, this adds roughly 16% more rows. | None | Memorization of repeated texts. If duplication happens **before** the split, the copies leak into validation and the scores look much better than they are. Adds no new information. | **Use as a comparison arm**, not as the default. Only do it after the split, and only if weighting is unstable. |
| **Collect independent minority examples** | Adds new, independent minority texts | The only option that adds information about the minority class's real variation. Reduces variance and helps with vocabulary and phrasing the model has never seen. | Same training cost, plus more data | **High.** Finding rare cases means searching or active learning over unlabeled logs, then annotating. | Sampling bias if all new examples come from one source or time window. New labels bring new noise. Must keep the group split. | **Do it if** label audit is clean and the minority learning curve still slopes up (see §7). |
| **Fix or audit minority labels** | Removes noise from the minority labels | Noise in the rare class is amplified by weighting and hurts precision and recall the most. Often gives more per hour than anything else. | Low | Moderate: double-label a subset | Changing labels changes the evaluation target, so the baseline must be re-measured after relabeling. | **Do first.** |
| **Deployment-prior correction and cost-aware decisions** (post-hoc) | Rescales probabilities from the trained prior to the deployment prior, then picks the decision with the lowest expected cost | Fixes the probability shift from weighting or oversampling. Lets the cost matrix, not a fixed 0.5 threshold, set decisions. | About zero | Small: needs the deployment mix and cost matrix | Assumes label-conditional features are stable (label shift). Cost values are guesses until stakeholders confirm them. | **Add after the training choice.** The script reports it as `pc` at no extra training cost. |
| Undersampling the majority | Drops majority rows | Cheap, and similar in effect to weighting | Less compute | None | Throws away information; with 20k rows this is rarely worth it | Not recommended here |

---

## 4. Weighting vs. oversampling: what is actually different

- For logistic regression with L2 regularization, repeating a row k times gives the same objective as giving that row weight k. So with a linear model, the two options produce the same optimum. The difference is in the run-time cost and the handling of the regularization.
- They diverge in three places:
  1. **Minibatch and neural training:** duplicates land in different batches; weights produce gradient spikes. Oversampling is often smoother, but it overfits faster.
  2. **Early stopping and validation:** if duplicates are created before the split or before early stopping, the validation set contains copies of training rows.
  3. **Extreme factors:** a 12× weight on a few hundred rows can dominate the loss and make it sensitive to a few mislabeled examples.
- In both cases, **duplicated minority examples are not new evidence.** They raise the importance of the examples already seen. If the model cannot separate `safety_report` from `account` on new text, repeating the old examples won't change that.

**Independent examples vs. resampling existing ones:** an independent example is a new, unseen text from the minority distribution. It reduces estimation error for the class-conditional distribution. A resampled or reweighted example changes only the effective prior and the decision boundary. Resampling can make the boundary look better on the training data while leaving the underlying discrimination unchanged.

---

## 5. Label quality and noisy minority labels

- Weighting and oversampling both **amplify whatever the minority labels contain.** With 12% noise in `safety_report`, about 1 in 8 minority rows is a majority-class message wearing a minority label. Weighting that class by 12× teaches the model to flag ordinary messages as safety reports, which costs 2 per false alarm and erodes trust in the queue.
- Noise in *majority* labels that look like minority texts costs precision. Noise in *minority* labels that look like majority texts costs recall, and the weighted model partly recovers from that only by over-predicting the minority.
- Practical rule: if the minority label audit finds more than about 5–10% error, relabeling beats any training change. This threshold is a rule of thumb, not a result. Check it against your own audit.

---

## 6. Calibration and the cost of mistakes

- **Calibration matters if** probabilities feed a threshold, a queue priority, a review budget, or the cost-aware decision rule. It matters little if you only use argmax for routing.
- Weighting and oversampling shift probabilities toward the minority. Deployment-prior correction undoes that shift analytically: `p'_c ∝ p_c · π_deploy(c) / q_trained(c)`. It assumes label shift only.
- Argmax treats all errors as equal. The script also reports the **expected-cost-minimizing decision**, which chooses the class `argmin_j Σ_i p_i · COST[i, j]`. It only works if the probabilities are calibrated, which is why calibration and the cost matrix go together.
- Metrics that capture this: **ECE** (top-label, weighted to deployment shares), **Brier**, and **deployment-weighted log loss** (used to pick C).

---

## 7. Experiment design

### What the script does (`experiment/run_experiment.py`)

- **Arms:** `none`, `weighted`, `oversample`, and `none_half` (the same model trained on 50% of the training rows). Each arm is reported raw and with prior correction (`pc`).
- **Outer split:** `StratifiedGroupKFold(5)`, shuffled, repeated for 3 seeds (15 folds). No `group_id` crosses train and test.
- **Exact-duplicate guard:** test rows whose normalized text also appears in training are dropped. The count is kept in `dropped_test_dupes`.
- **Inner split:** an 80/20 group-aware split of the outer training fold. Each arm fits one model per C in `{0.3, 1, 3}` on the inner-train part and picks C by deployment-weighted log loss on the inner-val part. The outer test fold is never used for a choice.
- **Fair budget:** the same TF-IDF settings (vocabulary fit on original rows, never on duplicates), the same model family and solver, the same C grid, and three fits per arm per fold. The one thing that differs is the training data each arm sees. Training-row counts and fit time are reported, so the extra cost of oversampling is visible.
- **Evaluation:** test rows are weighted so that class shares match the deployment mix. This is what the business experiences. The raw test-set mix is not used.
- **Metrics:** per-class precision, recall, F1, and PR-AUC; macro-F1 and macro PR-AUC (equal weight per class); deployment-weighted log loss, Brier, ECE; expected cost per 1,000 messages under both argmax and cost-min decisions.
- **Comparisons:** paired differences against `none`/`raw` per fold, with 95% intervals (optimistic, because folds from repeated seeds share data).
- **Test-set discipline:** the outer test folds are for comparison only. Keep one final holdout that no experiment has touched, and use it once to confirm the winner (see the plan, step 6).

### Results table (to be filled after running)

| Arm | Variant | Macro-F1 | Recall: safety | Precision: safety | ECE | Cost/1k (cost-min) | Train rows | Fit time |
|---|---|---|---|---|---|---|---|---|
| none | raw | | | | | | | |
| none | pc | | | | | | | |
| weighted | raw | | | | | | | |
| weighted | pc | | | | | | | |
| oversample | raw | | | | | | | |
| oversample | pc | | | | | | | |
| none_half | raw | | | | | | | |

Read the table as follows: the gap between `none` and `none_half` estimates how much more data helps. If it is small, more examples of the same type won't change much.

---

## 8. Prioritized experiment plan

1. **Audit (days, no training change).** Run the diagnostics in §2. Blind double-label about 150–200 items per minority class. Measure the baseline per-class P/R and calibration on a group-aware split. Confirm the deployment mix and the cost matrix with stakeholders.
2. **Relabel if needed.** If the minority audit shows more than about 5–10% error, fix the guidelines and relabel. Re-measure the baseline afterwards.
3. **Run the 3-arm comparison** (`run_experiment.py`, 3 seeds). On a CPU this takes minutes for about 20k rows. Look at minority recall and precision, expected cost, and calibration together, not macro-F1 alone.
4. **Choose the training procedure** using the criteria in §9. Start with weighting, and only move to oversampling if weighting is unstable.
5. **Add decision and calibration steps**: prior correction (`pc`) and cost-min decisions. Check the reliability plot. If the probabilities still don't match, consider temperature scaling fitted on a deployment-weighted holdout (not yet implemented here).
6. **Confirm on the untouched holdout**, once. Then monitor in production: sample a few hundred live predictions per month for blind relabeling, and track per-class recall.
7. **Collect minority data only if** the minority learning curve still rises (from `none_half` to `none`) after steps 1–5. Use active learning or uncertainty sampling over unlabeled logs to pick candidates, aiming for independent examples across sources and time windows. Retrain and compare with the same protocol.

---

## 9. Criteria for choosing an approach

| If you see... | Then... |
|---|---|
| Minority labels fail the audit (agreement below about 0.85, or noise above about 5–10%) | Fix the labels before anything else. |
| Minority recall is low, and the learning curve is flat (`none` ≈ `none_half`) | More of the same data won't help. Change the features or model, or collect *different* examples. |
| Minority recall is low, and the learning curve still rises | Collect independent minority examples, targeted at the confusable pairs. |
| `weighted` and `oversample` tie within the confidence intervals | Pick `weighted`: it is cheaper, avoids duplicates, and is easier to cap. |
| `weighted` gives high minority recall but precision collapses (too many safety false alarms) | Soften the weights, or rely on cost-min decisions with `pc` instead of argmax. |
| `pc` lowers cost and improves ECE without losing recall | Adopt it. It is free. |
| Minority recall is still below target after the best training variant | The cost and recall targets are not reachable with this data. Collect data, or escalate the decision to humans for that class. |
| You use a neural or minibatch model and weighted training is unstable | Oversample after the split, or use a smaller weight cap. |
| Calibration matters for thresholds but `pc` leaves a residual gap | Fit temperature scaling on a deployment-weighted holdout that no other step uses. |

**Default recommendation if you have no time to run anything else:** fix the minority labels, train with capped class weights, apply deployment-prior correction, choose decisions by expected cost, and confirm on a holdout. Collect more minority data only if the minority learning curve still rises.

---

## 10. When labels or new minority examples beat changing the training procedure

- **Noisy minority labels:** weighting amplifies noise; fixing labels removes it.
- **Confusable pairs:** if `billing` and `cancel_request` messages look alike, no weighting scheme separates them. More labeled examples of the hard cases do.
- **Few independent examples:** with a few hundred per minority class, the estimates are noisy and the fold-to-fold variance dominates the differences between arms. New examples reduce that variance; reweighting doesn't.
- **Deployment drift:** new products, vocabulary, or channels aren't in the training data, so no loss change can help. Sample recent traffic and label it.
- **Imbalance by itself is not the problem.** If the training mix already matches deployment and the model has enough minority examples, the classifier can be well-calibrated without any reweighting. Imbalance matters when the model under-fits the minority, or when the costs are asymmetric. Decide based on the costs, not on the ratio.

---

## 11. How to run

Requirements: Python 3.9+, `numpy`, `scipy`, `scikit-learn >= 1.3`.

```bash
python experiment/make_sample_data.py 20000 0     # synthetic stand-in; skip this step with real data
python experiment/run_experiment.py --seeds 3     # writes results/runs.csv, summary.csv, paired_vs_none_raw.csv
```

To use real data, export a CSV with columns `text`, `label`, `group_id` (and optionally `clean_label` for the noise report) and pass it with `--data path/to/file.csv`. `label` must match the five class names in `CLASSES`; change `CLASSES`, `DEPLOY_PRIOR`, and `COST` to match your project.

---

## 12. Limitations

- **Not executed.** The scripts were checked by reading, not by running. Run them once and check the output before using the numbers.
- **Synthetic data.** Its groups are random, so the group split does nothing useful on it, and its label noise is a guess. Conclusions drawn from it don't transfer to your data.
- **Repeated-fold intervals are optimistic** (see §7).
- **Only one model family** (TF-IDF + logistic regression). Re-check the top two options on your production model before deciding.
- **Temperature scaling** is described but not implemented.
- **The cost matrix and deployment mix are assumptions.** Decisions based on expected cost are only as good as those numbers.
