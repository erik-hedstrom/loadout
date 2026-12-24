# Accessibility report: Riverside Community Garden 2026 (Word conversion)

## Status

- **The .docx has NOT been produced.** Bash is disabled in this session, so Node, `docx`, LibreOffice, and Word could not run. The generator is written but unexecuted.
- **Not verified:** no rendering, no XML validation, no Accessibility Checker run. All checks below are by reading the source.
- **No original PDF was provided.** The folder was empty, so `sample-source-content.md` stands in for the PDF's text and reading order.

## To build and check

```
cd build
npm install docx        # only if require('docx') fails
node build-accessible-docx.js ..\riverside-annual-report-2026.docx
```

Then open the .docx in Word and run **Review > Check Accessibility**. Also export to PDF with LibreOffice and inspect pages.

## Structure in the source

| Element | Treatment |
|---|---|
| Document title | Built-in `Title` style, plus document title property set |
| Headings | H1 (Summary, Membership and Participation, Next Steps); H2 under H1 (Plot allocation, Harvest results, Finances). No skipped levels. |
| Lists | Real bulleted and numbered lists (numbering definitions), not typed symbols |
| Tables | Two data tables. Header row marked to repeat (`tableHeader`), bold header text, fixed layout, widths set on table and cells. Captions sit directly above each table and stay with it. |
| Total row | Table 2 total row is bold, so it's visually distinct. Not marked as a separate header, which is acceptable for a data table. |
| Reading order | Single linear flow, no text boxes or floating objects |
| Colour | Header shading is light blue with black text (high contrast). No meaning is carried by colour alone. |

## Images

| Image | Classification | Treatment |
|---|---|---|
| Figure 1, membership bar chart | Informative | Not embedded in the sample. Its four values are written in the body text, so the text replaces alt text. **Action needed if the real PDF has the chart as an image:** add alt text, e.g. "Bar chart: membership rose from 84 (2023) to 121 (2026)." |
| Garden logo, page 1 | Decorative | Not embedded in the sample. **Action needed in the real file:** mark decorative (Word: Alt Text pane > "Mark as decorative"), or leave it out. |

## Unresolved issues

1. **Build not run.** Highest priority. Nothing here is a verified .docx.
2. **Document language** is not set in the generator. Set `en-US` on the document defaults in Word (Review > Language) or add `w:lang` to the styles, then confirm.
3. **Table alt text:** the generator does not set a table description, so screen readers rely on the caption and header row. This is adequate for two small tables. Confirm in the checker.
4. **Decorative image flag:** the sample has none, so the decorative-marking code path (`altText` with decorative flag in `docx`) has not been tested.
5. **Footer page numbers:** the source lists a footer ("Page X") but the generator does not add one. Add a footer with a `PAGE` field if needed; footers are not in the reading order.
6. **Illegible content:** none in the sample, which is typed text. A scanned PDF would need OCR and a visual check, which I could not do.
7. **Fonts:** Calibri assumed. Check that it's embedded or available on the reader's machine.

## Checklist (from source)

- [x] Title and headings use built-in styles with logical hierarchy
- [x] Lists are real list structures
- [x] Tables have header rows flagged to repeat
- [x] Captions precede their tables
- [x] Reading order is linear
- [x] No information conveyed by colour alone
- [x] Informative chart content available as text
- [ ] Build executed and file opened
- [ ] Accessibility Checker run in Word, zero errors
- [ ] Document language set
- [ ] Real PDF images reviewed and given alt text or marked decorative
