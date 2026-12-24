#!/usr/bin/env python3
"""Build one searchable, chronologically ordered PDF from scanned receipts.

Usage:
  python build_receipts_pdf.py INPUT_DIR OUTPUT.pdf [--report REPORT.md]
         [--date-order DMY|MDY] [--dpi 300] [--tesseract PATH_TO_tesseract.exe]
  python build_receipts_pdf.py --make-samples SAMPLE_DIR

Page grouping: name the pages of one receipt  <receipt-id>-p<n>.<ext>
(e.g. r017-p1.jpg, r017-p2.jpg). Every other image is a single-page receipt.

Requires: pillow, pytesseract (plus the Tesseract OCR program), reportlab.
  pip install pillow pytesseract reportlab
"""
import argparse
import datetime as dt
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

try:
    import pytesseract
except ImportError:  # only needed for the real run, not --make-samples
    pytesseract = None

from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

IMG_EXT = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}
MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
MONTH_RE = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
KEYWORDS = re.compile(r"date|purchas|transact|sold|visit|paid|txn|order", re.I)
AMBIG = "ambiguous day/month order (set --date-order to resolve)"
MIN_DATE = dt.date(2000, 1, 1)
MAX_DATE = dt.date.today() + dt.timedelta(days=1)


def clean(s):
    """Make text safe for the standard PDF Helvetica font (WinAnsi)."""
    return s.encode("cp1252", "replace").decode("cp1252")


def group_files(folder):
    groups = {}
    for name in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(name)
        if ext.lower() not in IMG_EXT:
            continue
        m = re.match(r"^(.+)-p(\d+)$", stem, re.I)
        key, pageno = (m.group(1), int(m.group(2))) if m else (stem, 1)
        groups.setdefault(key, []).append((pageno, os.path.join(folder, name)))
    for pages in groups.values():
        pages.sort()
    return groups


# ---------- date extraction ----------

def _safe(y, m, d):
    try:
        d_ = dt.date(y, m, d)
    except ValueError:
        return None
    return d_ if MIN_DATE <= d_ <= MAX_DATE else None


def _numeric(a, b, y, order):
    """Resolve dd/mm vs mm/dd. Returns (date|None, note)."""
    dmy, mdy = _safe(y, b, a), _safe(y, a, b)
    if order is None:
        if dmy and mdy and dmy != mdy:
            return None, AMBIG
        d = dmy or mdy
        return d, ("" if d else "invalid or out-of-range date")
    pref, alt = (dmy, mdy) if order == "DMY" else (mdy, dmy)
    if pref:
        return pref, ""
    if alt:
        return alt, "did not fit --date-order; used the other order"
    return None, "invalid or out-of-range date"


def find_dates(text, order):
    """Return list of (date|None, note, keyworded_line, line_text)."""
    out = []
    for line in text.splitlines():
        kw = bool(KEYWORDS.search(line))
        hits = []
        for m in re.finditer(r"\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b", line):
            d = _safe(int(m[1]), int(m[2]), int(m[3]))
            hits.append((d, "" if d else "invalid or out-of-range date"))
        for m in re.finditer(r"\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b", line):
            y = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
            hits.append(_numeric(int(m[1]), int(m[2]), y, order))
        for m in re.finditer(r"\b(\d{1,2})\s+" + MONTH_RE + r"\s*,?\s+(\d{4})\b", line, re.I):
            hits.append(_named(m[2], m[1], m[3]))
        for m in re.finditer(MONTH_RE + r"\s+(\d{1,2})\s*,?\s+(\d{4})\b", line, re.I):
            hits.append(_named(m[1], m[2], m[3]))
        for d, note in hits:
            out.append((d, note, kw, line.strip()))
    return out


def _named(mon, day, year):
    m = MONTHS.get(mon[:3].lower())
    if not m:
        return None, "unknown month"
    d = _safe(int(year), m, int(day))
    return d, ("" if d else "invalid or out-of-range date")


def pick_date(cands):
    """Choose the transaction date. Returns (date|None, [issue strings])."""
    issues = [f"'{line[:70]}' -> {note}" for _, note, _, line in cands if note and note != AMBIG]
    ambiguous = [line for _, note, _, line in cands if note == AMBIG]
    if not cands:
        return None, ["no date found (missing, or OCR could not read it)"]
    dated = [(d, kw, line) for d, note, kw, line in cands if d]
    if not dated:
        if ambiguous:
            return None, issues + [f"ambiguous numeric date '{ambiguous[0][:70]}'"]
        return None, issues or ["date found but could not be read"]
    kw_dates = {d for d, kw, _ in dated if kw}
    all_dates = {d for d, _, _ in dated}
    chosen_set = kw_dates or all_dates
    if len(chosen_set) != 1:
        return None, issues + [
            "several different dates: " + ", ".join(sorted(str(x) for x in chosen_set))]
    if ambiguous and not kw_dates:
        return None, issues + [f"ambiguous numeric date '{ambiguous[0][:70]}' next to a clear date"]
    if len(all_dates) > 1:
        issues.append("other dates also on receipt; used the one labelled date/purchase"
                      if kw_dates else "other dates also on receipt")
    return chosen_set.pop(), issues


