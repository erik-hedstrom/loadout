#!/usr/bin/env python3
"""Group unlabeled support tickets into topics without fixing the number of topics.

Usage:
  python cluster_pipeline.py --input sample_tickets.csv --out results \
      --manual-labels manual_labels.csv
  python cluster_pipeline.py --input tickets.csv --out results --embed sbert

Needs: pandas, numpy, scikit-learn >= 1.3 (HDBSCAN).
Optional for --embed sbert: sentence-transformers (multilingual model).

STATUS: written but NOT executed. The authoring session had no Python runner.
Run it once on sample_tickets.csv before trusting it on real data.

Outputs in --out:
  assignments.csv  one row per ticket: cluster, duplicate/noise flags, redacted text
  clusters.csv     one row per cluster: size (counting duplicates), top terms, examples
  sweep.csv        metrics for several min_cluster_size values
  metrics.json     chosen-run metrics, stability, and comparison with manual labels
Cluster -1 = HDBSCAN noise (review). Cluster -2 = excluded before clustering
(out-of-office, empty or boilerplate-only, exact duplicate of an earlier ticket).
"""
import argparse
import hashlib
import json
import os
import re

import numpy as np
import pandas as pd
from sklearn.cluster import HDBSCAN
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score, silhouette_score
from sklearn.preprocessing import normalize

# ---------- 1. Redaction and cleaning -------------------------------------------
# Order matters: long card/IBAN patterns run before the broader phone pattern.
PII_PATTERNS = [
    ("EMAIL", re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")),
    ("IBAN", re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{2,4}){3,8}\b")),
    ("CARD", re.compile(r"(?i)(?:ending in|ending|endend auf|terminada en|se terminant par)\s*\d{4}\b")),
    ("PAN", re.compile(r"\b(?:\d[ -]?){13,19}\b")),
    ("PHONE", re.compile(r"(?<![\w.])\+?\d[\d\s().-]{6,}\d(?![\w.])")),  # digit count checked below
]
# Not covered: free-text passwords and account secrets. Add a dedicated check if they occur.

URL = re.compile(r"https?://\S+")
# Lines where quoted history or a forwarded message starts. Everything after is cut.
CUT_MARKERS = re.compile(
    r"(?im)^(>|on .*wrote:|am .*schrieb.*:|el .*escribi.*:|le .*a écrit.*:"
    r"|-{2,} ?original message|von:.*|sent from my .*|gesendet von .*)"
)
# Sign-off lines. Everything from here on is treated as signature.
SIGNOFF = re.compile(
    r"(?im)^(mit freundlichen.*|best regards|kind regards|regards|thanks|thank you|sincerely"
    r"|saludos|cordialement|viele gr.*|gracias)[,!.]?[ \t]*$"
)
OOO = re.compile(
    r"(?i)out of (the )?office|automatic reply|auto-?reply|abwesenheit|au.er haus"
    r"|fuera de la oficina|absent du bureau|currently out"
)
MIN_WORDS = 3
NEAR_DUP_COSINE = 0.90

STOP = set(
    "the and for with that this from have has not are but was were can cant just please would "
    "could your you our my we it is to of in on at be or an a la el los las le les und die der "
    "das ist nicht ich wir es por para con una un que no se mi mein dem den des du et est pas "
    "je ne sie den ein eine".split()
)


def redact(text):
    """Replace PII with tokens. Returns (text, counts) so the audit can say what was removed."""
    counts = {}
    for label, pat in PII_PATTERNS:
        def repl(m, label=label):
            s = m.group(0)
            if label == "PHONE" and sum(ch.isdigit() for ch in s) < 9:
                return s  # dates such as 2026-10-02 or short numbers are not phone numbers
            counts[label] = counts.get(label, 0) + 1
            return f"[{label}]"
        text = pat.sub(repl, text)
    return text, counts


def clean(text):
    text = URL.sub(" ", text)
    m = CUT_MARKERS.search(text)
    if m:
        text = text[:m.start()]
    m = SIGNOFF.search(text)
    if m:
        text = text[:m.start()]
    return re.sub(r"\s+", " ", text).strip()


def dedupe_key(text):
    return hashlib.sha1(re.sub(r"[\W_]+", " ", text.lower()).strip().encode("utf-8")).hexdigest()


# ---------- 2. Representation ---------------------------------------------------
def embed(texts, mode):
    """Return unit-length vectors. Cosine similarity = dot product."""
    if mode == "sbert":
        from sentence_transformers import SentenceTransformer  # optional dependency
        model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
        return normalize(np.asarray(model.encode(texts, show_progress_bar=False)))
    # Default: character n-grams (language-agnostic, tolerant of typos), reduced with SVD.
    X = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True).fit_transform(texts)
    k = min(100, X.shape[0] - 1, X.shape[1] - 1)
    if k < 2:
        return normalize(X.toarray())
    return normalize(TruncatedSVD(n_components=k, random_state=0).fit_transform(X))


