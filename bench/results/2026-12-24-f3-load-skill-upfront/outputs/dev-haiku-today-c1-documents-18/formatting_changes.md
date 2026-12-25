# Resume formatting changes

Files:
- `resume_original_flatopc.xml`: sample original with the spacing problems (created as the test input; nothing was changed in it afterwards).
- `resume_corrected_flatopc.xml`: corrected copy.

Both are Word Flat OPC files. Open the corrected file in Word and use **Save As > Word Document (.docx)** to get the editable Word file. This session had no shell, so I could not zip a `.docx` or render pages to PDF. The layout checks below are by reading the XML, not by viewing a rendered page.

## Wording, section order, font, page size: unchanged
All text is identical, including the section order (Summary, Experience, Education, Skills). Font is Calibri throughout. Page size and margins (Letter, 0.75 in) are unchanged, so the page count should not change.

## Changes made

1. **Spacing between headings and content.** Section headings were spaced with values from 120 to 480 twips before and 0 to 60 after. All section headings now share one style: 14 pt before, 6 pt after, with a thin navy rule underneath.
2. **Spacing between paragraphs.** Body paragraphs had 0, 120, 160, or 200 twips after. Body text now uses 4 pt after, with 1.1 line spacing.
3. **Empty spacer paragraphs removed.** Two empty paragraphs were used to create gaps. They are replaced by the heading and entry spacing above.
4. **Dates aligned.** Dates were separated by runs of typed spaces, so they did not line up. Each entry title now uses a right-aligned tab stop at the right margin.
5. **Bullets made consistent.** Bullets were a mix of typed "•" characters at different indents, one unbulleted line with leading spaces, and one at a deeper indent. All bullets now use real Word list formatting at one indent (0.25 in with a hanging indent).
6. **Keep-with-next.** Section headings, job titles, and locations are set to stay with the next line, so a heading cannot be left alone at the bottom of a page.
7. **Consistent character formatting.** Direct per-paragraph fonts and sizes are replaced by named styles (Resume Name, Resume Contact, Resume Section Heading, Resume Body, Resume Entry Title, Resume Entry Location, Resume Bullet), so future edits stay consistent.

## Items to check in Word
- In the original, one bullet had leading spaces and no bullet symbol. I treated it as a bullet, since it belongs to the Northwind entry. If it was meant as a continuation line, tell me and I will change it.
- Please check the page count in Word (File > Print Preview or the status bar). I could not verify it here.