def merchant_name(text):
    for line in text.splitlines():
        s = line.strip()
        if (len(re.findall(r"[A-Za-z]", s)) >= 3
                and not re.search(r"\d{2,}|date|receipt|tel|phone", s, re.I)):
            return clean(s[:60]).replace("|", "/")
    return "unknown merchant"


def total_amount(text):
    vals = re.findall(r"(?:total|amount due|balance)\D{0,15}?(\d{1,6}[.,]\d{2})\b", text, re.I)
    return vals[-1].replace(",", ".") if vals else "not found"


# ---------- OCR and orientation ----------

def process_page(path):
    """Open a page, fix sideways orientation, OCR it. Returns a page dict."""
    raw = Image.open(path)
    raw.load()
    dpi = 300.0
    meta = raw.info.get("dpi", (0, 0))[0]
    if 150 <= meta <= 600:  # trust embedded resolution only when plausible
        dpi = float(meta)
    original_ok = raw.format == "JPEG"  # keep JPEG bytes untouched when not rotated
    img = raw.convert("RGB")
    note, angle = "", 0
    try:
        osd = pytesseract.image_to_osd(img)
        m = re.search(r"Rotate:\s*(\d+)", osd)
        angle = int(m.group(1)) if m else 0
    except Exception as e:  # not enough text to detect orientation
        note = f"orientation check failed ({e.__class__.__name__}); left as scanned"
    if angle:
        img = img.rotate(-angle, expand=True, fillcolor="white")
        original_ok = False
    data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    words = []
    for i, w in enumerate(data["text"]):
        if w.strip() and float(data["conf"][i]) >= 0:
            words.append((w, data["left"][i], data["top"][i], data["height"][i]))
    text = pytesseract.image_to_string(img)
    return {"path": path, "img": img, "dpi": dpi, "original": original_ok,
            "words": words, "text": text, "rotated": angle, "note": note}


def build(a):
    if pytesseract is None:
        sys.exit("pytesseract is not installed: pip install pytesseract (and install Tesseract OCR)")
    if a.tesseract:
        pytesseract.pytesseract.tesseract_cmd = a.tesseract
    groups = group_files(a.input)
    if not groups:
        print("No image files found in", a.input)
        return 1

    receipts = []
    for key, pages in groups.items():
        rec = {"key": key, "pages": [], "issues": [], "rotated": []}
        for _, path in pages:
            name = os.path.basename(path)
            try:
                p = process_page(path)
            except Exception as e:
                rec["issues"].append(f"{name}: could not read image ({e})")
                continue
            if p["note"]:
                rec["issues"].append(f"{name}: {p['note']}")
            if p["rotated"]:
                rec["rotated"].append(f"{name} ({p['rotated']} deg)")
            rec["pages"].append(p)
        if not rec["pages"]:
            rec["issues"].append("no readable pages; receipt skipped")
            receipts.append(rec)
            rec["date"], rec["merchant"], rec["total"] = None, "-", "-"
            continue
        text = "\n".join(p["text"] for p in rec["pages"])
        rec["date"], date_issues = pick_date(find_dates(text, a.date_order))
        rec["issues"] += date_issues
        rec["merchant"] = merchant_name(text)
        rec["total"] = total_amount(text)
        if rec["date"] is None:
            rec["issues"].insert(0, "DATE UNRESOLVED - placed at end")
        receipts.append(rec)

    dated = sorted([r for r in receipts if r["date"]], key=lambda r: (r["date"], r["key"]))
    undated = sorted([r for r in receipts if not r["date"]], key=lambda r: r["key"])
    ordered = dated + undated
    ordered_ok = [r for r in ordered if r["pages"]]

    write_pdf(a.output, ordered_ok, a.dpi)
    report = a.report or os.path.splitext(a.output)[0] + "_issues.md"
    write_report(report, ordered, a)
    print(f"Wrote {a.output}: {len(ordered_ok)} receipts, "
          f"{sum(len(r['pages']) for r in ordered_ok)} pages")
    print(f"Report: {report}")
    return 0


