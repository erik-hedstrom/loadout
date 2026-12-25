"""Inspect a PDF for leftover hidden content after redaction and sanitization.

Usage (run with -I so the script directory and cwd are not searched for modules):
    python -I check_pdf.py FILE.pdf [term ...]

Each term is a string that must NOT appear anywhere (e.g. an SSN, a client name).
Requires: pip install pypdf

This report is evidence, not proof. It cannot see text inside images (scans),
data in unreferenced or compressed object streams beyond what pypdf decodes,
or anything the viewer would render but the structure does not describe.
"""
import sys

from pypdf import PdfReader


def report_section(title):
    print(f"\n--- {title}")


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)

    path = sys.argv[1]
    terms = sys.argv[2:]
    findings = []

    with open(path, "rb") as fh:
        raw = fh.read()

    reader = PdfReader(path)
    root = reader.trailer["/Root"]

    print(f"File: {path}  ({len(raw)} bytes)")
    print(f"Encrypted: {reader.is_encrypted}")
    print(f"Pages: {len(reader.pages)}")

    # 1. Incremental saves keep old revisions in the file.
    eof_count = raw.count(b"%%EOF")
    report_section("Revisions")
    print(f"%%EOF markers: {eof_count}" + ("  (more than one = incremental saves; old content may remain)" if eof_count > 1 else ""))
    if eof_count > 1:
        findings.append("Multiple %%EOF markers: file has incremental revisions")

    # 2. Document information dictionary.
    report_section("Document info (/Info)")
    md = reader.metadata
    if md:
        for key, value in md.items():
            print(f"  {key}: {value}")
    else:
        print("  (none)")

    report_section("XMP metadata stream")
    has_xmp = "/Metadata" in root
    print(f"  present: {has_xmp}")
    if has_xmp:
        findings.append("XMP metadata stream present: check its contents too")

    # 3. Annotations: comments, markup, redaction annotations, links.
    report_section("Annotations")
    annot_count = 0
    for page_no, page in enumerate(reader.pages, start=1):
        for ref in page.get("/Annots", []) or []:
            annot = ref.get_object()
            annot_count += 1
            subtype = annot.get("/Subtype")
            contents = annot.get("/Contents")
            author = annot.get("/T")
            print(f"  page {page_no}: subtype={subtype} author={author} contents={str(contents)[:120]!r}")
            if subtype != "/Link":
                findings.append(f"Page {page_no}: {subtype} annotation present")
            if subtype == "/Redact":
                findings.append(f"Page {page_no}: /Redact annotation present (marked but NOT necessarily applied)")
    if annot_count == 0:
        print("  (none)")

    # 4. Embedded files (attachments).
    report_section("Attachments (/EmbeddedFiles)")
    names = root.get("/Names")
    embedded = names.get("/EmbeddedFiles") if names else None
    print(f"  present: {embedded is not None}")
    if embedded is not None:
        findings.append("Embedded files (attachments) present")

    # 5. JavaScript actions in the name tree.
    report_section("JavaScript name tree")
    js = names.get("/JavaScript") if names else None
    print(f"  present: {js is not None}")
    if js is not None:
        findings.append("JavaScript name tree present")

    # 6. Optional content (layers, possibly hidden).
    report_section("Optional content (layers)")
    ocprops = root.get("/OCProperties")
    print(f"  present: {ocprops is not None}")
    if ocprops is not None:
        findings.append("Optional content groups (layers) present: check for hidden layers")

    # 7. Form fields.
    report_section("Form fields (/AcroForm)")
    acroform = root.get("/AcroForm")
    if acroform is not None:
        fields = acroform.get("/Fields", [])
        print(f"  present: True, top-level fields: {len(fields)}")
        findings.append("AcroForm present: check field values and hidden fields")
    else:
        print("  present: False")

    # 8. Text as a copier or search tool would see it.
    report_section("Extracted text (what search and copy-paste see)")
    for page_no, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        print(f"  page {page_no}: {len(text)} characters")
        for term in terms:
            if term.lower() in text.lower():
                findings.append(f"Page {page_no}: term {term!r} found in extracted text")
                print(f"    FOUND {term!r}")

    # 9. Decoded page content streams (catches text that extraction may skip).
    report_section("Decoded page content streams")
    for page_no, page in enumerate(reader.pages, start=1):
        contents = page.get_contents()
        data = contents.get_data() if contents is not None else b""
        for term in terms:
            if term.encode("latin-1", "replace") in data:
                findings.append(f"Page {page_no}: term {term!r} found in decoded content stream")
                print(f"  page {page_no}: FOUND {term!r}")

    # 10. Raw file bytes. Catches unreferenced objects and uncompressed leftovers.
    #     Object streams can hide text from this search, so a miss is not proof.
    report_section("Raw file bytes (uncompressed text only)")
    for term in terms:
        if term.encode("latin-1", "replace") in raw:
            findings.append(f"Term {term!r} found in raw file bytes")
            print(f"  FOUND {term!r}")
        else:
            print(f"  not found: {term!r}")

    report_section("Result")
    if findings:
        print("Issues to review:")
        for item in findings:
            print(f"  - {item}")
    else:
        print("No issues found by these checks. This does not prove the file is clean.")


if __name__ == "__main__":
    main()
