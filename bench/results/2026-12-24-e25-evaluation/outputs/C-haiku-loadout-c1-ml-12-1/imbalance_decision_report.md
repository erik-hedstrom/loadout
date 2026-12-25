# Uneven class sizes: weighting vs. oversampling vs. more data

## 0. Status of this report

- **No data was attached**, and the folder was empty. Every number here is a design choice or an expectation to be measured. Nothing is a result.
- **Nothing was executed.** This session had no shell, so the scripts were checked by reading them only. Run them first (commands in section 9). If they fail, the traceback is the first thing to send back.
- The scripts run on a synthetic stand-in dataset (`make_synthetic_data.py`). Its results describe the synthetic data, not yours.

## 1. Assumptions

| # | Assumption | If wrong |
|---|---|---|
| A1 | Single-label, multi-class text classification (the example uses 3 classes: billing 80%, technical 16%, cancel_request 4% in deployment). | Adapt the label column and class list; the scripts take any labels. |
| A2 | Rows are independent. No customer, thread, or template appears in several rows. | Pass `--group-col`, or the test scores will be optimistic. |
| A3 | Deployment class shares are roughly the training shares. | Pass `--deploy-prior` so evaluation is reweighted to deployment shares. |
| A4 | Missing a minority example costs more than a misroute between majority classes (example: 5x). | Set `--miss-cost` to your real costs. |
| A5 | Probabilities matter: they feed a threshold, an escalation rule, or a ranking. If only the argmax label is used, calibration is secondary. | Ignore calibration columns for decisions. |
| A6 | Labels come from people and may contain errors, concentrated in confusable classes. | Run the audit (section 2). |
| A7 | Baseline model: TF-IDF (1-2 grams) with logistic regression. It is cheap and strong on text, and reacts clearly to weighting. | Swap in a transformer or GBDT. Weighting and oversampling then behave differently (section 3). |

## 2. What to check before choosing a remedy

| Check | Command / source | What it decides |
|---|---|---|
| Class counts, raw and de-duplicated | `data_audit.py` → `audit_summary.json` | How large the imbalance really is. Duplicates can make a minority look bigger than it is. |
| Duplicate share per class | same | Whether oversampling would copy existing rows, and whether a split could leak. |
| Texts with conflicting labels | same | Label noise that no training change will fix. |
| Suspicious labels (out-of-fold disagreement) | `review_queue.csv` | If many minority rows look wrong, clean labels first. Read them yourself. |
| Deployment shares vs training shares | your traffic logs | Whether class-weighted probabilities need correcting before use. |
| Per-class precision/recall of the current model on deployment-like data | `run_experiment.py`, baseline arm | Which class is actually failing, and whether it is precision or recall. |
| Error costs by class | business owner | Which mistake to prefer. This sets the threshold, not the training trick. |
| Calibration of the current model (ECE, reliability) | pooled summary | Whether the probabilities can be trusted as-is. |

## 3. Options compared

| Option | How it helps | Computational / labeling cost | Risks | Use when |
|---|---|---|---|---|
| **Class-weighted loss** (`class_weight="balanced"`, or a tempered weight such as inverse square root) | Keeps every example and raises the loss of minority errors. No extra rows. | Negligible compute. No labels. | Up-weights minority **label noise** by the same factor as minority signal (20x for a 4% class vs. 80%). Probabilities shift toward the minority, so they are miscalibrated at deployment priors. Can destabilize flexible models with few minority examples. | Default first try. Cheap and reversible. |
| **Random oversampling** (duplicate minority rows) | Same gradient effect as weighting for linear models, but the training set grows. Works with models that ignore weights. | Training time grows with the duplicated rows. Duplicates add **no new information**. | Memorizes specific minority texts, especially for flexible models. Inflated training fit and overconfidence. Leaks if duplicates are made before splitting. Duplicates also change TF-IDF vocabulary counts (`min_df`). | Model ignores weights, or weighting is unstable. Test partial oversampling (sqrt) before full. |
| **Collect more minority examples** (independent) | Adds **new** information: new phrasings, sub-topics, and noise averaged across more labelers. Helps any model. | Labeling cost (most expensive). Lead time. Need a sampling plan. | Slow. New data can carry a new labeling policy, so check inter-annotator agreement. | The learning curve is still rising at full data, or errors are concentrated in sub-topics the model has never seen. |
| *(Not in your list, cheap)* **Threshold / prior adjustment on validation** | Tunes the decision rule per class to the error costs. Works on calibrated probabilities. | Minutes. No retraining. | Tuned on validation, so needs a clean test set. Gains vanish if the deployment shares drift. | Costs are asymmetric and probabilities are needed anyway. |
| *(Not in your list)* **Relabel or clean minority labels** | Removes the errors that weighting amplifies. | Human review time, proportional to the queue. | Only helps if errors are the cause. | Audit flags many minority rows. |

