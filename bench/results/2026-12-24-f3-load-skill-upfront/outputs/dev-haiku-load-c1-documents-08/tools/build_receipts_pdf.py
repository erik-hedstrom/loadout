"""Build one searchable, date-ordered PDF from scanned receipt images.

Usage:
    python build_receipts_pdf.py SCANS_DIR OUTPUT.pdf [ISSUES.txt]

Requires:
    pip install pillow pytesseract pypdf
    Tesseract OCR installed (on PATH, or set TESSERACT_CMD to its full path).

Behaviour:
  * Scans are read in filename order. A page that contains any date starts a
    new receipt; a page with no date is attached to the receipt before it.
  * A receipt is sorted by its date only if that date is labelled as a
    transaction/purchase/sale/date and is unambiguous. Anything missing,
    ambiguous, conflicting or unlabelled goes at the end, marked UNRESOLVED.
  * Each page is kept as the scanned image with an invisible OCR text layer,
    so the PDF looks like the scans and can be searched for dates, merchants
    and amounts.
  * Issues are written to ISSUES.txt (default: OUTPUT_issues.txt) and printed.
"""
import datetime
import io
import os
import re
import statistics
import sys

import pytesseract
from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter

if os.environ.get("TESSERACT_CMD"):
    pytesseract.pytesseract.tesseract_cmd = os.environ["TESSERACT_CMD"]

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}
MIN_OCR_CONF = 60.0  # mean word confidence (0-100) below this is flagged
MIN_ROTATE_CONF = 1.0  # Tesseract orientation confidence needed to rotate

MONTH = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
MONTH_NUM = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun",
     "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
LABEL_RE = re.compile(r"transaction|purchase|sale|sold|date", re.I)
SKIP_RE = re.compile(r"due|print|scan|expir|valid|return|warrant|birth|update", re.I)


def _valid(year, month, day):
    try:
        return datetime.date(year, month, day)
    except ValueError:
        return None


def dates_in(line):
    """Return (date_or_None, matched_text, problem_or_None) for each date-like token."""
    hits = []
    for m in re.finditer(r"\b(\d{4})-(\d{2})-(\d{2})\b", line):
        d = _valid(int(m[1]), int(m[2]), int(m[3]))
        hits.append((d, m[0], None if d else "is not a real date"))
    for m in re.finditer(r"\b(\d{1,2})([/.\-])(\d{1,2})\2(\d{4}|\d{2})\b", line):
        a, b, year = int(m[1]), int(m[3]), int(m[4])
        if year < 100:
            year += 2000
        options = {d for d in (_valid(year, b, a), _valid(year, a, b)) if d}
        if len(options) == 1:
            hits.append((options.pop(), m[0], None))
        elif options:
            hits.append((None, m[0], "is ambiguous (day/month or month/day?)"))
        else:
            hits.append((None, m[0], "is not a real date"))
    # e.g. "12 Dec 2026"
    for m in re.finditer(r"\b(\d{1,2})(?:st|nd|rd|th)?\s*" + MONTH + r",?\s+(\d{4})\b",
                         line, re.I):
        d = _valid(int(m[3]), MONTH_NUM[m[2][:3].lower()], int(m[1]))
        hits.append((d, m[0], None if d else "is not a real date"))
    # e.g. "Dec 12, 2026"
    for m in re.finditer(r"\b" + MONTH + r"\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b",
                         line, re.I):
        d = _valid(int(m[3]), MONTH_NUM[m[1][:3].lower()], int(m[2]))
        hits.append((d, m[0], None if d else "is not a real date"))
    return hits


def find_date(text):
    """Return (status, date, detail, is_start) for one page of OCR text.

    status is one of: ok, missing, unlabelled, ambiguous, conflict.
    is_start is True when the page contains any date at all.
    """
    lines = [ln for ln in text.splitlines() if ln.strip()]
    labelled, other = [], []
    consumed = set()
    for i, line in enumerate(lines):
        if i in consumed:
            continue
        is_label = bool(LABEL_RE.search(line)) and not SKIP_RE.search(line)
        hits = dates_in(line)
        if is_label and not hits and i + 1 < len(lines):
            # OCR sometimes puts the date on the line below its label.
            hits = dates_in(lines[i + 1])
            consumed.add(i + 1)
        if hits:
            (labelled if is_label else other).extend(hits)

    if labelled:
        pool, is_labelled = labelled, True
    elif other:
        pool, is_labelled = other, False
    else:
        return "missing", None, "no date found", False

    good = {d for d, _, _ in pool if d}
    problems = [f"'{t}' {p}" for _, t, p in pool if p]
    listed = ", ".join(sorted(d.isoformat() for d in good))

    if len(good) > 1:
        return "conflict", None, f"several different dates: {listed}", True
    if not good:
        return "ambiguous", None, "; ".join(problems), True
    if problems:
        return "conflict", None, "one clear date but also unclear: " + "; ".join(problems), True
    if not is_labelled:
        return ("unlabelled", None,
                f"no transaction/date label; only date found was {listed}", True)
    return "ok", good.pop(), "", True


