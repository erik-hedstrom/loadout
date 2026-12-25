#!/usr/bin/env python3
"""Turn a contacts CSV into HubSpot-ready contact import files.

Usage:
    python build_hubspot_import.py INPUT_CSV OUTPUT_DIR

Writes hubspot_import.csv, contacts_without_email.csv, duplicates_review.csv,
merge_log.csv, data_issues.csv and summary.md into OUTPUT_DIR.
"""
import csv
import os
import re
import sys
from collections import OrderedDict

HUBSPOT_COLS = ["firstname", "lastname", "email", "phone",
                "company", "jobtitle", "city", "country"]

# normalised source header -> HubSpot contact property (internal name)
HEADER_MAP = {
    "first name": "firstname", "firstname": "firstname", "given name": "firstname",
    "last name": "lastname", "lastname": "lastname", "surname": "lastname",
    "family name": "lastname",
    "email": "email", "email address": "email", "e-mail": "email",
    "phone": "phone", "phone number": "phone", "mobile phone": "phone",
    "mobile": "phone", "telephone": "phone",
    "company": "company", "company name": "company",
    "organization": "company", "organisation": "company",
    "job title": "jobtitle", "jobtitle": "jobtitle", "title": "jobtitle",
    "position": "jobtitle",
    "city": "city", "town": "city",
    "country": "country", "country/region": "country", "country region": "country",
}

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
EXT_RE = re.compile(r"\s*(?:ext\.?|extension|x)\s*(\d+)\s*$", re.IGNORECASE)
PHONE_CHARS_RE = re.compile(r"[\d\s+\-().]+")


def ws(value):
    """Trim surrounding whitespace and collapse internal runs of spaces."""
    return re.sub(r"\s+", " ", value or "").strip()


def split_ext(phone):
    m = EXT_RE.search(phone)
    if m:
        return phone[:m.start()], m.group(1)
    return phone, ""


def phone_key(phone):
    """Comparison key only. The stored phone value is never rewritten."""
    main, ext = split_ext(phone)
    s = main.strip()
    digits = re.sub(r"\D", "", s)
    if s.startswith("00"):  # 00 is an international prefix, equivalent to +
        digits = digits[2:]
    return digits + ("x" + ext if ext else "")


def phone_issues(phone):
    if not phone:
        return []
    main, _ = split_ext(phone)
    s = main.strip()
    issues = []
    if not PHONE_CHARS_RE.fullmatch(s):
        issues.append("unexpected characters in phone")
    if not (s.startswith("+") or s.startswith("00")):
        issues.append("no country code (not guessed; left as entered)")
        bare = re.sub(r"[\s\-().]", "", s)
        if bare.isdigit() and len(bare) in (9, 10) and not bare.startswith("0"):
            issues.append("may have lost a leading zero in a spreadsheet; verify")
    return issues


def same_value(field, a, b):
    if field == "phone":
        return phone_key(a) == phone_key(b)
    return a.casefold() == b.casefold()