# ---------- 3. Clustering and evaluation ----------------------------------------
def cluster(Z, min_cluster_size):
    if min_cluster_size > len(Z):
        raise ValueError(f"min_cluster_size={min_cluster_size} exceeds {len(Z)} tickets")
    # Euclidean distance on unit vectors ranks neighbours the same way as cosine.
    return HDBSCAN(min_cluster_size=min_cluster_size, metric="euclidean").fit_predict(Z)


def cluster_metrics(Z, labels):
    ok = labels != -1
    ids = sorted(set(labels[ok].tolist()))
    out = {"n_clusters": len(ids), "noise_share": float(1 - ok.mean())}
    if len(ids) >= 2 and ok.sum() > len(ids):
        out["silhouette_cosine"] = float(silhouette_score(Z[ok], labels[ok], metric="cosine"))
    if len(ids) >= 2:
        C = normalize(np.vstack([Z[labels == c].mean(axis=0) for c in ids]))
        S = C @ C.T
        out["max_centroid_similarity"] = float(S[np.triu_indices(len(ids), 1)].max())
    return out


def stability(Z, base, min_cluster_size, runs=20, frac=0.8, seed=0):
    """Re-cluster random 80% subsets; compare with the full-data labels on shared, non-noise points."""
    rng = np.random.default_rng(seed)
    n = len(Z)
    m = min(n, max(min_cluster_size, int(frac * n)))
    scores = []
    for _ in range(runs):
        idx = rng.choice(n, size=m, replace=False)
        sub = cluster(Z[idx], min_cluster_size)
        keep = (sub != -1) & (base[idx] != -1)
        if keep.sum() >= 2 and len(set(base[idx][keep].tolist())) > 1:
            scores.append(adjusted_rand_score(base[idx][keep], sub[keep]))
    if not scores:
        return float("nan"), float("nan")
    return float(np.mean(scores)), float(np.std(scores))


def label_clusters(texts, labels, top_n=6):
    """Name each cluster by its most distinctive words (class-based TF-IDF)."""
    docs = pd.DataFrame({"t": texts, "c": labels})
    docs = docs[docs.c != -1]
    if docs.empty:
        return {}
    big = docs.groupby("c")["t"].apply(" ".join)
    cv = CountVectorizer(token_pattern=r"(?u)\b[^\W\d_]{3,}\b", stop_words=sorted(STOP))
    X = cv.fit_transform(big.values).toarray().astype(float)
    tf = X / np.maximum(X.sum(axis=1, keepdims=True), 1)
    df_ = (X > 0).sum(axis=0)
    score = tf * np.log(1 + len(big) / np.maximum(df_, 1))
    vocab = np.array(cv.get_feature_names_out())
    return {int(c): ", ".join(vocab[np.argsort(-score[i])[:top_n]]) for i, c in enumerate(big.index)}