def write_pdf(path, ordered, default_dpi):
    c = canvas.Canvas(path, pagesize=(612, 792))
    c.setTitle("Receipts - chronological, searchable")
    for i, r in enumerate(ordered, 1):
        label = clean(f"{r['date'] or 'UNRESOLVED'} {r['merchant']}")
        for j, p in enumerate(r["pages"]):
            img, dpi = p["img"], p["dpi"] or default_dpi
            w, h = img.width * 72 / dpi, img.height * 72 / dpi
            c.setPageSize((w, h))
            src = p["path"] if p["original"] else img
            c.drawImage(ImageReader(src), 0, 0, width=w, height=h)
            t = c.beginText()
            t.setTextRenderMode(3)  # invisible text over the image = searchable
            for word, x, top, hgt in p["words"]:
                t.setFont("Helvetica", max(hgt * 72 / dpi, 1))
                t.setTextOrigin(x * 72 / dpi, h - (top + hgt) * 72 / dpi)
                t.textOut(clean(word) + " ")
            c.drawText(t)
            if j == 0:
                key = f"rec{i}"
                c.bookmarkPage(key)
                c.addOutlineEntry(label, key, level=0)
            c.showPage()
    c.save()


def write_report(path, ordered, a):
    lines = [
        "# Receipt PDF - date and text-recognition report", "",
        f"Source folder: `{a.input}`  ",
        f"Receipts: {len(ordered)}  ",
        f"Date order setting: {a.date_order or 'not set (ambiguous numeric dates are flagged)'}", "",
        "| # | Date | Merchant | Total | Receipt | Pages | Rotated |",
        "|---|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(ordered, 1):
        lines.append(f"| {i} | {r['date'] or 'UNRESOLVED'} | {r['merchant']} | {r['total']} "
                     f"| {r['key']} | {len(r['pages'])} | {', '.join(r['rotated']) or '-'} |")
    lines += ["", "## Issues", ""]
    flagged = [r for r in ordered if r["issues"]]
    if not flagged:
        lines.append("None.")
    for r in flagged:
        lines.append(f"- **{r['key']}**: " + "; ".join(clean(x) for x in r["issues"]))
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


# ---------- sample inputs for a test run ----------

def make_samples(folder):
    os.makedirs(folder, exist_ok=True)
    try:
        font = ImageFont.truetype("arial.ttf", 40)
    except OSError:
        font = ImageFont.load_default()
    samples = [
        ("r001.jpg", ["GREENLEAF GROCERS", "12 High St", "Date: 2026-03-14",
                      "Bread 2.50", "Milk 1.20", "TOTAL 3.70"], False),
        ("r002-p1.jpg", ["CITY ELECTRONICS", "Purchased 2026-01-09",
                         "USB cable 9.99", "TOTAL 9.99"], False),
        ("r002-p2.jpg", ["Warranty terms", "Keep this page with the receipt"], False),
        ("r003.jpg", ["CORNER CAFE", "Sat 22 Aug 2026", "Latte 4.00", "TOTAL 4.00"], True),
        ("r004.jpg", ["NO DATE SHOP", "Thank you for shopping", "TOTAL 12.50"], False),
        ("r005.jpg", ["HARDWARE HUT", "Date 03/04/2026", "Screws 6.25", "TOTAL 6.25"], False),
    ]
    for name, lines, sideways in samples:
        im = Image.new("RGB", (1200, 1000), "white")
        d = ImageDraw.Draw(im)
        for i, line in enumerate(lines):
            d.text((60, 60 + i * 70), line, fill="black", font=font)
        if sideways:
            im = im.rotate(90, expand=True, fillcolor="white")
        im.save(os.path.join(folder, name), quality=92)
    print("Sample receipts written to", folder)
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", nargs="?", help="folder of scanned receipt images")
    ap.add_argument("output", nargs="?", help="output PDF path")
    ap.add_argument("--report", help="issues report path (default: <output>_issues.md)")
    ap.add_argument("--date-order", choices=["DMY", "MDY"],
                    help="order for numeric dates like 03/04/2026 (unset = flag ambiguous ones)")
    ap.add_argument("--dpi", type=int, default=300, help="assumed scan resolution if not in file")
    ap.add_argument("--tesseract", help="full path to tesseract.exe if not on PATH")
    ap.add_argument("--make-samples", metavar="DIR", help="write synthetic test receipts and exit")
    a = ap.parse_args()
    if a.make_samples:
        return make_samples(a.make_samples)
    if not a.input or not a.output:
        ap.error("INPUT and OUTPUT are required")
    return build(a)


if __name__ == "__main__":
    sys.exit(main())