def write_csv(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)

    with open(src, newline="", encoding="utf-8-sig") as fh:
        reader = csv.reader(fh)
        header = next(reader)

        col_idx, mapped_idx, unmapped, mapping_lines = {}, set(), [], []
        for i, h in enumerate(header):
            target = HEADER_MAP.get(ws(h).lower())
            if target and target not in col_idx:
                col_idx[target] = i
                mapped_idx.add(i)
                mapping_lines.append(f"{h.strip()} -> {target}")
            elif target:
                unmapped.append(f"{h.strip()} (duplicate of {target}, ignored)")
            else:
                unmapped.append(h.strip())
        missing = [c for c in HUBSPOT_COLS if c not in col_idx]

        records, issues = [], []
        for lineno, raw in enumerate(reader, start=2):  # line 1 is the header
            if not any(cell.strip() for cell in raw):
                continue
            rec = {"_row": lineno}
            for f in HUBSPOT_COLS:
                i = col_idx.get(f)
                rec[f] = ws(raw[i]) if i is not None and i < len(raw) else ""
            rec["_extra"] = "; ".join(
                f"{ws(h)}: {ws(raw[i])}" for i, h in enumerate(header)
                if i not in mapped_idx and i < len(raw) and raw[i].strip())

            raw_email = rec["email"]
            rec["_raw_email"] = raw_email
            rec["email"] = raw_email.lower()
            rec["_reason"] = ""
            if raw_email and not EMAIL_RE.match(rec["email"]):
                issues.append([lineno, raw_email, "email", raw_email,
                               "invalid email format; treated as no email"])
                rec["email"] = ""
                rec["_reason"] = "invalid email"
            elif not raw_email:
                rec["_reason"] = "no email"

            for msg in phone_issues(rec["phone"]):
                issues.append([lineno, rec["email"] or raw_email, "phone",
                               rec["phone"], msg])
            records.append(rec)

        groups, no_email = OrderedDict(), []
        for rec in records:
            if rec["email"]:
                groups.setdefault(rec["email"], []).append(rec)
            else:
                no_email.append(rec)

        import_rows, review, merge_log = [], [], []
        dup_groups = dup_rows = filled_count = conflict_count = 0

        for email, recs in groups.items():
            if len(recs) == 1:
                rec = recs[0]
                rec["_rows"] = str(rec["_row"])
                import_rows.append(rec)
                continue

            dup_groups += 1
            dup_rows += len(recs) - 1
            # most complete record wins; ties go to the earlier row
            keep = max(recs, key=lambda r: sum(1 for f in HUBSPOT_COLS if r[f]))
            merged = dict(keep)
            filled, conflicts = [], []
            for other in recs:
                if other is keep:
                    continue
                for f in HUBSPOT_COLS:
                    v = other[f]
                    if f == "email" or not v:
                        continue
                    if not merged[f]:
                        merged[f] = v
                        filled.append(f"{f} from row {other['_row']}")
                    elif not same_value(f, merged[f], v):
                        conflicts.append((f, merged[f], v, other["_row"]))

            merged["_rows"] = ", ".join(str(r["_row"]) for r in recs)
            extras = []
            for r in recs:
                if r["_extra"] and r["_extra"] not in extras:
                    extras.append(r["_extra"])
            merged["_extra"] = " | ".join(extras)
            import_rows.append(merged)

            filled_count += len(filled)
            conflict_count += len(conflicts)
            for f, kept, alt, alt_row in conflicts:
                review.append([email, merged["_rows"], f, kept, alt, alt_row,
                               "Kept in import; confirm which value is correct"])
            merge_log.append([email, merged["_rows"], keep["_row"],
                              "; ".join(filled), len(conflicts), merged["_extra"]])

        write_csv(os.path.join(outdir, "hubspot_import.csv"), HUBSPOT_COLS,
                  [[r[f] for f in HUBSPOT_COLS] for r in import_rows])
        write_csv(os.path.join(outdir, "contacts_without_email.csv"),
                  ["source_row", "firstname", "lastname", "email_as_entered", "phone",
                   "company", "jobtitle", "city", "country", "extra_columns", "reason"],
                  [[r["_row"], r["firstname"], r["lastname"], r["_raw_email"], r["phone"],
                    r["company"], r["jobtitle"], r["city"], r["country"], r["_extra"],
                    r["_reason"]] for r in no_email])
        write_csv(os.path.join(outdir, "duplicates_review.csv"),
                  ["email", "source_rows", "field", "value_in_import",
                   "conflicting_value", "conflicting_row", "action"], review)
        write_csv(os.path.join(outdir, "merge_log.csv"),
                  ["email", "source_rows", "kept_row", "filled_from_duplicates",
                   "conflicts", "extra_columns_combined"], merge_log)
        write_csv(os.path.join(outdir, "data_issues.csv"),
                  ["source_row", "email", "field", "value", "issue"], issues)

        valid_rows = sum(len(v) for v in groups.values())
        lines = [
            "# HubSpot import summary", "",
            f"Source: {os.path.basename(src)}",
            f"Data rows read: {len(records)}",
            f"Contacts in hubspot_import.csv: {len(import_rows)} (one per email)",
            f"Rows with a valid email: {valid_rows}",
            f"Duplicate email groups: {dup_groups} ({dup_rows} extra rows merged)",
            f"Values filled from duplicates: {filled_count}",
            f"Conflicting values flagged: {conflict_count}",
            f"Rows kept separately (no valid email): {len(no_email)}",
            f"Data issues logged: {len(issues)}", "",
            "## Column mapping",
            *[f"- {m}" for m in mapping_lines],
            "- Unmapped: " + (", ".join(unmapped) if unmapped else "none"),
            "- Missing HubSpot columns: " + (", ".join(missing) if missing else "none"),
        ]
        text = "\n".join(lines) + "\n"
        with open(os.path.join(outdir, "summary.md"), "w", encoding="utf-8") as fh:
            fh.write(text)
        print(text)


if __name__ == "__main__":
    main()