def load_image(path):
    img = ImageOps.exif_transpose(Image.open(path))
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    return img


def upright(img):
    """Rotate sideways pages using Tesseract orientation detection.

    Returns (image, note). The sign of the rotation has NOT been verified on a
    real sideways scan. If a rotated page comes out upside down, change
    img.rotate(-angle) to img.rotate(angle).
    """
    try:
        osd = pytesseract.image_to_osd(img)
    except pytesseract.TesseractError:
        return img, "orientation check failed (too little text?); left as scanned"
    angle_m = re.search(r"Rotate:\s+(\d+)", osd)
    conf_m = re.search(r"Orientation confidence:\s+([\d.]+)", osd)
    angle = int(angle_m[1]) if angle_m else 0
    confidence = float(conf_m[1]) if conf_m else 0.0
    if angle in (90, 180, 270) and confidence >= MIN_ROTATE_CONF:
        return img.rotate(-angle, expand=True), f"rotated {angle} degrees to upright"
    return img, ""


def ocr_page(img):
    data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
    confs = [float(c) for c, t in zip(data["conf"], data["text"])
             if t.strip() and float(c) >= 0]
    mean_conf = statistics.mean(confs) if confs else 0.0
    text = pytesseract.image_to_string(img)
    # Image plus invisible text layer, as a one-page PDF.
    pdf_bytes = pytesseract.image_to_pdf_or_hocr(img, extension="pdf")
    return text, mean_conf, pdf_bytes


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    scans_dir, out_pdf = sys.argv[1], sys.argv[2]
    issues_path = (sys.argv[3] if len(sys.argv) > 3
                   else os.path.splitext(out_pdf)[0] + "_issues.txt")

    names = sorted(n for n in os.listdir(scans_dir)
                   if os.path.splitext(n)[1].lower() in IMAGE_EXTS)
    if not names:
        sys.exit(f"No image scans found in {scans_dir}")

    pages, issues = [], []
    for name in names:
        img, rot_note = upright(load_image(os.path.join(scans_dir, name)))
        text, conf, pdf_bytes = ocr_page(img)
        status, date, detail, is_start = find_date(text)
        pages.append({"name": name, "status": status, "date": date,
                      "detail": detail, "is_start": is_start,
                      "conf": conf, "pdf": pdf_bytes})
        if rot_note:
            issues.append(f"info: {name}: {rot_note}")
        if conf < MIN_OCR_CONF:
            issues.append(f"text recognition: {name}: low OCR confidence "
                          f"({conf:.0f}/100); searchable text may be wrong")

    # Group pages into receipts: a page with a date starts a receipt,
    # a page without one continues the previous receipt.
    receipts = []
    for p in pages:
        if p["is_start"] or not receipts:
            receipts.append({"pages": [p]})
        else:
            receipts[-1]["pages"].append(p)
    for r in receipts:
        lead = r["pages"][0]
        r["status"], r["date"], r["detail"] = lead["status"], lead["date"], lead["detail"]

    resolved = sorted((r for r in receipts if r["status"] == "ok"),
                      key=lambda r: r["date"])  # stable: filename order breaks ties
    unresolved = [r for r in receipts if r["status"] != "ok"]

    writer = PdfWriter()
    for r in resolved + unresolved:
        start = len(writer.pages)
        for p in r["pages"]:
            writer.append(PdfReader(io.BytesIO(p["pdf"])))
        label = r["date"].isoformat() if r["status"] == "ok" else "UNRESOLVED"
        writer.add_outline_item(f"{label} - {r['pages'][0]['name']}", start)
    with open(out_pdf, "wb") as fh:
        writer.write(fh)

    for r in unresolved:
        files = ", ".join(p["name"] for p in r["pages"])
        issues.append(f"date: UNRESOLVED ({r['status']}): {files} - {r['detail']}")

    header = (f"{len(names)} scans -> {len(receipts)} receipts "
              f"({len(resolved)} dated, {len(unresolved)} need review)")
    report = "\n".join([header] + issues) + "\n"
    with open(issues_path, "w", encoding="utf-8") as fh:
        fh.write(report)
    print(report)


if __name__ == "__main__":
    main()
