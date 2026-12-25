#!/usr/bin/env python3
"""Read-only comparison of two environment config exports (sanitized Markdown output).

Run with -I and absolute paths:
  python -I compare_envs.py <production.json> <staging.json> <intentional_differences.json> <out.md>

Inputs are JSON exports containing configuration and secret METADATA only.
The secrets section is schema-checked; any value that looks like a credential
is withheld before anything is printed. Raw values are compared in memory but
never written to the report: sensitive identifiers become stable placeholders
(the same placeholder always means the same underlying value within one run).

Classification per key:
  same                   values identical
  intentional            allowlisted with the expected value on each side
  env-scoped-id          differs only by environment-specific project/env names
  drift-from-allowlist   allowlisted, but the current values no longer match the allowlist
  missing-in-staging / missing-in-production
  unexplained            differs and is not explained by anything above (investigate)
"""
import json
import re
import sys
from pathlib import Path

MISSING = object()
WITHHELD = "<WITHHELD>"
ALLOWED_SECRET_FIELDS = {"present", "ref", "version", "resolved_version", "rotated_at"}

# Credential-looking content. Matches are withheld, never printed.
SUSPECT = [
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"(?i)\b(password|passwd|secret|token|api[_-]?key)\s*[=:]\s*\S{6,}"),
]

# Most specific prefixes first. Mechanical triage only; the report re-ranks by hypothesis.
PRIORITY = [
    ("secrets.", "P1"), ("permissions.", "P1"), ("networking.", "P1"),
    ("deployment.image", "P1"), ("app.EXPORT", "P1"),
    ("dependencies.", "P2"), ("infrastructure.", "P2"),
    ("feature_flags.", "P2"), ("deployment.", "P2"),
]

STATUS_ORDER = {
    "unexplained": 0, "drift-from-allowlist": 1, "missing-in-staging": 2,
    "missing-in-production": 3, "env-scoped-id": 4, "intentional": 5,
}


class Redactor:
    """One stable placeholder per distinct sensitive value, per run."""

    def __init__(self):
        self._seen = {}
        self._count = {}

    def __call__(self, kind, value):
        if (kind, value) not in self._seen:
            n = self._count.get(kind, 0) + 1
            self._count[kind] = n
            self._seen[(kind, value)] = f"<{kind}-{n:02d}>"
        return self._seen[(kind, value)]


def redact(text, R):
    if text == WITHHELD or any(p.search(text) for p in SUSPECT):
        return WITHHELD
    text = re.sub(r"\b\d{12}\b", lambda m: R("account", m.group()), text)
    text = re.sub(r"\bproj-[a-z0-9-]+", lambda m: R("project", m.group()), text)
    text = re.sub(r"\bconn-[a-z0-9-]+", lambda m: R("connector", m.group()), text)
    text = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", lambda m: R("ip", m.group()), text)
    return text


def normalize(v):
    """Strip environment-scoped identifiers so env-only differences can be recognised."""
    if not isinstance(v, str):
        return v
    v = re.sub(r"\bproj-[a-z0-9-]+", "PROJ", v)
    v = re.sub(r"\b(production|prod|staging|stg)\b", "ENV", v)
    return v


def canon(v):
    return json.dumps(v, sort_keys=True) if isinstance(v, (list, dict)) else v


def flatten(obj, prefix=""):
    out = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            out.update(flatten(v, f"{prefix}.{k}" if prefix else k))
    elif isinstance(obj, list):
        out[prefix] = json.dumps(obj, sort_keys=True)
    else:
        out[prefix] = obj
    return out


def load_env(doc, label, notes):
    doc = json.loads(json.dumps(doc))  # work on a copy
    for name, fields in doc.get("secrets", {}).items():
        for field in list(fields):
            if field not in ALLOWED_SECRET_FIELDS:
                notes.append(f"{label}: secrets.{name}.{field} is outside the metadata schema; value withheld")
                fields[field] = WITHHELD
    flat = flatten(doc)
    for k, v in flat.items():
        if isinstance(v, str) and any(p.search(v) for p in SUSPECT):
            notes.append(f"{label}: `{k}` looks like a credential; value withheld")
            flat[k] = WITHHELD
    return flat


def priority(key):
    for prefix, pr in PRIORITY:
        if key.startswith(prefix):
            return pr
    return "P3"


def classify(key, p, s, allow):
    if p == s:
        return "same"
    entry = allow.get(key)
    if entry and entry.get("ignore"):
        return "ignored"
    if p is MISSING:
        return "missing-in-production"
    if s is MISSING:
        return "missing-in-staging"
    if entry:
        ok = canon(entry.get("production")) == canon(p) and canon(entry.get("staging")) == canon(s)
        return "intentional" if ok else "drift-from-allowlist"
    if normalize(p) == normalize(s):
        return "env-scoped-id"
    return "unexplained"


def fmt(v, R):
    if v is MISSING:
        return "_absent_"
    if v is None:
        return "null"
    text = redact(str(v), R)
    return text.replace("|", "\\|") or '""'


def main(argv):
    if len(argv) != 5:
        print(__doc__.strip())
        return 2
    prod_p, stg_p, allow_p, out_p = (Path(a) for a in argv[1:])
    notes = []
    prod = load_env(json.loads(prod_p.read_text(encoding="utf-8")), "production", notes)
    stg = load_env(json.loads(stg_p.read_text(encoding="utf-8")), "staging", notes)
    allow = {e["key"]: e for e in json.loads(allow_p.read_text(encoding="utf-8"))}

    R = Redactor()
    counts, rows = {}, []
    for key in sorted(set(prod) | set(stg)):
        p = prod.get(key, MISSING)
        s = stg.get(key, MISSING)
        status = classify(key, p, s, allow)
        counts[status] = counts.get(status, 0) + 1
        if status in ("same", "ignored"):
            continue
        rows.append((priority(key), STATUS_ORDER[status], key, status, p, s))
    rows.sort(key=lambda r: (r[0], r[1], r[2]))

    lines = [
        "# Staging vs production: sanitized configuration comparison",
        "",
        f"Inputs: `{prod_p.name}` (production), `{stg_p.name}` (staging), allowlist `{allow_p.name}`.",
        "Read-only. Secret values were never present in the inputs; credential-like content is withheld.",
        "Placeholders such as `<project-01>` are consistent within this report: the same placeholder means the same underlying value.",
        "",
        "## Summary",
        "",
        "| Status | Count |",
        "|---|---|",
    ]
    for status in STATUS_ORDER:
        lines.append(f"| {status} | {counts.get(status, 0)} |")
    lines.append(f"| same | {counts.get('same', 0)} |")
    lines += [
        "",
        "## Differences (sorted by mechanical priority, then status)",
        "",
        "| Priority | Key | Status | Production | Staging |",
        "|---|---|---|---|---|",
    ]
    for pri, _, key, status, p, s in rows:
        lines.append(f"| {pri} | `{redact(key, R)}` | {status} | {fmt(p, R)} | {fmt(s, R)} |")
    lines += ["", "## Schema and withheld-value notes", ""]
    lines += [f"- {n}" for n in notes] or ["- None."]
    out_p.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"Wrote {out_p}")
    for status, n in sorted(counts.items(), key=lambda kv: STATUS_ORDER.get(kv[0], 99)):
        print(f"  {status}: {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
