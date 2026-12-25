#!/usr/bin/env python3
"""Group support tickets into topics without fixing the number of topics.

Pipeline: redact PII -> strip boilerplate -> embed -> dedupe -> cluster
(HDBSCAN, unclustered tickets allowed) -> label clusters -> write outputs.

Usage:
  python cluster_tickets.py tickets.csv --out out
  python cluster_tickets.py tickets.csv --out out --embed multilingual
  python cluster_tickets.py sample_tickets.csv --out out --gold-col _synthetic_topic

--gold-col is only for scoring against labels you already trust (for example a
hand-labelled subset). Do not use it to tune the clustering on real tickets.

Outputs (in --out): assignments.csv, clusters.md, review_sample.csv,
metrics.json, boilerplate_dropped.txt
Requires: pandas, numpy, scikit-learn >= 1.3. Optional: sentence-transformers.
"""
import argparse
import hashlib
import json
import os
import re
import unicodedata
from collections import Counter

import numpy as np
import pandas as pd
from sklearn.cluster import HDBSCAN
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.preprocessing import normalize

# Order matters: emails and IBANs first, then phones, then long ID numbers.
PII_PATTERNS = [
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[EMAIL]"),
    (re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b"), "[IBAN]"),
    (re.compile(r"\+\d[\d\s().-]{7,}\d"), "[PHONE]"),
    (re.compile(r"\b\d{3,4}[\s.-]\d{3,4}[\s.-]\d{3,5}\b"), "[PHONE]"),
    (re.compile(r"\b(?:card\s+)?ending\s+\d{4}\b", re.I), "[CARD]"),
    (re.compile(r"\b\d{5,}\b"), "[NUM]"),  # order/account numbers; check it does not eat error codes
]

# Known signature/auto-reply patterns (applied to lowercased text).
BOILERPLATE = [
    r"sent from my (?:iphone|ipad|android|samsung)",
    r"thank you for contacting [^.]*support\.?",
    r"our hours are [^.]*\.?",
    r"ticket reference \S+",
]

# Small multilingual stop list for TF-IDF labels only (not applied to embeddings).
STOPWORDS = {
    "the", "and", "for", "with", "not", "but", "that", "this", "have", "from",
    "can", "you", "your", "please", "thanks", "thank", "hi", "help", "my", "was",
    "are", "all", "sent", "iphone", "bitte", "der", "die", "das", "und", "ich",
    "nicht", "merci", "les", "des", "pour", "que", "est", "por", "favor", "con",
    "para", "una", "los", "las", "del", "sie", "auf", "wie", "ist", "est",
}


def redact_pii(text):
    for rx, token in PII_PATTERNS:
        text = rx.sub(token, text)
    return text


def collapse(text):
    return re.sub(r"\s+", " ", text).strip()


def normalize_text(text):
    """Unicode-normalise, redact PII, lowercase, remove known boilerplate."""
    text = unicodedata.normalize("NFKC", text)
    text = collapse(redact_pii(text)).lower()
    text = re.sub(r"\s--\s", " ", text)
    for pat in BOILERPLATE:
        text = re.sub(pat, " ", text)
    return collapse(text)


def drop_frequent_sentences(texts, share, min_count):
    """Remove sentences repeated across many tickets (e.g. signatures the regexes missed).

    Frequent sentences can also be real content ("Please help."), so the list
    written to boilerplate_dropped.txt must be reviewed.
    """
    splitter = re.compile(r"(?<=[.!?])\s+")
    per_doc = [[s.strip() for s in splitter.split(t) if s.strip()] for t in texts]
    counts = Counter(s for sents in per_doc for s in set(sents))
    threshold = max(min_count, int(share * len(texts)))
    frequent = {s for s, c in counts.items() if c >= threshold and len(s) >= 10}
    cleaned = [collapse(" ".join(s for s in sents if s not in frequent)) for sents in per_doc]
    return cleaned, sorted(frequent)


def embed(texts, mode, seed):
    if mode == "multilingual":
        # Local model, no data leaves the machine. Needed to link e.g. a Spanish
        # and an English ticket about the same bug.
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
        return np.asarray(model.encode(texts, normalize_embeddings=True, show_progress_bar=False))
    # Fallback: character n-grams. Groups by surface form and language more than by meaning.
    X = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True,
                        min_df=1, max_df=0.5).fit_transform(texts)
    k = min(100, X.shape[0] - 1, X.shape[1] - 1)
    if k < 2:
        return normalize(X.toarray())
    return normalize(TruncatedSVD(n_components=k, random_state=seed).fit_transform(X))


