#!/usr/bin/env python3
"""Read-only pre-release inspection of a PDF.

Reports metadata, XMP, search-term hits in extracted text and raw bytes,
annotations, embedded files, JavaScript, optional-content layers, form
fields, and the number of saved revisions. It never writes to the PDF.

Usage (run with -I so no local modules shadow the imports):
    python -I inspect_pdf.py FILE.pdf --search "Term" [--search "Other"]

Requires: pip install pypdf
"""
import argparse
import sys

from pypdf import PdfReader
from pypdf.generic import IndirectObject


def resolve(obj):
    """Dereference an indirect object; return other objects unchanged."""
    if isinstance(obj, IndirectObject):
        return obj.get_object()
    return obj


def main():
    ap = argparse.ArgumentParser(description="Read-only PDF pre-release inspection")
    ap.add_argument("pdf", help="path to the exact file that will be sent")
    ap.add_argument(
        "--search",
        action="append",
        default=[],
        metavar="TERM",
        help="term that must NOT appear (repeatable, case-insensitive)",
    )
    args = ap.parse_args()

    with open(args.pdf, "rb") as fh:
        raw = fh.read()
    reader = PdfReader(args.pdf)
    root = resolve(reader.trailer["/Root"])
    review = []  # items that need a human decision

    print(f"FILE: {args.pdf}")
    print(f"SIZE: {len(raw)} bytes")
    print(f"PAGES: {len(reader.pages)}")
    print(f"ENCRYPTED: {reader.is_encrypted}")

    # --- Revisions -------------------------------------------------------
    eof_count = raw.count(b"%%EOF")
    print(f"\n== Revisions ==\n%%EOF markers: {eof_count}")
    if eof_count > 1:
        review.append(
            f"{eof_count} revisions: earlier versions may still be in the file "
            "(re-save as a full save / new file)"
        )

    # --- Document information and XMP -----------------------------------
    print("\n== Document information dictionary ==")
    info = reader.metadata
    if info:
        for key, value in info.items():
            print(f"{key}: {value}")
        review.append("Document information dictionary is populated: check each field")
    else:
        print("(empty)")

    print("\n== XMP metadata ==")
    if "/Metadata" in root:
        xmp = resolve(root["/Metadata"]).get_data()
        print(f"XMP packet present, {len(xmp)} bytes")
        review.append("XMP metadata packet present: check for author, company, paths")
    else:
        print("(none)")

    # --- Search terms ----------------------------------------------------
    print("\n== Search terms ==")
    if not args.search:
        print("(no --search terms given)")
    else:
        extracted = []
        for number, page in enumerate(reader.pages, start=1):
            extracted.append((number, page.extract_text() or ""))
        raw_lower = raw.lower()
        for term in args.search:
            needle = term.lower()
            hits = [n for n, text in extracted if needle in text.lower()]
            raw_hit = needle.encode("utf-8") in raw_lower
            print(f"{term!r}: extracted text on pages {hits or 'none'}; "
                  f"raw bytes (uncompressed only): {'FOUND' if raw_hit else 'not found'}")
            if hits:
                review.append(f"Term {term!r} is extractable on pages {hits}")
            if raw_hit:
                review.append(f"Term {term!r} found in raw bytes (check metadata, "
                              "annotations, or uncompressed streams)")

    # --- Annotations per page -------------------------------------------
    print("\n== Annotations ==")
    annotation_count = 0
    for number, page in enumerate(reader.pages, start=1):
        annots = page.get("/Annots")
        if not annots:
            continue
        for ref in resolve(annots):
            annot = resolve(ref)
            annotation_count += 1
            subtype = annot.get("/Subtype")
            contents = annot.get("/Contents")
            author = annot.get("/T")
            print(f"page {number}: {subtype} contents={contents!r} author={author!r}")
            if subtype not in ("/Link", "/Widget"):
                review.append(f"Page {number}: {subtype} annotation (comment, markup, or file)")
    if annotation_count == 0:
        print("(none)")

    # --- Embedded files --------------------------------------------------
    print("\n== Embedded files ==")
    names = resolve(root.get("/Names")) if root.get("/Names") else None
    has_embedded = bool(names and "/EmbeddedFiles" in names)
    try:
        attachments = reader.attachments
    except Exception as exc:  # pypdf may fail on malformed trees
        attachments = {}
        print(f"could not list attachments: {exc}")
    if attachments:
        for name in attachments:
            print(f"attachment: {name}")
        review.append(f"{len(attachments)} embedded file(s): remove or check each")
    elif has_embedded:
        print("EmbeddedFiles tree present but no readable entries: check manually")
        review.append("EmbeddedFiles tree present: check manually")
    else:
        print("(none)")

    # --- JavaScript and actions -----------------------------------------
    print("\n== JavaScript and open actions ==")
    js_found = False
    if names and "/JavaScript" in names:
        js_found = True
        print("document-level JavaScript name tree present")
    if "/OpenAction" in root:
        js_found = True
        print("document /OpenAction present")
    for number, page in enumerate(reader.pages, start=1):
        if "/AA" in page:
            js_found = True
            print(f"page {number}: additional actions present")
    if js_found:
        review.append("Actions or JavaScript present: remove unless needed")
    else:
        print("(none)")

    # --- Optional content (layers) --------------------------------------
    print("\n== Layers (optional content) ==")
    if "/OCProperties" in root:
        ocp = resolve(root["/OCProperties"])
        groups = resolve(ocp.get("/OCGs", []))
        print(f"layers: {len(groups)}")
        default = resolve(ocp.get("/D", {}))
        off = resolve(default.get("/OFF", [])) if default else []
        print(f"layers switched off by default: {len(off)}")
        review.append(f"{len(groups)} layer(s) present: check hidden ones")
    else:
        print("(none)")

    # --- Form fields -----------------------------------------------------
    print("\n== Form fields ==")
    fields = reader.get_fields()
    if fields:
        for name, field in fields.items():
            value = field.get("/V")
            print(f"{name}: value={value!r}")
        review.append(f"{len(fields)} form field(s): check values, including hidden ones")
    else:
        print("(none)")

    # --- Summary ---------------------------------------------------------
    print("\n== Items for human review ==")
    if review:
        for item in review:
            print(f"- {item}")
    else:
        print("(none flagged; this does not prove the file is clean)")

    print("\n== Not checked by this script ==")
    print("- text inside images or scanned pages (run OCR and check by eye)")
    print("- text inside compressed streams beyond what pypdf extracts")
    print("- EXIF data inside embedded images, thumbnails, and fonts")
    print("- page labels, named destinations, bookmarks, and link targets")
    print("- digital signatures and certificates")
    return 0


if __name__ == "__main__":
    sys.exit(main())
