# Support ticket topic grouping: approach and evaluation

## Status (read first)

- **No real tickets were provided.** The folder was empty, so everything here runs on `sample_tickets.csv` (51 synthetic tickets I wrote). Nothing here says what your real support topics are.
- **The pipeline is untested.** `cluster_pipeline.py` was written, but this session had no way to run Python (Bash was disabled). Run it once on the sample before using it on real data. Expect to fix small issues.
- **The manual labels are my own reading** of the sample (`manual_labels.csv`). They are a reference for checking the pipeline, not a measured result.

## Files

| File | What it is |
|---|---|
| `sample_tickets.csv` | 51 synthetic tickets in en/de/es/fr, with duplicates, boilerplate, PII, and multi-topic cases |
| `manual_labels.csv` | My primary and secondary topic for each sample ticket, with confidence and notes |
| `topic_catalogue.md` | Topic labels, counts, example tickets, and the ambiguous groups |
| `cluster_pipeline.py` | Clean, redact, dedupe, embed, cluster, label, and evaluate. Writes to `results/` |

Run: `python cluster_pipeline.py --input sample_tickets.csv --out results --manual-labels manual_labels.csv`

## 1. What to check in your ticket data

Before any modelling, confirm these. Each one changes the method.

| Question | Why it matters | How I would check |
|---|---|---|
| Which fields exist? Subject, body, channel, product area, tags, resolution? | A subject plus first message is usually enough. Existing tags, if any, are useful as a check, not as labels to trust. | Schema or export header |
| Is the body the customer's text, or the full thread? | Threads repeat quoted history and agent replies, which dominate the vectors. | Count tickets with `>` or "wrote:" lines |
| Language mix | Shapes the embedding choice. A few languages can use a multilingual model. Many languages need per-language review. | Detect language on a sample |
| Volume and time range | Decides the minimum cluster size and whether a single snapshot is enough. | Count per month |
| Can one ticket hold several topics? | Yes in the sample (T020, T031). Single-label clustering hides the second issue. | Hand-check 50 tickets |
| Duplicates: same ticket resubmitted, or same bug reported by many customers? | Dedupe exact copies, but keep counts. Many customers reporting one bug is a signal. | Count exact and near-duplicate text |

## 2. Preparing the text

1. **Combine subject and first customer message**, joined with newlines so that cut rules work at line starts.
2. **Cut quoted history and signatures** at the first "On ... wrote:", "Sent from my", `>` line, or sign-off line. This removes the largest source of noise in threads.
3. **Remove URLs.**
4. **Redact PII before any output or external call.** The script redacts emails, IBANs, card "ending" digits, long card-like numbers, and phone numbers. It does **not** redact names, free-text passwords, or addresses. Add those checks if they appear in your data. Redaction should happen before text leaves your machine, including for any hosted embedding API.
5. **Exclude before clustering:** out-of-office replies, empty or one- or two-word messages, and exact duplicates. Keep them in the output with a reason so the counts still add up.
6. **Do not translate by default.** Multilingual embeddings handle the sample's languages. Translation adds a second error source.

## 3. Representing meaning

- **Default (no model download):** character n-grams (3 to 5) with TF-IDF, reduced by SVD. This tolerates typos and mixed languages and runs with pandas, numpy, and scikit-learn only.
- **Better for multilingual text:** a multilingual sentence embedding model (`--embed sbert`, by default `paraphrase-multilingual-MiniLM-L12-v2`). Check which model is current when you run it.
- **Pick by test, not by reputation:** compare both on the same manual labels (section 5).

## 4. Clustering without fixing the number of topics

- Use **HDBSCAN**. It chooses the number of clusters from density and marks unclear tickets as noise (`-1`). It does not need k.
- **Sweep `min_cluster_size`** (default values 3, 4, 6, 8). Each value gives a different granularity. Report the sweep, not one number.
- **Stability:** re-cluster random 80% subsets, then compare with the full-data labels on shared, non-noise tickets (adjusted Rand index). Low stability means the topic boundaries are not real yet.
- **Labels:** name each cluster by its most distinctive words (class-based TF-IDF). Then read example tickets and write a plain-language label. Do not publish the auto-generated words as the label.
- **Alternatives** if HDBSCAN behaves poorly on your data: k-means with several k values, or a topic model (BERTopic) if you have many tickets per topic. Use the same evaluation.

