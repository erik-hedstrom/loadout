"""Turn a generic contacts CSV into a HubSpot contact import file.

Usage: python merge_hubspot.py <input.csv> <output_dir>

Rules:
- Columns are mapped by header name (case-insensitive) to HubSpot contact properties.
- Text is trimmed; phone numbers are kept verbatim (no country codes are added).
- Emails are compared case-insensitively; one contact per email.
- The most complete record in a duplicate group is the base; empty fields are
  filled from the others; differing non-empty values are kept from the base and
  logged to review.csv.
- Records with no or invalid email are written to no_email_contacts.csv.
"""

import csv
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

# (HubSpot import label, internal key, accepted source headers)
FIELDS = [
    ("First Name", "firstname", {"first name", "firstname", "given name"}),
    ("Last Name", "lastname", {"last name", "lastname", "surname", "family name"}),
    ("Email", "email", {"email", "e-mail", "email address"}),
    ("Phone Number", "phone", {"phone", "phone number", "mobile", "telephone"}),
    ("Company Name", "company", {"company", "company name", "organization", "organisation"}),
    ("Job Title", "jobtitle", {"job title", "title", "position"}),
    ("City", "city", {"city"}),
    ("Country/Region", "country", {"country", "country/region", "country region"}),
]
KEYS = [k for _, k, _ in FIELDS]
LABEL = {k: lbl for lbl, k, _ in FIELDS}
IMPORT_HEADER = [LABEL[k] for k in KEYS]

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
EXT_RE = re.compile(r"\s*(?:ext\.?|x)\s*(\d+)\s*$", re.I)


def clean(v):
    """Trim and collapse internal whitespace."""
    return " ".join(v.split())


def phone_key(p):
    """Digits of the main number plus extension, for comparing phones."""
    m = EXT_RE.search(p)
    ext = m.group(1) if m else ""
    main = p[: m.start()] if m else p
    return (re.sub(r"\D", "", main), ext)


def same(key, a, b):
    if key == "phone":
        return phone_key(a) == phone_key(b)
    return a.casefold() == b.casefold()


# ---- read -------------------------------------------------------------
with SRC.open(newline="", encoding="utf-8-sig") as f:
    rows = list(csv.reader(f))
headers, data = rows[0], rows[1:]

colmap = {}
for i, h in enumerate(headers):
    hn = h.strip().lower()
    for _, key, aliases in FIELDS:
        if hn in aliases:
            colmap[i] = key
            break
unmapped_cols = [h for i, h in enumerate(headers) if i not in colmap]
missing_fields = [LABEL[k] for k in KEYS if k not in colmap.values()]

recs, blank_rows, dropped = [], 0, []
for n, raw in enumerate(data, start=2):  # line 1 is the header
    if not any(c.strip() for c in raw):
        blank_rows += 1
        continue
    r = {k: "" for k in KEYS}
    for i, key in colmap.items():
        if i < len(raw):
            r[key] = raw[i].strip() if key == "phone" else clean(raw[i])
    r["_row"] = n
    recs.append(r)
    for i, h in enumerate(headers):
        if i not in colmap and i < len(raw) and raw[i].strip():
            dropped.append((n, h, raw[i].strip()))

# ---- split by email ---------------------------------------------------
held, with_email = [], []
for r in recs:
    if not r["email"]:
        held.append((r, "no email"))
    elif not EMAIL_RE.match(r["email"]):
        held.append((r, "invalid email format"))
    else:
        with_email.append(r)

groups = {}
for r in with_email:
    groups.setdefault(r["email"].casefold(), []).append(r)


def score(r):
    return sum(1 for k in KEYS if r[k])


# ---- merge ------------------------------------------------------------
import_rows, review, merge_log = [], [], []

for members in groups.values():
    # Base = most complete; ties go to a phone with a + country prefix, then to the earlier row.
    order = sorted(members, key=lambda r: (-score(r), not r["phone"].startswith("+"), r["_row"]))
    base = order[0]
    merged = {k: base[k] for k in KEYS}
    actions = []

    for m in order[1:]:
        if m["email"] != merged["email"]:
            actions.append(f"email variant '{m['email']}' (row {m['_row']}) matched case-insensitively")
        for k in KEYS:
            if k == "email" or not m[k]:
                continue
            if not merged[k]:
                merged[k] = m[k]
                actions.append(f"{LABEL[k]} filled from row {m['_row']}")
            elif not same(k, merged[k], m[k]):
                review.append({
                    "type": "conflict",
                    "email": merged["email"],
                    "rows": f"{base['_row']},{m['_row']}",
                    "field": LABEL[k],
                    "value_kept": merged[k],
                    "value_other": m[k],
                    "note": f"Kept row {base['_row']} value; confirm which is correct",
                })
                actions.append(f"{LABEL[k]} CONFLICT with row {m['_row']} (kept base value)")

    if len(members) > 1:
        merge_log.append({
            "email": merged["email"],
            "rows_merged": ",".join(str(m["_row"]) for m in members),
            "base_row": base["_row"],
            "actions": "; ".join(actions) if actions else "identical after normalisation",
        })

    ph = merged["phone"]
    if ph and not ph.startswith("+"):
        note = ("phone starts with 00 international prefix; not converted"
                if ph.startswith("00") else
                "phone has no country code; not guessed, add manually if needed")
        review.append({
            "type": "phone format",
            "email": merged["email"],
            "rows": str(base["_row"]),
            "field": "Phone Number",
            "value_kept": ph,
            "value_other": "",
            "note": note,
        })

    import_rows.append((base["_row"], {LABEL[k]: merged[k] for k in KEYS}))