def dedupe(texts, vecs, threshold):
    """Union-find over exact (hash) and near (cosine >= threshold) duplicates."""
    n = len(texts)
    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a, b):
        parent[find(a)] = find(b)

    seen = {}
    for i, t in enumerate(texts):
        h = hashlib.sha1(t.encode("utf-8")).hexdigest()
        if h in seen:
            union(i, seen[h])
        else:
            seen[h] = i
    S = vecs @ vecs.T
    for i, j in zip(*np.where(np.triu(S >= threshold, k=1))):
        union(int(i), int(j))
    return np.array([find(i) for i in range(n)])


def cluster(vecs, min_size):
    """HDBSCAN: picks the number of clusters itself; -1 = unclustered."""
    if len(vecs) < min_size:
        return np.full(len(vecs), -1)
    return HDBSCAN(min_cluster_size=min_size).fit_predict(vecs)


def secondary_labels(vecs, labels, threshold):
    """Second-best cluster for tickets that also resemble another topic."""
    cats = sorted({int(x) for x in labels} - {-1})
    out = np.full(len(labels), -1)
    if len(cats) < 2:
        return out
    centroids = normalize(np.vstack([vecs[labels == c].mean(axis=0) for c in cats]))
    sims = vecs @ centroids.T
    for i in range(len(labels)):
        for j in np.argsort(-sims[i]):
            if cats[j] == labels[i]:
                continue
            if sims[i, j] >= threshold:
                out[i] = cats[j]
            break
    return out


def label_clusters(texts, labels, top_n=4):
    """Automatic hint labels: terms common inside a cluster and rare outside it."""
    cv = CountVectorizer(ngram_range=(1, 2), token_pattern=r"(?u)\b[^\W\d_]{3,}\b",
                         stop_words=list(STOPWORDS), min_df=1)
    X = cv.fit_transform(texts)
    B = (X > 0).astype(float).toarray()
    names = cv.get_feature_names_out()
    out = {}
    for c in sorted({int(x) for x in labels} - {-1}):
        m = labels == c
        inside = B[m].mean(axis=0)
        outside = B[~m].mean(axis=0) if (~m).any() else np.zeros(B.shape[1])
        score = inside - outside
        order = np.argsort(-score)
        terms = [names[i] for i in order[:top_n] if score[i] > 0 and inside[i] >= 0.3]
        out[c] = ", ".join(terms) if terms else "(no distinctive terms: review by hand)"
    return out


def stability(rep_vecs, base, min_size, rng, runs=20, frac=0.8):
    """Re-cluster random 80% subsets and compare with the full run (ARI on shared items)."""
    n = len(rep_vecs)
    k = max(2, int(frac * n))
    aris = []
    for _ in range(runs):
        idx = rng.choice(n, size=k, replace=False)
        aris.append(adjusted_rand_score(base[idx], cluster(rep_vecs[idx], min_size)))
    return float(np.mean(aris)), float(np.min(aris))


def silhouette(vecs, labels):
    mask = labels != -1
    labs = labels[mask]
    n_labels = len(set(labs.tolist()))
    if n_labels < 2 or n_labels >= mask.sum():
        return None
    return float(silhouette_score(vecs[mask], labs, metric="cosine"))