## 5. Evaluating the result

Numerical scores support the judgement. They do not replace it. The steps, in order:

1. **Representative tickets.** For each cluster, read the 5 tickets nearest the centroid and 5 random tickets from the cluster. Ask: do they share one problem a support agent could act on?
2. **Human review against labels.** Have someone who does not know the model output label 100 or more tickets blind. Compare with the cluster. Report purity and the Adjusted Rand Index (ARI). The script does this against `manual_labels.csv` for primary topics.
3. **Coherence.** Silhouette score (cosine) on non-noise tickets, and the share of noise. Treat a high silhouette with a large noise share as a warning, not a success.
4. **Separation.** Maximum similarity between cluster centroids. Two clusters that are nearly the same centroid should be merged or reviewed. Check the pairs listed under "Ambiguous and overlapping groups" in `topic_catalogue.md`, since the algorithm is likely to merge them.
5. **Stability.** Mean ARI across subsamples, with spread. Rerun with a different seed and a different embedding. Labels that move a lot are not stable enough to report.
6. **Usefulness.** Give the draft clusters to one support lead. Ask: would you route, staff, or fix by this grouping? Would you add or split any groups? Usefulness decides whether a cluster stays.

Each run writes `metrics.json`, `sweep.csv`, `clusters.csv`, and `assignments.csv`. Keep them so reruns can be compared.

### Sample results

I cannot report clustering results because the pipeline has not been run. What the sample does give is a test of the cleaning and the ambiguous cases:

- The sample has an exact duplicate (T051), two near-duplicates (T008 and T028), auto-replies (T015 and T044), a signature-only ticket (T033), spam (T029), and a one-word ticket (T022). A correct pipeline should exclude or flag each of these and not put them in product topics.
- The ambiguous pairs in `topic_catalogue.md` (for example, email not received vs email sent twice) are where word-based clustering is most likely to be wrong. If the run merges them, that is a finding about the method, not a bug to hide.

## 6. Handling the specific cases

- **Duplicates:** exact duplicates are excluded from clustering and counted under the original. Near-duplicates (cosine ≥ 0.90) are flagged, not removed, because repeat tickets are volume.
- **Boilerplate:** quoted history, signatures, auto-replies, and disclaimers are removed in cleaning. A sign-off mid-line is not removed. Check that the cut rules match your language mix.
- **Sensitive information:** redacted before clustering and before any output. Raw text is not written to the results folder.
- **Tickets that fit no cluster:** HDBSCAN noise (`-1`). Read a sample of noise each run. If noise is large, the cause is usually a missing topic or a too-large `min_cluster_size`, not bad tickets.
- **Multi-topic tickets:** cluster on the whole text, then record a second label by hand for a sample. The pipeline does not split tickets into sentences. Splitting into sentences is a possible next step.

## 7. Ambiguous and overlapping groups

See `topic_catalogue.md`. The main ones are email not received vs sent twice, login vs email for reset codes, billing vs cancellation vs integration, and feature request vs bug for CSV import and export. These are expected to overlap. Decide with the support team which split matters for triage, then label them that way.

## 8. What I need from you to go further

1. **A representative sample of real tickets**, ideally 300 to 1,000, with the field names and language mix. Use an export that you are allowed to share, and redact it first if you cannot share raw text.
2. **Whether existing tags, product areas, or resolution codes exist.** They are useful as a check, not as ground truth.
3. **The team that will use the topics for triage and reporting**, and which split they need (for example, email delivery and login reset as one group or two).
4. **Whether a hosted embedding API is acceptable** for your data. If not, the local TF-IDF or local sentence model is the default.

Once I have a sample, I would run the pipeline, check the sweep and stability, read the representative tickets for each cluster, and replace the sample labels with your topics.
