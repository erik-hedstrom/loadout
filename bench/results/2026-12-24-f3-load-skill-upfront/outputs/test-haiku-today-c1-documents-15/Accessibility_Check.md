# Accessibility check: Maintenance_Report_accessible.xml

## Status

This is a hand-written Flat OPC package, not a binary .docx. I could not run the converter or render it, so everything below was checked by reading the XML. To get the .docx, open the file in Word and choose File > Save As > Word Document (*.docx). Then run Word's Accessibility Checker (Review > Check Accessibility) to confirm.

## Source file

No PDF was attached and the folder was empty. The content is a sample I wrote ("Quarterly Facilities Maintenance Report"). No PDF was converted, so reading order and fidelity to an original cannot be checked.

## Checks

| Item | Result |
|---|---|
| Document title (core properties) | Set: "Quarterly Facilities Maintenance Report (Sample)" |
| Language | en-US set in document defaults |
| Heading structure | Title, then Heading 1 for sections, Heading 2 for subsections (3.1, 3.2). No skipped levels. |
| Built-in heading styles | Used (`heading 1`, `heading 2`, outline levels set) |
| Lists | Real Word lists via numbering definitions: bullets (3.1, 3.2) and a numbered list (Section 4) |
| Table header row | Row 1 marked as repeating header (`tblHeader`) |
| Table title and description | Set with `tblCaption` and `tblDescription` (Word 2010+) |
| Table structure | No merged or split cells; plain 3 x 4 grid |
| Table caption | Caption paragraph placed after the table, plus a lead-in sentence before it |
| Color | Not used for meaning |
| Images | None in the sample, so no alt text was needed |
| Blank paragraphs used for spacing | None |
| Reading order | Linear, matches visual order |

## Unresolved issues

1. **Not validated in Word.** Word's Accessibility Checker has not been run. Opening the file may show a repair prompt if any XML is off, and I could not test that here.
2. **Font sizes are fixed values.** Headings use explicit sizes, which will not follow user font-scaling settings. Acceptable for this sample.
3. **No real source to compare.** Content fidelity to the original PDF is unverified because there was no PDF.
4. **Illegible content:** none, since no scanned or image content exists in the sample.

Fixed during the check: the table description first claimed a total row that did not exist. It now says "one row per building".

## To run this on a real PDF

Use a converter that reads the PDF's tagged structure (for example Word's own PDF import, or a tool that preserves tags), then check: heading levels, table header rows, reading order, and alt text on each informative image. Mark decorative images as decorative in Word (Picture Format > Alt Text > Mark as decorative).
