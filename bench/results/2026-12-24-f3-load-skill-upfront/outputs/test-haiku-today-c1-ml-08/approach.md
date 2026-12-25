# Support ticket topic discovery: approach and evaluation

## Status (read first)

- **No real tickets were provided.** The folder was empty, so I cannot say what your recurring issues are.
- `sample_tickets.csv` is 44 tickets I wrote by hand. They are a smoke test for the pipeline, not evidence about your product.
- **The pipeline has not been executed.** This session could not run code, so `cluster_tickets.py` was checked by reading only. The first real run should be treated as a debugging run.

## 1. What to check in the data first

| Check | Why it matters | Sample (synthetic) | Ask you for |
|---|---|---|---|
| Fields | Decides what text is used | ticket_id, created_at, channel, product_area, subject, body | Export with the same fields |
| `product_area` | Often sparse and inconsistent, so it is a check, not an input | Filled in ~1 ticket in 3 | Fill rate and category list |
| Language mix | Decides the embedding model | EN, ES, DE, FR | Share per language, measured on a sample |
| Volume | Clustering needs enough tickets per topic | 44 | Count for the last 3 months |
| Threads | Agent replies and quoted text swamp the customer's problem | Single messages | Whether bodies contain full threads |
| Multi-topic | One ticket can hold several issues | T-1026 | Estimate of share with two or more issues |
| Repeat contacts | One customer can open many tickets about one issue | Not modelled | Customer ID, if available |

Practical notes:
- Under ~200 tickets, automatic clustering is weak. Hand-tagging is more reliable at that size.
- Use only the customer's first message (or each customer message, if you want to separate topics later). Drop agent replies and quoted history.

## 2. Text preparation

1. Unicode normalise (NFKC), collapse whitespace, lowercase. Do not stem or strip stop words, because that hurts non-English text.
2. **Redact PII first** (emails, IBANs, phone numbers, card endings, long numbers). Check a sample of the output.
3. **Remove boilerplate** in two passes:
   - known patterns (signatures, auto-replies, support hours), and
   - sentences that repeat across many tickets (threshold: max(5, 2% of tickets)).
   The second pass can remove real content such as "Please help." Review `boilerplate_dropped.txt` every run.
4. **Keep error codes and identifiers that carry meaning.** The `[NUM]` rule replaces any 5+ digit number. If your error codes are that long, change the rule.

## 3. Representation (how text becomes numbers)

- **Preferred: multilingual sentence embeddings** (`--embed multilingual`, model `paraphrase-multilingual-MiniLM-L12-v2`). It runs locally, so tickets do not leave the machine. It is needed to link a Spanish ticket with an English one about the same bug.
- **Fallback: character n-gram TF-IDF with SVD** (`--embed tfidf`, the default). It works for one language. With mixed languages it tends to group by language, not topic. If clusters split by language, this is the cause.
- Run both on the same data and keep the one whose clusters a human judges more coherent. Do not pick on the score.

## 4. Duplicates and near-duplicates

- **Exact duplicates** after normalisation are merged by hash. The count is kept.
- **Near-duplicates** (cosine ≥ 0.92 on the representation) are merged. Tune the threshold by checking 20 pairs by hand. Merging is transitive, so watch for chains that link unrelated tickets.
- Clustering runs on unique tickets. Each duplicate inherits its group's cluster. Volume is reported both with and without duplicates.
- Repeat contacts from the same customer about the same issue are real workload. Report them as a separate count, not as extra topics.

## 5. Clustering without fixing the number of topics

- **Method: HDBSCAN.** It chooses the number of clusters itself and leaves some tickets unclustered (-1). Those tickets are kept, not forced into a topic.
- **Size threshold:** `min_cluster_size = max(3, 2% of unique tickets)`. A cluster must be a recurring issue, not a handful of tickets.
- **Sensitivity sweep:** the script re-runs with 0.5×, 1× and 2× the threshold. If the cluster count changes a lot, the structure is not robust. Report the sweep.
- **Multi-topic tickets:** each ticket gets a primary cluster and, if it is close enough to a second cluster (`--sec-threshold 0.40`), a secondary tag. If more than ~15% of tickets carry a secondary tag, split tickets into sentences and cluster the sentences instead.
- **Alternatives** if HDBSCAN is unstable:
  - agglomerative clustering with a cosine distance threshold, tuned by eye, or
  - BERTopic (embeddings, UMAP, HDBSCAN, class-based TF-IDF labels), if it is installed.
- Avoid k-means as the main method unless you need a fixed number for a report. It forces every ticket into a topic.

## 6. Labels

- Automatic labels are term lists ("login, password, reset"). Treat them as hints.
- The final label should say **what the customer experiences and which area owns it**, for example "Login fails after password reset (EN/DE)". That form lets support route tickets.
- Keep a `labels` table that maps each cluster to a human label, and record it with the run. Cluster IDs can change between runs, so re-match them by centroid similarity to the previous run before reusing labels.

## 7. Tickets that do not fit

