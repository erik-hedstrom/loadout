# Ticket topic discovery: files

| File | What it is |
|---|---|
| `approach.md` | Plan, method choices, evaluation protocol, sample expectations, and what to ask for |
| `cluster_tickets.py` | Pipeline: PII redaction, boilerplate removal, embedding, duplicate merge, HDBSCAN clustering, labels, review files, metrics |
| `sample_tickets.csv` | 44 synthetic tickets (smoke test only). `_synthetic_topic` is my intended label and is for `--gold-col` only |

**Status:** the script has not been run. It was checked by reading only.

## Run

```
pip install pandas numpy scikit-learn
pip install sentence-transformers    # only for --embed multilingual

python cluster_tickets.py sample_tickets.csv --out out_tfidf --gold-col _synthetic_topic
python cluster_tickets.py sample_tickets.csv --out out_multi --embed multilingual --gold-col _synthetic_topic
```

For real data, omit `--gold-col` unless you have a hand-labelled subset.

## Outputs (in the `--out` folder)

- `clusters.md`: clusters with examples, least typical examples, and blank human-label fields
- `review_sample.csv`: blind review sheet (`human_topic`, `human_fit`, `notes`)
- `assignments.csv`: every ticket with cluster, duplicate group, and secondary tag
- `metrics.json`: silhouette, stability (ARI), size-threshold sweep, and gold scores if given
- `boilerplate_dropped.txt`: sentences removed as repeated boilerplate. Review it.

Compare `--embed tfidf` and `--embed multilingual` on the same data. Keep the one whose clusters the reviewer judges more coherent.
