"""Standardize date entries to YYYY-MM-DD without guessing ambiguous ones.

Usage:  python standardize_dates.py INPUT.xlsx OUTPUT.xlsx

Assumes the first sheet has: A = ID, B = date as entered, C = source-format
metadata (optional). Adds F = standardized date, G = category, H = basis, and
a Clarifications sheet plus a Summary sheet. Input values are not changed.

Rules: convert only when the entry itself or explicit metadata settles the
reading. Never borrow the format of neighbouring rows.
NOTE: written without being executed. Run it on a copy first.
"""
import datetime as dt
import re
import sys

from openpyxl import load_workbook
from openpyxl.styles import Font

FONT = "Arial"
MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun",
     "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
SEP_RE = re.compile(r"^(\d{1,4})([/.\-])(\d{1,2})\2(\d{1,4})$")
ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
NAME_RE = re.compile(r"^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$")
LABEL = {
    "MDY": "month-first (MM/DD)",
    "DMY": "day-first (DD/MM)",
    "YMD": "year-first (YYYY/MM/DD)",
    "YDM": "year-first (YYYY/DD/MM)",
}
NEEDED = {
    "Needs clarification": "Confirm which reading was meant",
    "Invalid": "Correct the value",
    "Missing": "Supply the date",
    "Conflict": "Confirm whether the source label or the date is wrong",
}


def meta_order(meta):
    m = str(meta or "")
    if re.search(r"YYYY-MM-DD|\bISO\b|YYYY/MM/DD", m, re.I):
        return "YMD"
    if re.search(r"YYYY/DD/MM", m, re.I):
        return "YDM"
    if re.search(r"MM/DD|\bUS\b", m, re.I):
        return "MDY"
    if re.search(r"DD/MM|\bUK\b|\bDMY\b", m, re.I):
        return "DMY"
    return None


def parse(value, meta):
    """Return (date or None, category, basis, candidate readings text)."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None, "Missing", "No value entered", ""
    if isinstance(value, dt.datetime):
        return value.date(), "Converted", "Stored as an Excel date value", ""
    if isinstance(value, dt.date):
        return value, "Converted", "Stored as an Excel date value", ""
    s = str(value).strip()
    if ISO_RE.match(s):
        try:
            return dt.date.fromisoformat(s), "Converted", "Already YYYY-MM-DD", ""
        except ValueError:
            return None, "Invalid", "Not a real calendar date", ""
    nm = NAME_RE.match(s)
    if nm:
        mon = MONTHS.get(nm.group(2)[:3].lower())
        try:
            d = dt.date(int(nm.group(3)), mon, int(nm.group(1)))
            return d, "Converted", "Month written as a name", ""
        except (ValueError, TypeError):
            return None, "Invalid", "Not a real calendar date", ""
    m = SEP_RE.match(s)
    if not m:
        return None, "Invalid", "Not a recognised date pattern", ""
    a, sep, b, c = m.group(1), m.group(2), m.group(3), m.group(4)
    two_digit = False
    if len(a) == 4 and len(b) <= 2 and len(c) <= 2:
        y = int(a)
        cands = {"YMD": (y, int(b), int(c))}          # month = b, day = c
        if sep != "-":                                # dash = ISO style, YMD only
            cands["YDM"] = (y, int(c), int(b))        # month = c, day = b
    elif len(a) <= 2 and len(b) <= 2 and len(c) in (2, 4):
        two_digit = len(c) == 2
        y = int(c) if len(c) == 4 else 2000 + int(c)  # 2-digit year shown as 20YY
        cands = {"MDY": (y, int(a), int(b)), "DMY": (y, int(b), int(a))}
    else:
        return None, "Invalid", "Not a recognised date pattern", ""

    valid = {}
    for order, (yy, mm, dd) in cands.items():
        try:
            valid[order] = dt.date(yy, mm, dd)
        except ValueError:
            pass
    shown = "; ".join(
        f"{LABEL[o]} = {valid[o].isoformat()}" if o in valid
        else f"{LABEL[o]} impossible" for o in cands)

    if not valid:
        return None, "Invalid", "Impossible date in every reading", shown

    mo = meta_order(meta)
    if mo and mo not in cands:
        return None, "Conflict", "Source format does not match the entry layout", shown
    if mo:
        if mo not in valid:
            return None, "Conflict", (
                f"Source says {LABEL[mo]} but that reading is impossible; "
                f"only {', '.join(LABEL[o] for o in valid)} is valid"), shown
        d, basis = valid[mo], f"Source metadata states {LABEL[mo]}"
    elif len(set(valid.values())) == 1:
        d = next(iter(valid.values()))
        if len(valid) == 1:
            basis = f"Only {LABEL[next(iter(valid))]} is a real date"
        else:
            basis = "Both readings give the same date"
    else:
        return None, "Needs clarification", "Ambiguous: both readings are real dates", shown

    if two_digit:
        return None, "Needs clarification", "Two-digit year; full year not stated", shown
    return d, "Converted", basis, shown


def main(src, dst):
    wb = load_workbook(src)
    ws = wb.worksheets[0]
    last = ws.max_row
    ws.cell(1, 6, "Standardized date (YYYY-MM-DD)")
    ws.cell(1, 7, "Category")
    ws.cell(1, 8, "Basis / note")

    clar = []
    for r in range(2, last + 1):
        oid, raw, meta = ws.cell(r, 1).value, ws.cell(r, 2).value, ws.cell(r, 3).value
        if oid is None and raw is None:
            continue
        d, cat, basis, shown = parse(raw, meta)
        cell = ws.cell(r, 6, d)
        if d:
            cell.number_format = "yyyy-mm-dd"
        ws.cell(r, 7, cat)
        ws.cell(r, 8, basis)
        if cat != "Converted":
            clar.append([r, oid, "(blank)" if raw is None else raw, cat, basis,
                         shown or "None", NEEDED[cat]])

    cs = wb.create_sheet("Clarifications")
    cs.append(["Excel row", "Order ID", "Original value", "Category", "Issue",
               "Possible interpretations", "What is needed from you"])
    for row in clar:
        cs.append(row)

    sm = wb.create_sheet("Summary", 0)
    sm.append(["Category", "Count"])
    for cat in ["Converted", "Needs clarification", "Invalid", "Missing", "Conflict"]:
        sm.append([cat, f'=COUNTIF(\'{ws.title}\'!$G$2:$G${last},"{cat}")'])
    sm.append(["Total rows", f"=COUNTA('{ws.title}'!$A$2:$A${last})"])

    for sheet in wb.worksheets:
        for row in sheet.iter_rows():
            for c in row:
                c.font = Font(name=FONT, size=10, bold=bool(c.font and c.font.bold))
    wb.save(dst)
    print("Saved", dst, "| flagged rows:", len(clar))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