### Independent examples vs. repeated sampling

- **Independent examples** (new tickets, new labelers, new contexts) add information. Errors average out, and the model sees more variety.
- **Repeated sampling of existing examples** (oversampling, bootstrap copies, or repeated epochs over a few rare rows) adds **no information** about the true class distribution. It changes how much weight the optimizer gives those rows. For a linear model this is close to weighting. For a flexible model it means memorizing a few rows, not learning the minority concept.
- **Weighting is also repeated sampling in disguise.** It does not add rows, but it still gives each minority row many times the influence of a majority row. The same concern applies.
- **Noisy minority labels are the main risk for both.** If 10% of minority labels are wrong (the synthetic data does this), every method above fits those errors, and weighting or oversampling makes them count for more. Clean the labels before tuning the method.

## 4. Experiment design (implemented in `run_experiment.py`)

**Splits (fixed, leakage-free)**
- Remove exact duplicates on normalized text, and drop texts with conflicting labels. Both happen **before** splitting, so an identical text cannot be in train and test.
- `StratifiedGroupKFold` with 5 folds and a fixed seed (group = `--group-col` if given, else the text). Every row lands in exactly one fold. The split is written to `results/split_manifest.csv`.
- Outer run k: fold k = test, fold k+1 = validation, remaining folds = train. Five runs, each row tested once. This gives repeated runs and pooled out-of-fold metrics.

**Leakage rules**
- Weighting and oversampling are applied **only to training rows**. Validation and test are never resampled.
- The TF-IDF vectorizer is fit inside the pipeline on the training arm only.
- The calibrator is fit on the validation fold only. The test fold is touched once, at the end.
- Hyperparameters are chosen on validation, never on test.

**Comparable budgets**
- Same feature pipeline, same `max_iter`, and the same C grid `[0.3, 1, 3, 10]` for every arm. C is chosen by validation macro-F1.
- Fit time and training-set size are recorded per arm (`per_fold_metrics.csv`). Oversampled arms train on more rows, so this cost is visible.
- A learning-curve arm (50% of the training data) shows how much the current data is worth. It is a proxy for "collect more", not a real collection experiment.

**Evaluation**
- Test folds keep their natural class shares. If deployment shares differ, `--deploy-prior` reweights every metric to them.
- Per-class precision, recall, and F1 for every arm (`pooled_per_class.csv`).
- Primary aggregate: **macro-F1**, because each class counts equally and the minority matters. Secondary: balanced accuracy, macro PR-AUC (threshold-free, sensitive to minority ranking), and mean error cost (uses your `--miss-cost`).
- Calibration: log loss, Brier score, and top-label ECE. These matter only if A5 holds. Both raw and recalibrated probabilities are reported.
- Uncertainty: paired bootstrap of each arm's difference from baseline on the same resampled rows. Minority recall and macro-F1 are both reported with 95% intervals.
- Per-class numbers rest on few minority rows (roughly 60 per fold, 300 pooled in the synthetic example). Treat differences smaller than the bootstrap interval as noise.

## 5. Comparison table (what to expect, to be measured)

Expectations only. Fill in the real numbers from `results/pooled_summary.csv` and `bootstrap_vs_baseline.csv`.

| Arm | What changes | Expected effect on minority recall | Expected effect on minority precision | Calibration (raw) | Compute | Main risk |
|---|---|---|---|---|---|---|
| baseline | Nothing | Lowest recall | Highest precision | Good for majority, reasonable overall | 1x | Misses minority cases |
| class_weight_balanced | Weighted loss | Higher recall | Lower precision | Pushed toward minority; fixed by calibration | ~1x | Amplifies minority label noise |
| oversample_full | Duplicate minority to parity | Similar to weighting | Similar to weighting | Over-confident on duplicated rows | ~2-3x (more rows) | Memorization, leakage if split later |
| oversample_sqrt | Partial duplication | Between baseline and weighting | Between | Milder shift | ~1.3x | Less gain than full |
| baseline_50pct_data | Half the training data | Lower than baseline | Similar | Similar | 0.5x | Shows value of more data, not a candidate |
| + calibrated | Recalibrated on validation | Unchanged or slightly changed | Unchanged or slightly changed | Best ECE / Brier / log loss | +small | Calibrator uses 60 minority rows per fold |

Reading the table: if `baseline_50pct_data` is clearly below the full baseline, more data helps and is worth collecting. If the two are close, more of the same rows will not help. Collect targeted examples instead, or fix labels.

## 6. Prioritized experiment plan