Sort unclustered tickets into four groups:
1. **Empty after cleaning:** auto-replies, "test", "hi". Count them and route them to a "no content" bucket.
2. **Spam or misrouted:** sales questions, wrong product.
3. **One-offs:** real but unique issues. Normal to have many.
4. **Emerging:** an issue that appears in several unclustered tickets in the same week. Check these every run. A new cluster that shows up across two runs is an early warning.

Keep feature requests separate from defect clusters when reporting. They answer a different question.

## 8. Sensitive information

- The pipeline redacts emails, phone numbers, IBANs, card endings and long numbers.
- It does **not** catch person names, street addresses, or free-text health or financial details. Add a names list or a multilingual NER step, and check a sample.
- Outputs contain redacted text only. `review_sample.csv` uses the same redacted text.
- Keep raw exports local. Do not send tickets to any external API without your approval. Delete raw files after analysis if your policy requires it.

## 9. Evaluation

Judge the clusters mainly by human review. Use the numbers as supporting evidence.

1. **Human review (primary).**
   - Reviewer sees five random tickets per cluster, five unclustered, and five with a secondary tag, blind to the cluster label.
   - Reviewer writes a topic label and rates the fit as good / partial / wrong.
   - A cluster is coherent when one label fits all five examples.
   - Target: ≥80% good in every cluster you keep. Two reviewers on ~20% of items. Report agreement (Cohen's kappa).
2. **Coherence.** Silhouette score (cosine, clustered tickets only). Values around 0.1–0.3 are common for text. Do not optimise for the peak.
3. **Separation.** Cosine similarity between cluster centroids. Pairs above ~0.7 are candidates for merging. Check them by hand.
4. **Stability.** Re-cluster random 80% subsets 20 times and compare with the full run (adjusted Rand index). Target ≥0.7 for clusters you will report. Small clusters are less stable, which is expected.
5. **Usefulness to support.**
   - Does each cluster map to a team or action?
   - Does it recur across months?
   - Does it agree with `product_area` where that field is filled in? Use a cross-tab to see overlap.
6. **Gold labels (strongest check, if you have them).** Hand-label about 200 tickets and pass the column with `--gold-col`. The script reports purity and adjusted Rand index. Do not tune the pipeline on the same labels you report with.

**Decision rule:** report a cluster as a topic only if it passes human review, is above the size threshold, and is stable or recurring. Everything else goes on a watchlist.

## 10. Repeatable process

1. Freeze the config: embedding model, seed, duplicate threshold, secondary threshold, size fraction. Record it with the output (`metrics.json` holds it).
2. Run `cluster_tickets.py` on the export.
3. Read `clusters.md`. Check boilerplate removal and PII redaction first.
4. Fill in `review_sample.csv`. Compute the fit rates.
5. Write human labels, then run the sweep and stability checks.
6. Report: topic, volume (with and without duplicates), trend against the previous period, examples, and the watchlist.
7. Re-run monthly with the same config. Compare with the previous run by centroid matching.

## 11. Expected result on the sample (synthetic, smoke test only)

The `_synthetic_topic` column holds my intended topics. The script must not read it. It is used only for `--gold-col`.

| Intended topic | Tickets | Languages | What it tests |
|---|---|---|---|
| login | 7 | EN, DE | Core cluster; DE ticket needs the multilingual model |
| billing_double_charge | 4 | EN, FR, ES | Cross-language linking |
| invoice_pdf_tax | 4 | ES, DE, EN | Cross-language linking; tax wording varies |
| notifications | 4 | EN | Reminder wording varies |
| invoice_numbering | 3 | EN | Exact duplicates (T-1012 and T-1042) |
| feature_request | 3 | EN | Separate from defects in reporting |
| export | 3 | EN | Overlaps with import_csv ("csv" word) |
| import_csv | 3 | EN | Overlaps with export |
| spam_or_unclear | 3 | EN | Likely unclustered or a small cluster; should be excluded |
| billing_refund | 2 | EN | Overlaps with double charge |
| billing_payment_reconciliation | 2 | EN | Overlaps with billing; below size threshold |
| integration_sync | 2 | EN | Below size threshold; likely unclustered |
| account_deletion | 2 | EN | Below size threshold; likely unclustered |
| sales_question | 1 | EN | Single ticket; unclustered |
| multi_topic | 1 | EN | Should get a secondary tag |

**Ambiguous or overlapping groups to watch:**
- The billing family (double charge, refund, payment reconciliation). These are three different problems that share vocabulary. Expect them to merge or split unpredictably.
- Export vs import. Both mention CSV.
- Invoice tax vs invoice numbering. Both concern invoices.

**Limits of this sample:** with a 3-ticket minimum, the 2-ticket topics will fall into "unclustered". That is the expected behaviour at this size, not a fault. The sample is too small for stability or silhouette numbers to mean anything.

## 12. What I need from you

1. A sample of 300–1000 tickets (or the full export if it is under ~10k), with the fields in section 1. Use anonymised or redacted data if you can.
2. The language mix, or confirmation that English-only is enough.
3. Your current category list or `product_area` values, so the clusters can be compared with them.
4. A policy on where the data may be processed, and whether the multilingual model may be used locally.
5. Whether 200 hand-labelled tickets are feasible, so you can get a gold set.