def purity(labels, gold):
    mask = labels != -1
    if mask.sum() == 0:
        return None
    total = 0
    for c in set(labels[mask].tolist()):
        total += Counter(gold[labels == c].tolist()).most_common(1)[0][1]
    return float(total / mask.sum())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("--out", default="out")
    ap.add_argument("--id-col", default="ticket_id")
    ap.add_argument("--text-cols", nargs="+", default=["subject", "body"])
    ap.add_argument("--gold-col", default=None, help="optional labels for scoring only")
    ap.add_argument("--embed", choices=["multilingual", "tfidf"], default="tfidf")
    ap.add_argument("--dup-threshold", type=float, default=0.92)
    ap.add_argument("--min-cluster-frac", type=float, default=0.02)
    ap.add_argument("--sec-threshold", type=float, default=0.40)
    ap.add_argument("--boiler-share", type=float, default=0.02)
    ap.add_argument("--boiler-min-count", type=int, default=5)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    rng = np.random.default_rng(args.seed)
    os.makedirs(args.out, exist_ok=True)
    df = pd.read_csv(args.input, dtype=str, keep_default_na=False)
    n = len(df)
    ids = df[args.id_col].tolist()
    raw = [" . ".join(str(v) for v in row) for row in df[args.text_cols].itertuples(index=False)]
    display_all = [collapse(redact_pii(t)) for t in raw]  # what reviewers see: PII redacted, case kept

    clean = [normalize_text(t) for t in raw]
    clean, frequent = drop_frequent_sentences(clean, args.boiler_share, args.boiler_min_count)
    active = [i for i, t in enumerate(clean) if t]  # tickets with no content left are unclustered
    if len(active) < 3:
        raise SystemExit("Fewer than 3 tickets with content: nothing to cluster.")
    act_text = [clean[i] for i in active]
    gold = np.array(df[args.gold_col].tolist(), dtype=object)[active] if args.gold_col else None

    vecs = embed(act_text, args.embed, args.seed)
    roots = dedupe(act_text, vecs, args.dup_threshold)
    uniq, group_of = np.unique(roots, return_inverse=True)
    first = np.full(len(uniq), -1)
    for k, g in enumerate(group_of):
        if first[g] < 0:
            first[g] = k
    reps = first
    weights = np.bincount(group_of)[group_of]  # duplicate count for each ticket
    rep_vecs = vecs[reps]

    min_size = max(3, int(round(args.min_cluster_frac * len(reps))))
    g_labels = cluster(rep_vecs, min_size)
    labels = g_labels[group_of]  # per ticket (duplicates inherit their group's cluster)
    cats = sorted({int(x) for x in labels} - {-1})
    total_w = int(weights.sum())
    noise_share = float(weights[labels == -1].sum() / total_w)

    sec = secondary_labels(vecs, labels, args.sec_threshold)
    names = label_clusters(act_text, labels)

    core, edge = {}, {}
    for c in cats:
        idx = np.flatnonzero(labels == c)
        centre = normalize(vecs[idx].mean(axis=0, keepdims=True))[0]
        order = idx[np.argsort(-(vecs[idx] @ centre))]
        core[c] = order[:3]
        edge[c] = order[-2:][::-1] if len(order) > 4 else order[:0]

    # Sensitivity: does the number of clusters move a lot with the size threshold?
    sweep = []
    for f in [0.5, 1.0, 2.0]:
        ms = max(3, int(round(f * args.min_cluster_frac * len(reps))))
        lab = cluster(rep_vecs, ms)
        sweep.append({"min_cluster_size": ms,
                      "clusters": len(set(lab.tolist()) - {-1}),
                      "unclustered_share_unique": round(float(np.mean(lab == -1)), 3)})

    stab_mean, stab_min = stability(rep_vecs, g_labels, min_size, rng)

    metrics = {
        "embed": args.embed, "tickets": n, "with_content": len(active),
        "unique_after_dedupe": int(len(reps)),
        "duplicate_share": round(1 - len(reps) / len(active), 3),
        "min_cluster_size": min_size, "n_clusters": len(cats),
        "unclustered_share_weighted": round(noise_share, 3),
        "secondary_tagged_share": round(float(np.mean(sec != -1)), 3),
        "silhouette_cosine_clustered_only": silhouette(vecs, labels),
        "stability_ari_mean": round(stab_mean, 3),
        "stability_ari_min": round(stab_min, 3),
        "sweep": sweep,
        "boilerplate_sentences_dropped": len(frequent),
        "config": {"dup_threshold": args.dup_threshold, "sec_threshold": args.sec_threshold,
                   "seed": args.seed},
    }
    if gold is not None:
        metrics["gold_purity_clustered_only"] = purity(labels, gold)
        metrics["gold_ari_incl_unclustered"] = float(adjusted_rand_score(gold, labels))
    with open(os.path.join(args.out, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2, default=float)

    with open(os.path.join(args.out, "boilerplate_dropped.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(frequent) + "\n")

    # Per-ticket assignments (all input rows, including empty ones).
    pos = {i: k for k, i in enumerate(active)}
    rows = []
    for i in range(n):
        base = {"ticket_id": ids[i], "text_redacted": display_all[i]}
        if i not in pos:
            rows.append({**base, "duplicate_of": ids[i], "duplicate_group_size": 1,
                         "cluster": -1, "cluster_label": "(empty after cleaning)",
                         "secondary_cluster": -1, "status": "empty_after_cleaning"})
            continue
        k = pos[i]
        c = int(labels[k])
        rows.append({**base, "duplicate_of": ids[active[reps[group_of[k]]]],
                     "duplicate_group_size": int(weights[k]),
                     "cluster": c,
                     "cluster_label": names.get(c, "(unclustered)"),
                     "secondary_cluster": int(sec[k]),
                     "status": "clustered" if c != -1 else "unclustered"})
    pd.DataFrame(rows).to_csv(os.path.join(args.out, "assignments.csv"), index=False)

    # Blind review sample: 5 per cluster, 10 unclustered, 5 with a secondary topic.
    review, seen = [], set()

    def add(idx_arr, how_many, reason):
        if len(idx_arr) == 0:
            return
        for k in rng.choice(idx_arr, size=min(how_many, len(idx_arr)), replace=False):
            if int(k) in seen:
                continue
            seen.add(int(k))
            review.append({"ticket_id": ids[active[k]], "sample_reason": reason,
                           "text_redacted": display_all[active[k]],
                           "human_topic": "", "human_fit": "(good / partial / wrong)", "notes": ""})

    for c in cats:
        add(np.flatnonzero(labels == c), 5, "cluster")
    add(np.flatnonzero(labels == -1), 10, "unclustered")
    add(np.flatnonzero(sec != -1), 5, "secondary")
    pd.DataFrame(review).to_csv(os.path.join(args.out, "review_sample.csv"), index=False)

    # Human-readable report. Labels here are hints; rename them before reporting.
    L = ["# Ticket clusters (automatic first pass)", "",
         "Labels are generated from frequent terms. Check each cluster against its examples and rename it.", "",
         f"- Tickets: {n} | with content: {len(active)} | unique after dedupe: {len(reps)}",
         f"- Clusters: {len(cats)} | unclustered share (weighted by duplicates): {noise_share:.0%}",
         f"- Size threshold: {min_size} unique tickets", ""]
    for c in cats:
        m = np.flatnonzero(labels == c)
        w = int(weights[m].sum())
        also = Counter(int(s) for s in sec[m] if s != -1).most_common(2)
        L += [f"## Cluster {c}: {names[c]}",
              f"- Size: {w} tickets ({w / total_w:.0%}), {len(m)} unique",
              f"- Also tagged with: " + (", ".join(f"cluster {a} ({b})" for a, b in also) if also else "none"),
              "- Typical examples:"]
        for i in core[c]:
            L.append(f"  - {ids[active[i]]}: {display_all[active[i]]}")
        if len(edge[c]):
            L.append("- Least typical (check for mixed topics):")
            for i in edge[c]:
                L.append(f"  - {ids[active[i]]}: {display_all[active[i]]}")
        L += ["- Human label: ____________  Verdict (coherent / mixed / split / merge): ____________", ""]
    un = np.flatnonzero(labels == -1)
    L += ["## Unclustered", f"{len(un)} unique tickets. Review every run: these hold spam, one-offs and new issues."]
    for i in un[:40]:
        L.append(f"- {ids[active[i]]}: {display_all[active[i]]}")
    with open(os.path.join(args.out, "clusters.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")

    print(json.dumps({k: v for k, v in metrics.items() if k != "sweep"}, indent=2, default=float))
    print(f"Wrote outputs to {os.path.abspath(args.out)}")


if __name__ == "__main__":
    main()
