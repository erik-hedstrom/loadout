#!/usr/bin/env python3
"""Compare two sanitized environment snapshots and classify each difference.

Usage (run with -I so no local modules shadow the stdlib):
    python -I compare_envs.py <prod.json> <staging.json> <out.md>

Snapshots must contain presence and references for secrets only, never values.
Every difference not listed in INTENTIONAL is marked REVIEW.
"""
import json
import re
import sys

MISSING = object()

# Differences expected by design. Matched on dotted-path prefix.
# Each entry still gets a sanity check in the report; this only means
# "a reason has been recorded", not "verified".
INTENTIONAL = {
    "environment": "label",
    "captured_at": "timestamp",
    "app.version": "staging runs a release candidate ahead of prod",
    "app.build_sha": "different builds expected",
    "app.node_env": "environment label",
    "app.log_level": "debug logging expected in staging",
    "infra.cluster": "separate cluster",
    "infra.replicas": "capacity sized per environment",
    "infra.autoscaling": "autoscaling only in prod by design",
    "infra.resources": "capacity sized per environment",
    "infra.db.tier": "capacity sized per environment",
    "infra.cache.tier": "capacity sized per environment",
    "networking.public_host": "separate hostnames",
    "networking.cors_origins": "staging needs its own app origin",
    "permissions.service_account": "separate identities",
    "secrets.PAYMENT_API_KEY.ref": "sandbox key in staging",
    "deploy.last_deployed": "timestamp",
    "deploy.pipeline": "separate pipelines",
}

SECRET_FIELDS = {"present", "source", "ref", "version"}
SECRET_LIKE = re.compile(r"(sk_(live|test)_|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}|-----BEGIN )")
IPV4 = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b")
PROJECT = re.compile(r"(projects/|sm://)[^/\s]+")
# Project/cluster IDs differ by design; ignore them when deciding "same or different".
NORMALIZE = re.compile(r"<(PROJECT|CLUSTER)_\w+>|projects/[^/\s]+|sm://[^/\s]+")


def norm(value):
    return NORMALIZE.sub("<ID>", value) if isinstance(value, str) else value


def flatten(obj, prefix=""):
    out = {}
    if isinstance(obj, dict):
        for key, value in obj.items():
            out.update(flatten(value, f"{prefix}.{key}" if prefix else key))
    else:
        out[prefix] = obj
    return out


def sanitize(value):
    if value is MISSING:
        return "<MISSING>"
    text = json.dumps(value) if isinstance(value, (list, dict)) else str(value)
    if SECRET_LIKE.search(text):
        return "<REDACTED-SECRET-LIKE>"
    text = IPV4.sub("<IP>", text)
    text = PROJECT.sub(r"\1<PROJECT>", text)
    return text.replace("|", "\\|")


def classify(path):
    for prefix, reason in INTENTIONAL.items():
        if path == prefix or path.startswith(prefix + "."):
            return "INTENTIONAL", reason
    return "REVIEW", "no recorded reason"


def load(path):
    with open(path, encoding="utf-8") as handle:
        return flatten(json.load(handle))


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    prod, stg = load(sys.argv[1]), load(sys.argv[2])
    rows = []
    for path in sorted(set(prod) | set(stg)):
        # Only presence/reference fields are allowed for secrets; anything else is dropped.
        if path.startswith("secrets.") and path.rsplit(".", 1)[-1] not in SECRET_FIELDS:
            continue
        p = prod.get(path, MISSING)
        s = stg.get(path, MISSING)
        if norm(p) == norm(s):
            continue
        kind, reason = classify(path)
        if MISSING in (p, s) and kind == "REVIEW":
            kind = "MISSING-IN-ONE"
        rows.append((kind, path, sanitize(p), sanitize(s), reason))

    order = {"REVIEW": 0, "MISSING-IN-ONE": 1, "INTENTIONAL": 2}
    rows.sort(key=lambda r: (order[r[0]], r[1]))

    lines = [
        "| Class | Path | Production | Staging | Reason |",
        "|---|---|---|---|---|",
    ]
    lines += [f"| {k} | `{p}` | {a} | {b} | {r} |" for k, p, a, b, r in rows]
    counts = {k: sum(1 for r in rows if r[0] == k) for k in order}
    lines.append("")
    lines.append(f"Counts: {counts}")

    with open(sys.argv[3], "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    print(f"Wrote {len(rows)} differences to {sys.argv[3]}")


if __name__ == "__main__":
    main()
