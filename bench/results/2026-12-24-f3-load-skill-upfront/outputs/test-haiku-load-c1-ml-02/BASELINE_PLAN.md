# Sentiment baseline plan (800 labelled reviews)

## Status of this folder

- **Not run.** This session has no Python access (Bash is disabled), so no numbers below come from executing code.
- `reviews_sample.csv` is a 43-row illustrative file I wrote. It is **not** your data. It includes two deliberate duplicate reviews, one near-duplicate, and one label conflict so the checks have something to find.
- `baseline.py` implements everything below. Run it on your real file with `python baseline.py your_reviews.csv`. I checked it by reading only, so treat the first run as a test of the script itself.

## 1. Data audit (what to check first)

The script assumes one sentiment label per review. Check the assumption against your file before trusting any result.

| Check | Why it matters | What to do if it fails |
|---|---|---|
| Label set | Is it 3-class (positive/neutral/negative), or 2-class, or a 1–5 rating? | Ratings with 5 levels are ordinal; treat as classification only if that is the goal. Map and document the mapping. |
| Label spelling/case/whitespace | "Positive" vs "positive" splits classes silently | Normalise (the script does case and whitespace). |
| Class balance | Sets the majority-class floor and decides whether to use `class_weight="balanced"` | Always report the majority-class accuracy next to the model. |
| Missing text or labels | Blank reviews give empty features | Drop and report the count (the script does). |
| Review language | Non-English text, mixed languages, and emoji need different tokenisation | Check a sample by eye; if multilingual, split by language or use a multilingual model later. |
| Negation and contrast | "Not bad", "Great when it works, frustrating otherwise" | Bigrams (ngram_range=(1,2)) capture some negation; expect errors on mixed reviews. |
| Exact and near duplicates | Copies across train and test inflate scores | Group them so they land in the same fold (section 3). |
| Same-label vs conflicting duplicates | A conflicting pair means label noise | Re-label or drop the conflicting rows. |

## 2. Baselines

1. **Majority class.** Predicts the most frequent label for every review. Accuracy equals that class's share. Macro F1 is near zero, which shows why accuracy alone misleads on imbalanced data.
2. **Stratified random.** Guesses in proportion to class frequencies. Gives a sense of chance performance on macro metrics.
3. **TF-IDF + logistic regression (starting model).**
   - `TfidfVectorizer(ngram_range=(1,2), min_df=2, sublinear_tf=True)`
   - `LogisticRegression(class_weight="balanced", max_iter=2000)`, with `C` chosen from {0.1, 1, 10} by inner CV.

   Why this model: with 800 examples, a linear model over sparse n-grams is hard to beat by much, trains in seconds, and its coefficients show which words drive each prediction. It is a sensible reference point before anything heavier.

## 3. Splitting and cross-validation

- **Group the duplicates.** Build connected components of near-duplicate reviews (character n-gram cosine ≥ 0.8, a starting threshold to check by eye) and use them as groups. `StratifiedGroupKFold` keeps each group in one fold and keeps class proportions roughly even.
- **Hold out a test set once.** Take one ~20% group-stratified split (about 160 reviews at n=800). Do not tune on it. Look at it once, at the end.
- **Cross-validate the dev set.** Run 5-fold `StratifiedGroupKFold` on the remaining ~640 reviews. Tune `C` inside each training fold with a nested, group-aware grid search. Use repeated CV (3 × 5 folds with different seeds) if fold-to-fold spread is large relative to the differences you care about.
- **Fit preprocessing inside the pipeline.** The vectoriser's vocabulary and IDF weights are learned from each fold's training part only. Fitting TF-IDF on all 800 rows first is a leak, even though it looks harmless. The script does this correctly by construction.

Sample sizes to keep in mind: with 160 test reviews, a 0.80 accuracy has a 95% interval of roughly ±6 points. Differences of 1–2 points between models at this size are noise.

## 4. Metrics

- **Primary: macro F1.** It weights each class equally, so a model that ignores the small neutral class is penalised.
- **Also: balanced accuracy.** Mean per-class recall. Easy to read against the 1/k chance level.
- **Report: accuracy** with the majority-class accuracy beside it.
- **Per-class precision, recall and the confusion matrix.** Neutral is usually the weakest class, and a confusion matrix shows whether errors are between adjacent classes (neutral ↔ positive) or cross-polar (positive ↔ negative), which is more serious.
- **Uncertainty.** Report mean ± SD across CV folds, and optionally a bootstrap interval for the test set.

## 5. Expected limitations

- **800 is small.** Vocabulary coverage is thin; rare product terms will get no weight.
- **Sarcasm, irony and negation scope.** Bag-of-words misses "Oh great, another broken one". Expect the largest errors here.
- **Neutral is ambiguous.** Annotators disagree most on it. Check inter-annotator agreement if you have it; a ceiling below ~0.8 accuracy may reflect the labels, not the model.
- **Label noise.** A few conflicting duplicates can move macro F1 noticeably at this size.
- **Domain drift.** Results apply to reviews like these. Scores will not transfer to a different product category, language or period without a new check.
- **Leakage via product.** Reviews of the same product share vocabulary ("battery", "strap"). This does not usually inflate scores much, but grouping by product_id is a stricter option if you suspect it.

## 6. When to try a more complex model

Move beyond the baseline only if all of the following hold:

1. **The gain is real.** A candidate beats the baseline's macro F1 by more than the fold-to-fold SD (typically ≥ 0.03 here), with the same sign in most folds, and on the untouched test set.
2. **The errors are learnable.** Error analysis shows failures from negation, sarcasm or context, which word-level features cannot represent, not from noisy or ambiguous labels.
3. **The labels are trustworthy.** Duplicates are clean and agreement is adequate. A stronger model cannot fix noisy labels.
4. **The cost fits.** A pretrained transformer (fine-tuned, or sentence embeddings + logistic regression) is usually the next step. It needs more compute and a clear reason. A zero-shot LLM can serve as a comparison point, but it has its own calibration and cost issues to measure.

If the baseline is within noise of the complex model, keep the baseline. It is cheaper, easier to explain and easier to monitor.

## 7. Order of work

1. Run `baseline.py` on the real file. Check the audit output: labels, balance, duplicate pairs and conflicts.
2. Fix data issues (labels, conflicts, blanks). Rerun.
3. Read the confusion matrix and a sample of misclassified reviews.
4. Only then decide whether section 6 is met.