import_rows.sort(key=lambda x: x[0])

for n, h, v in dropped:
    review.append({
        "type": "unmapped column",
        "email": "",
        "rows": str(n),
        "field": h,
        "value_kept": v,
        "value_other": "",
        "note": "Not mapped to a HubSpot contact property; not imported",
    })

# ---- write ------------------------------------------------------------
def write(name, header, rows_):
    with (OUT / name).open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=header)
        w.writeheader()
        w.writerows(rows_)


write("hubspot_import.csv", IMPORT_HEADER, [row for _, row in import_rows])

held_out = []
for r, reason in held:
    row = {"row": r["_row"], "reason": reason}
    row.update({LABEL[k]: r[k] for k in KEYS})
    held_out.append(row)
write("no_email_contacts.csv", ["row", "reason"] + IMPORT_HEADER, held_out)

write("review.csv",
      ["type", "email", "rows", "field", "value_kept", "value_other", "note"], review)
write("merge_log.csv", ["email", "rows_merged", "base_row", "actions"], merge_log)

# ---- summary ----------------------------------------------------------
n_conflicts = sum(1 for x in review if x["type"] == "conflict")
n_phone_flags = sum(1 for x in review if x["type"] == "phone format")
n_ext = sum(1 for _, row in import_rows if EXT_RE.search(row["Phone Number"]))
n_plus = sum(1 for _, row in import_rows if row["Phone Number"].startswith("+"))
n_groups_dup = sum(1 for m in groups.values() if len(m) > 1)
dup_rows = len(with_email) - len(groups)

L = []
L.append("# HubSpot import summary\n")
L.append(f"Source: `{SRC.name}`\n")
L.append("## Counts\n")
L.append(f"- Input rows: {len(recs)} (blank rows skipped: {blank_rows})")
L.append(f"- Rows with a usable email: {len(with_email)}")
L.append(f"- Held back (no or invalid email): {len(held)} -> `no_email_contacts.csv`")
L.append(f"- Unique email addresses (import rows): {len(groups)}")
L.append(f"- Duplicate rows removed: {dup_rows} across {n_groups_dup} email groups -> `merge_log.csv`")
L.append(f"- Conflicting values flagged: {n_conflicts}")
L.append(f"- Phone numbers without a leading + (not guessed): {n_phone_flags}")
L.append(f"- Phones with a + country prefix: {n_plus}; with extension: {n_ext}\n")

L.append("## Column mapping\n")
L.append("| Source header | HubSpot property |")
L.append("|---|---|")
for i, key in sorted(colmap.items()):
    L.append(f"| {headers[i]} | {LABEL[key]} |")
L.append("")
L.append(f"- HubSpot fields with no source column: {', '.join(missing_fields) or 'none'}")
L.append(f"- Unmapped source columns (not imported): {', '.join(unmapped_cols) or 'none'}\n")

L.append("## Items for review\n")
if not review and not held:
    L.append("None.")
for x in review:
    if x["type"] == "conflict":
        L.append(f"- **Conflict** {x['email']} ({x['field']}, rows {x['rows']}): kept `{x['value_kept']}`, other `{x['value_other']}`")
    elif x["type"] == "phone format":
        L.append(f"- **Phone** {x['email']} (row {x['rows']}): `{x['value_kept']}` - {x['note']}")
    elif x["type"] == "unmapped column":
        L.append(f"- **Unmapped data** row {x['rows']} ({x['field']}): `{x['value_kept']}` - not imported")
for r, reason in held:
    L.append(f"- **Held back** row {r['_row']}: {reason}")
L.append("")

(OUT / "summary.md").write_text("\n".join(L) + "\n", encoding="utf-8")
print(f"Wrote {len(import_rows)} import rows, {len(held)} held back, {len(review)} review items to {OUT}")
