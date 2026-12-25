#!/usr/bin/env python3
"""Build one searchable, chronologically ordered PDF from scanned receipts.

Requirements (install once):
    pip install pillow pytesseract pypdf
    Tesseract OCR installed and on PATH (Windows: UB Mannheim build, with
    English and OSD language data).

Usage:
    python -I build_receipts_pdf.py --folder "C:\\...\\work\\today"
    python -I build_receipts_pdf.py --folder "C:\\...\\work\\today" --make-samples

Grouping: files named <key>_p<N>.<ext> (e.g. store42_p1.jpg, store42_p2.jpg)
are pages of one receipt. Every other image is a single-page receipt.

Outputs (written to --folder):
    receipts_searchable.pdf   receipt pages, oldest transaction date first
    receipt_issues.md         dates, rotations and text-recognition problems
"""
import argparse
import datetime as dt
import io
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import pytesseract
from pypdf import PdfReader, PdfWriter

IMG_EXT = {".jpg", ".jpeg", ".png", ".tif", ".tiff"}
PAGE_RE = re.compile(r"^(?P<key>.+?)_p(?P<n>\d+)$", re.IGNORECASE)
MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun",
     "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}
LABEL_WORDS = ("date", "dated", "transaction", "purchase", "sale", "issued")
ISO_RE = re.compile(r"\b(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b")
NUM_RE = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b")
DMY_RE = re.compile(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b")
MDY_RE = re.compile(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b")
TOTAL_RE = re.compile(
    r"(?i)(?:grand\s+)?(?:total|amount\s+due|balance\s+due)\D{0,12}?\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2})")
AMOUNT_RE = re.compile(r"\$?\s?(\d{1,3}(?:,\d{3})*\.\d{2})\b")
LOW_CONF = 60.0


# ---------- date parsing ----------

def _valid(y, m, d):
    try:
        return dt.date(y, m, d)
    except ValueError:
        return None


def _year(s):
    y = int(s)
    return y + 2000 if y < 100 else y


def _month(word):
    if not word.isalpha():
        return None
    return MONTHS.get(word.lower()[:3])


def find_dates(line):
    """Return [(options, raw_text)]. options has one date if unambiguous,
    two if a numeric date reads validly both as dd/mm and mm/dd."""
    spans, out = [], []

    def taken(m):
        return any(m.start() < e and s < m.end() for s, e in spans)

    def add(m, opts):
        spans.append(m.span())
        out.append((tuple(sorted(opts)), m.group(0)))

    for m in ISO_RE.finditer(line):
        d = _valid(int(m[1]), int(m[2]), int(m[3]))
        if d:
            add(m, {d})
    for m in NUM_RE.finditer(line):
        if taken(m):
            continue
        a, b, y = int(m[1]), int(m[2]), _year(m[3])
        opts = {d for d in (_valid(y, a, b), _valid(y, b, a)) if d}
        if opts:
            add(m, opts)
    for m in DMY_RE.finditer(line):
        if taken(m):
            continue
        mon = _month(m[2])
        d = _valid(int(m[3]), mon, int(m[1])) if mon else None
        if d:
            add(m, {d})
    for m in MDY_RE.finditer(line):
        if taken(m):
            continue
        mon = _month(m[1])
        d = _valid(int(m[3]), mon, int(m[2])) if mon else None
        if d:
            add(m, {d})
    return out


def resolve_date(text, today):
    """Return (date or None, reason, raw date strings)."""
    cands = []
    for line in text.splitlines():
        labelled = any(w in line.lower() for w in LABEL_WORDS)
        for opts, raw in find_dates(line):
            cands.append((opts, raw, labelled))
    if not cands:
        return None, "no readable date found", []
    # Prefer dates printed next to a label such as "Date" or "Transaction".
    pool = [c for c in cands if c[2]] or cands
    raws = sorted({c[1] for c in pool})
    exact = {c[0][0] for c in pool if len(c[0]) == 1}
    amb = [c[0] for c in pool if len(c[0]) == 2]
    if len(exact) > 1:
        return None, "several different dates: " + ", ".join(
            sorted(d.isoformat() for d in exact)), raws
    if not exact:
        if amb:
            return None, "ambiguous day/month order: " + " or ".join(
                d.isoformat() for d in amb[0]), raws
        return None, "no readable date found", raws
    chosen = next(iter(exact))
    if any(chosen not in opts for opts in amb):
        return None, "numeric date conflicts with " + chosen.isoformat(), raws
    if chosen > today:
        return None, f"date {chosen.isoformat()} is in the future", raws
    return chosen, "", raws


def guess_merchant(text):
    for line in text.splitlines():
        s = line.strip()
        letters = sum(c.isalpha() for c in s)
        if (letters >= 4 and letters >= 0.6 * len(s)
                and not any(w in s.lower() for w in
                            ("receipt", "date", "total", "thank", "tel", "phone"))):
            return s
    return "unknown"


def guess_total(text):
    found = TOTAL_RE.findall(text)
    if found:
        return found[-1]
    amounts = AMOUNT_RE.findall(text)
    if amounts:
        return max(amounts, key=lambda a: float(a.replace(",", "")))
    return None


# ---------- images and OCR ----------

def load_image(path):
    img = Image.open(path)
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    if "dpi" not in img.info:
        img.info["dpi"] = (300, 300)  # assumption: scans with no DPI tag
    return img.copy()


def _ocr_score(img):
    data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    score, confs = 0.0, []
    for word, conf in zip(data["text"], data["conf"]):
        c = float(conf)
        w = word.strip()
        if c < 0 or not w:
            continue
        confs.append(c)
        if re.fullmatch(r"[A-Za-z]{3,}", w):
            score += c
    mean = sum(confs) / len(confs) if confs else 0.0
    return score, mean


def best_orientation(img):
    """Try 0/90/180/270 degrees; keep the one that OCRs best.
    Returns (image, angle_applied, mean_confidence). Transposes are lossless."""
    variants = [
        (0, img),
        (90, img.transpose(Image.Transpose.ROTATE_90)),
        (180, img.transpose(Image.Transpose.ROTATE_180)),
        (270, img.transpose(Image.Transpose.ROTATE_270)),
    ]
    best = None
    for angle, v in variants:
        score, mean = _ocr_score(v)
        if best is None or score > best[0]:
            best = (score, angle, v, mean)
    _, angle, v, mean = best
    return v, angle, mean


def group_inputs(folder):
    groups = {}
    for p in sorted(folder.iterdir(), key=lambda x: x.name.lower()):
        if not p.is_file() or p.suffix.lower() not in IMG_EXT:
            continue
        m = PAGE_RE.match(p.stem)
        if m:
            key = "group:" + m["key"].lower()
            n = int(m["n"])
        else:
            key = "single:" + p.name.lower()
            n = 1
        groups.setdefault(key, []).append((n, p))
    for pages in groups.values():
        pages.sort(key=lambda t: t[0])
    return groups


def build_record(key, pages, today):
    page_results, texts = [], []
    for _, path in pages:
        img = load_image(path)
        oriented, angle, conf = best_orientation(img)
        texts.append(pytesseract.image_to_string(oriented))
        page_results.append({
            "file": path.name,
            "angle": angle,
            "conf": conf,
            "pdf": pytesseract.image_to_pdf_or_hocr(oriented, extension="pdf"),
        })
    full = "\n".join(texts)
    date, reason, raws = resolve_date(full, today)
    merchant = guess_merchant(texts[0])
    total = guess_total(full)

    issues = []
    if reason:
        issues.append(reason)
    if merchant == "unknown":
        issues.append("merchant name not read")
    if total is None:
        issues.append("total not read")
    notes = []
    for p in page_results:
        if p["angle"]:
            notes.append(f"{p['file']} rotated {p['angle']} degrees to upright")
        if p["conf"] < LOW_CONF:
            issues.append(f"{p['file']}: low OCR confidence ({p['conf']:.0f}%), check text")

    return {
        "key": key,
        "date": date,
        "raws": raws,
        "merchant": merchant,
        "total": total,
        "pages": page_results,
        "issues": issues,
        "notes": notes,
        "sources": ", ".join(p.name for _, p in pages),
    }


# ---------- outputs ----------

def write_pdf(ordered, out_path):
    writer = PdfWriter()
    for r in ordered:
        start = len(writer.pages)
        for p in r["pages"]:
            writer.add_page(PdfReader(io.BytesIO(p["pdf"])).pages[0])
        parts = [r["date"].isoformat() if r["date"] else "UNDATED",
                 r["merchant"] if r["merchant"] != "unknown" else None,
                 f"${r['total']}" if r["total"] else None]
        writer.add_outline_item(" | ".join(x for x in parts if x), start)
    writer.add_metadata({"/Title": "Receipts, oldest to newest"})
    with open(out_path, "wb") as fh:
        writer.write(fh)


def write_issues(ordered, out_path, today):
    lines = [
        "# Receipt PDF: date and text issues",
        "",
        f"Generated {today.isoformat()}. Pages in receipts_searchable.pdf run oldest "
        "to newest by printed transaction date. Receipts listed at the bottom have no "
        "usable date and are placed last.",
        "",
        "| # | Date | Merchant | Total | Source files | Issue |",
        "|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(ordered, 1):
        date = r["date"].isoformat() if r["date"] else "UNRESOLVED"
        issue = "; ".join(r["issues"]) if r["issues"] else "none"
        row = [str(i), date, r["merchant"], r["total"] or "-", r["sources"], issue]
        lines.append("| " + " | ".join(x.replace("|", "/") for x in row) + " |")
    rotated = [n for r in ordered for n in r["notes"]]
    lines += ["", "## Pages rotated to upright (for your check)"]
    lines += [f"- {n}" for n in rotated] or ["- none"]
    lines += ["", "## Date readings to check"]
    checks = [f"- {r['sources']}: read as {', '.join(r['raws'])}"
              for r in ordered if r["raws"]]
    lines += checks or ["- none"]
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


# ---------- sample inputs ----------

SAMPLES = [
    ("IMG_2231.jpg", ["BOOKSHOP & CO", "Transaction date: 2025-12-19",
                      "Novel          24.99", "Notebook       13.21", "Total $38.20"], False),
    ("hardware_p1.png", ["HARDWARE DEPOT", "Receipt 88412", "Date: 2026-01-05",
                         "Paint roller   18.50", "Tape          4.25", "Subtotal 22.75"], False),
    ("hardware_p2.png", ["HARDWARE DEPOT", "Card ending 4417", "Screws       6.10",
                         "Drop cloth    9.00", "Total $37.85"], True),
    ("scan_0007.png", ["CORNER CAFE", "12 High Street", "Date: 14 Mar 2026",
                       "Flat white     3.50", "Muffin        4.00",
                       "Sandwich      7.00", "TOTAL $14.50"], False),
    ("scan_0009.png", ["CITY PHARMACY", "Sale date: 30 Nov 2026",
                       "Vitamins      11.20", "Plasters       3.40", "Total $14.60"], False),
    ("scan_0003.png", ["GREEN MARKET", "Date 03/04/2026",
                       "Apples        4.20", "Total $9.85"], False),
    ("receipt_final.png", ["LAKESIDE BAKERY", "Thank you!",
                           "Bread         3.75", "Scone         3.00", "Total $6.75"], False),
]


def draw_receipt(lines):
    img = Image.new("RGB", (900, 1200), "white")
    try:
        font = ImageFont.truetype("arial.ttf", 34)
    except OSError:
        font = ImageFont.load_default()
    d = ImageDraw.Draw(img)
    y = 60
    for line in lines:
        d.text((60, y), line, fill="black", font=font)
        y += 70
    return img


def make_samples(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, lines, sideways in SAMPLES:
        img = draw_receipt(lines)
        if sideways:
            img = img.transpose(Image.Transpose.ROTATE_90)  # scanned sideways
        img.save(folder / name, dpi=(300, 300))
    print(f"wrote {len(SAMPLES)} sample receipts to {folder}")


# ---------- main ----------

def check_tesseract():
    try:
        pytesseract.get_tesseract_version()
    except Exception as exc:  # noqa: BLE001
        sys.exit(f"Tesseract OCR not found ({exc}). Install it and add it to PATH.")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--folder", required=True,
                    help="folder with the scans; outputs are written here too")
    ap.add_argument("--make-samples", action="store_true",
                    help="write synthetic sample receipts into the folder first")
    args = ap.parse_args()
    folder = Path(args.folder).resolve()

    check_tesseract()
    if args.make_samples:
        make_samples(folder)
    groups = group_inputs(folder)
    if not groups:
        sys.exit(f"No images found in {folder}")

    today = dt.date.today()
    records = [build_record(k, pages, today) for k, pages in groups.items()]
    dated = sorted((r for r in records if r["date"]),
                   key=lambda r: (r["date"], r["key"]))
    undated = sorted((r for r in records if not r["date"]), key=lambda r: r["key"])
    ordered = dated + undated

    write_pdf(ordered, folder / "receipts_searchable.pdf")
    write_issues(ordered, folder / "receipt_issues.md", today)
    pages = sum(len(r["pages"]) for r in ordered)
    flagged = sum(1 for r in ordered if r["issues"])
    print(f"{len(ordered)} receipts, {pages} pages -> receipts_searchable.pdf; "
          f"{flagged} receipt(s) flagged in receipt_issues.md")


if __name__ == "__main__":
    main()