# ---------- 4. Main -------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--out", default="results")
    ap.add_argument("--id-col", default="ticket_id")
    ap.add_argument("--text-cols", nargs="+", default=["subject", "body"])
    ap.add_argument("--embed", choices=["tfidf", "sbert"], default="tfidf")
    ap.add_argument("--min-cluster-size", type=int, default=4)
    ap.add_argument("--sweep", nargs="+", type=int, default=[3, 4, 6, 8])
    ap.add_argument("--stability-runs", type=int, default=20)
    ap.add_argument("--manual-labels", default=None)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    df = pd.read_csv(a.input, dtype=str).fillna("")
    if df[a.id_col].duplicated().any():
        raise SystemExit("ticket IDs must be unique")

    # 4a. Clean, redact, flag. Raw text is never written to the outputs.
    raw = df[a.text_cols].apply(lambda r: "\n".join(r.astype(str)), axis=1)
    df["ooo_flag"] = raw.str.contains(OOO)
    cleaned, pii = [], []
    for t in raw:
        c, counts = redact(clean(t))
        cleaned.append(c)
        pii.append(";".join(f"{k}:{v}" for k, v in counts.items()))
    df["clean_text"] = cleaned
    df["pii_redacted"] = pii

    # 4b. Exact duplicates: keep the first, point later copies at it.
    df["dup_of"] = ""
    first = {}
    for i, t in zip(df.index, df["clean_text"]):
        if not t:
            continue
        k = dedupe_key(t)
        if k in first:
            df.at[i, "dup_of"] = df.at[first[k], a.id_col]
        else:
            first[k] = i

    # 4c. Exclusions before clustering.
    df["noise_reason"] = ""
    df.loc[df["ooo_flag"], "noise_reason"] = "out_of_office"
    short = (df["noise_reason"] == "") & (df["clean_text"].str.split().str.len().fillna(0) < MIN_WORDS)
    df.loc[short, "noise_reason"] = "empty_or_boilerplate"

    work = df[(df["noise_reason"] == "") & (df["dup_of"] == "")].reset_index(drop=True)
    texts = work["clean_text"].tolist()
    if len(work) < 3:
        raise SystemExit("too few unique tickets to cluster")
    Z = embed(texts, a.embed)

    # 4d. Near-duplicates are reported, not removed (they still count as volume).
    S = Z @ Z.T
    np.fill_diagonal(S, 0)
    near = [""] * len(work)
    for i in range(len(work)):
        j = int(S[i].argmax())
        if S[i, j] >= NEAR_DUP_COSINE:
            near[i] = f"{work.at[j, a.id_col]} ({S[i, j]:.2f})"
    work["near_dup_of"] = near

    # 4e. Sweep min_cluster_size instead of assuming a topic count.
    sweep_rows = []
    for mcs in sorted(set(a.sweep)):
        if mcs > len(Z):
            continue
        row = cluster_metrics(Z, cluster(Z, mcs))
        row["min_cluster_size"] = mcs
        sweep_rows.append(row)
    pd.DataFrame(sweep_rows).to_csv(os.path.join(a.out, "sweep.csv"), index=False)

    # 4f. Final run, stability, and labels.
    labels = cluster(Z, a.min_cluster_size)
    metrics = cluster_metrics(Z, labels)
    metrics["min_cluster_size"] = a.min_cluster_size
    m_mean, m_sd = stability(Z, labels, a.min_cluster_size, runs=a.stability_runs)
    metrics["stability_ari_mean"], metrics["stability_ari_sd"] = m_mean, m_sd
    terms = label_clusters(texts, labels)

    # Counts include exact duplicates, so cluster sizes reflect real volume.
    dup_n = df.loc[df["dup_of"] != "", "dup_of"].value_counts()
    work["n_tickets"] = 1 + work[a.id_col].map(dup_n).fillna(0).astype(int)
    work["cluster"] = labels

    rows = []
    for c in sorted(set(labels.tolist()) - {-1}):
        idx = np.where(labels == c)[0]
        cent = normalize(Z[idx].mean(axis=0, keepdims=True))[0]
        order = idx[np.argsort(-(Z[idx] @ cent))]
        rows.append({
            "cluster": int(c),
            "unique_tickets": int(len(idx)),
            "tickets_incl_duplicates": int(work.loc[idx, "n_tickets"].sum()),
            "top_terms": terms.get(int(c), ""),
            "example_ids": ";".join(work.loc[order[:3], a.id_col].astype(str)),
            "example_text": " || ".join(texts[k][:160] for k in order[:2]),
        })
    pd.DataFrame(rows).to_csv(os.path.join(a.out, "clusters.csv"), index=False)

    # 4g. Write assignments. Duplicates inherit their original's cluster.
    cl = dict(zip(work[a.id_col], labels))
    df["cluster"] = df[a.id_col].map(cl)
    has_dup = df["dup_of"] != ""
    df.loc[has_dup, "cluster"] = df.loc[has_dup, "dup_of"].map(cl)
    df["cluster"] = df["cluster"].fillna(-2).astype(int)
    near_map = dict(zip(work[a.id_col], work["near_dup_of"]))
    df["near_dup_of"] = df[a.id_col].map(near_map).fillna("")
    out_cols = [a.id_col, "cluster", "noise_reason", "dup_of", "near_dup_of", "pii_redacted", "clean_text"]
    df[out_cols].to_csv(os.path.join(a.out, "assignments.csv"), index=False)

    # 4h. Compare with manual labels if provided (primary topic only).
    if a.manual_labels:
        ml = pd.read_csv(a.manual_labels, dtype=str).fillna("")
        j = df[[a.id_col, "cluster"]].merge(ml[[a.id_col, "primary_topic"]], on=a.id_col)
        j = j[(j["primary_topic"] != "") & (j["cluster"] != -2)]
        kept = j[j["cluster"] >= 0]
        purity = (kept.groupby("cluster")["primary_topic"]
                  .agg(lambda s: s.value_counts().iloc[0]).sum() / max(len(kept), 1))
        metrics["vs_manual"] = {
            "n_compared": int(len(j)),
            "ARI_incl_noise": float(adjusted_rand_score(j["primary_topic"], j["cluster"])),
            "NMI_incl_noise": float(normalized_mutual_info_score(j["primary_topic"], j["cluster"])),
            "purity_non_noise": float(purity),
            "noise_share": float((j["cluster"] == -1).mean()),
        }

    with open(os.path.join(a.out, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
