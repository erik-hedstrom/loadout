# Sentiment baseline plan (800 labeled reviews)

**Status:** Written without execution. Bash was disabled in this session, so `baseline_eval.py` has not been run and no numbers below come from a real run. `sample_reviews.csv` is a synthetic 48-row stand-in (balanced by construction, with two deliberate exact duplicates, one near-duplicate pair, and two Spanish rows). Your real data will differ, so run the audit on it first.

## 1. Audit the data first

Run `python baseline_eval.py your_reviews.csv` (needs `text` and `label` columns). It checks:

| Check | What to look for | Action |
|---|---|---|
| Label categories | Typos or case variants (`Pos`, `positive `), labels you did not expect | Normalize before anything else |
| Class balance | Majority share. A constant guess on a 70/15/15 split already scores 0.70 accuracy | Report macro-F1 and balanced accuracy, not only accuracy. Use `class_weight="balanced"` |
| Length | Very short reviews (under about 3 words) carry little signal | Keep them, but read a sample |
| Language | Mixed-language rows | Use langdetect or fastText for real triage. The script's stopword heuristic is only a rough flag |
| Exact duplicates | Same text after normalization | Keep one copy, or keep all and group them. Check whether duplicates disagree on label |
| Near-duplicates | Pairs above cosine 0.5 on word TF-IDF | Read the pairs. Adjust `NEAR_DUP_THRESHOLD` if too many unrelated reviews are grouped |
| Label conflicts | Duplicate or near-duplicate pairs with different labels | Candidates for label noise. Resolve or drop them |

Duplicates matter because a copy in train and a copy in test inflates the score. The script groups near-duplicates and keeps each group on one side of the split.

## 2. Splitting without leakage

1. **Group-aware holdout.** `StratifiedGroupKFold(5)` produces one fold, about 20%, as the test set. That gives about 160 test reviews. Put it aside and do not look at it until the end.
2. **Cross-validation on the remaining ~640 dev reviews.** Use 5-fold `StratifiedGroupKFold` so every fold keeps the label proportions and no duplicate group is split across train and validation.
3. **Preprocessing inside the pipeline.** The TF-IDF vocabulary and IDF weights are fit only on each training fold. `cross_validate` refits the whole `Pipeline` per fold, so validation text never influences the vocabulary.
4. **Tuning rule.** If you tune `C` or `min_df`, do it only with CV on dev. Do not tune using the test set. With this little data, a nested CV is more honest than a single tuned number.
5. **Final evaluation.** Fit on all dev, score test once, and report it with the CV mean and standard deviation.

The dedup step uses TF-IDF on all text, but it uses no labels, so it does not leak label information.

## 3. Models

- **Majority baseline:** `DummyClassifier(strategy="most_frequent")`. Anything that does not beat it is broken.
- **Main baseline:** `TfidfVectorizer(ngram_range=(1,2), min_df=2, sublinear_tf=True)` followed by `LogisticRegression(C=1.0, class_weight="balanced")`.

Why this baseline: it trains in seconds, works well on short text with a few hundred to a few thousand examples, and its coefficients show which words push a review toward each label. Unigrams and bigrams catch simple negation such as "not good". `min_df=2` removes words that appear only once. `sublinear_tf` dampens repeated words. Starting values (`C=1`, `balanced`) should be checked with a small grid over `C` in {0.1, 1, 10} inside dev CV. Do not spend effort on further tuning until the baseline is in place.

## 4. Metrics

- **Primary:** macro-F1. It weights each class equally, so a model that ignores the neutral class is penalized.
- **Secondary:** balanced accuracy, and per-class precision and recall from `classification_report`.
- **Report but don't rely on:** accuracy. It can look good on imbalanced data.
- **Always look at:** the confusion matrix. Neutral versus mildly positive or negative is usually where errors cluster.

Noise floor: with about 160 test reviews, the standard error of accuracy near 0.75 is about sqrt(0.75 × 0.25 / 160) ≈ 0.034, or roughly 3 to 4 points. A difference of less than about 5 points between two models on one test set is not reliable. The CV standard deviation shows fold-to-fold variation and is a better guide.

## 5. Likely limitations

- **Sarcasm and irony** ("Great, another one that broke") are invisible to bag-of-words models.
- **Negation at distance** ("I would not say this was anything but terrible") is only partly handled by bigrams.
- **Neutral is ambiguous.** Annotators often disagree on mixed reviews, which caps achievable accuracy. Check inter-annotator agreement if it exists.
- **Label noise** is probably larger than you expect. The conflict list from the audit is a start.
- **Small vocabulary.** With 800 reviews, many domain words appear only once or twice and are dropped by `min_df=2`.
- **Domain and language shift.** A model trained on one product category or language may not transfer.
- **Calibration and thresholds.** Probabilities from logistic regression are useful for ranking but may not be well calibrated.

## 6. When is a more complex model worth trying?

Set these criteria before running anything, and check them on the baseline:

1. **Baseline is clearly above majority** (macro-F1 well above the majority-class score). If not, look at the labels before changing models.
2. **Error analysis points at context.** Most baseline errors involve negation, sarcasm, or long mixed reviews. Keyword features cannot fix these, and more data or a better model may.
3. **Expected gain is larger than the noise.** Consider a sentence-embedding model with logistic regression, or fine-tuning a small pretrained encoder, only if you expect a gain of more than about 5 macro-F1 points, or a gain that the CV standard deviation clearly does not explain.
4. **Labels are reliable.** If annotators disagree about the same reviews, a larger model will not beat the ceiling. Fix the labels first.
5. **Cost and latency fit.** A transformer is slower and harder to maintain. Only pay for it if the gain justifies it.

If the baseline already reaches the agreement level of your annotators, stop there.

## 7. Next steps

1. Load the real CSV and run `python baseline_eval.py your_reviews.csv`. Read the duplicate and language output by hand.
2. Fix label issues found in the audit, then rerun.
3. Record the CV mean and standard deviation for both models, then the single test score.
4. Do an error review on 30 to 50 misclassified dev reviews and write down which failure types dominate.
5. Decide on a more complex model using the criteria in section 6.