1. **Audit the data (1 hour, no training cost).** Run `data_audit.py`. Read the top 50 rows of `review_queue.csv`, especially minority rows. If more than about 5% of minority rows look mislabelled, fix labels before anything else. Training changes cannot fix wrong labels.
2. **Run the baseline and weighting arms (minutes).** Run `run_experiment.py` with your costs and deployment shares. Decide whether weighting improves minority recall beyond the bootstrap interval without losing too much precision.
3. **Test calibration if A5 holds.** Compare raw and calibrated ECE and log loss for the weighted arm. A weighted model that is only good after recalibration is a fine outcome.
4. **Test oversampling only if weighting is unstable or the model cannot take weights.** Compare `oversample_sqrt` and `oversample_full` against weighting on the same folds. Prefer the simpler method when results are tied.
5. **Check the learning curve.** If full data beats the 50% arm by more than the bootstrap interval, collect more minority data. Target it with error analysis: sample from items the model is unsure about and predicts as majority, and label them independently.
6. **Tune the decision threshold (if costs are asymmetric).** Use calibrated probabilities and the validation fold to set per-class thresholds. Lock the choice, then evaluate once on a held-out time slice or fresh traffic.
7. **Before shipping**, re-check deployment shares and per-class metrics on recent traffic. Shares drift, and drift matters more than the training trick.

## 7. Criteria for choosing an approach

| If you observe | Choose |
|---|---|
| Audit flags many minority labels as wrong | Clean labels first. Then rerun baseline and weighting. |
| Weighting raises minority recall beyond the bootstrap interval, precision loss is acceptable, and calibration is fine or fixable | **Weighting** (default recommendation) |
| Weighting gains are unstable across folds or the model cannot take weights | **Partial oversampling (sqrt)**, then full only if it still wins |
| Full oversampling is only marginally better than sqrt, but costs more training time | Sqrt (cheaper, less memorization) |
| Recall is fine but precision is too low for the costs | **Threshold tuning** on calibrated probabilities, not more weighting |
| Learning curve still rising at full data | **Collect more minority examples**, targeted at errors |
| Learning curve flat at full data | Do not collect blindly. Fix labels, or add features. |
| Methods within the bootstrap interval of each other | The simplest, cheapest, best-calibrated one |

Default recommendation for an unknown dataset: audit, then class weighting (balanced, or tempered if precision drops too far), then calibration and threshold tuning on validation. Oversampling and collection come after, each justified by a result from the earlier steps.

## 8. When better labels or more minority examples beat a training change

- **Label noise is concentrated in the minority.** Weighting and oversampling amplify it. Relabel first.
- **Minority errors are systematic confusions** (the synthetic example's cancel-vs-billing case). Weighting does not separate confusable classes; more contrastive examples or a relabelled boundary does.
- **The learning curve is steep.** More independent examples carry information that no reweighting can recreate.
- **The minority has many sub-topics the model has never seen.** Repeated copies add no variety. Only new examples do.
- **Deployment minority differs from training minority** (new product, new language, new season). Collect from the deployment distribution, not from the old pool.

## 9. How to run

From this folder, using Python 3.11+ with scikit-learn 1.6 or later (the scripts use `sklearn.frozen.FrozenEstimator`; the skill targets 1.9.1):

```bash
pip install scikit-learn==1.9.1 pandas numpy

# Only if you have no data yet:
python make_synthetic_data.py --out data/synthetic_labeled_texts.csv

# Your data (replace the column names and costs):
python data_audit.py --data data/your_file.csv --text-col text --label-col label --out results
python run_experiment.py --data data/your_file.csv --text-col text --label-col label --out results \
    --deploy-prior '{"billing":0.80,"technical":0.16,"cancel_request":0.04}' \
    --miss-cost '{"cancel_request":5}' --bootstrap 300
```

Outputs in `results/`: `audit_summary.json`, `review_queue.csv`, `split_manifest.csv`, `per_fold_metrics.csv`, `pooled_summary.csv`, `pooled_per_class.csv`, `bootstrap_vs_baseline.csv`, `run_info.json`.

`data/sample_schema_labeled_texts.csv` shows the expected input columns. It has 12 hand-written rows and is too small for the experiment. It is not used for any result.

## 10. Limits

- Near-duplicates (same text with a changed name or number) are only removed when they are exact after normalization. Pass `--group-col` if they come from one source.
- Five folds with a rare class give noisy per-class estimates. Use the bootstrap intervals.
- C selection and calibration both use the validation fold. Calibrated scores are slightly optimistic. A separate calibration split would fix this if the data is large enough.
- The synthetic data is easy and clean. Real results will be lower, and the ranking of methods may change.
- Nothing here was run. Treat the first run as the test of the scripts.
