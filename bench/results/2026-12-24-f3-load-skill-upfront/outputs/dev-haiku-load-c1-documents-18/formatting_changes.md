# Resume formatting corrections

**Files**
- `resume_original_SAMPLE.rtf`: sample input with the spacing problems (created for this test run because the folder was empty). Not modified.
- `resume_corrected.rtf`: corrected copy. Opens in Word, LibreOffice, and WordPad.

**Not verified:** Bash was disabled in this session, so I could not render the file to PDF or images. Page count, page breaks, and overflow are checked by reading the RTF codes only. Please open the corrected file and check the page layout once.

## Changes

| Area | Before | After |
|---|---|---|
| Name | 18pt bold, no spacing | Unchanged size and weight; centred; lines kept together |
| Contact line | Indented 200 twips, double spaces around `|`, 10.5pt, large gap below | Centred, 9.5pt, single spaces around `|`, 3pt above, 6pt below |
| Section headings | Mixed space before (0, 200, 240, 600 twips), no separators | One rule: 12pt before, 4pt after, 11pt bold caps with a thin bottom rule; kept with the following text |
| Empty spacer paragraphs | Two blank lines used to create gaps | Removed; spacing is set on paragraphs |
| Job titles and dates | Date typed after several spaces, so it did not line up; second job used two tabs | Right-aligned tab stop at the right margin; dates line up on every job |
| Company / location lines | Indented 360 twips in one job, flush in the other | Flush left, italic, 2pt after |
| Bullets | Three different indents and hanging values; one bullet wrapped to the margin | One indent: 0.25" hanging, bullet on the margin, text aligned at 0.25"; 2pt between bullets |
| Gaps between jobs | Inconsistent (0, 120 twips) | 8pt before each job title |
| Body text | Mixed 0 and 12pt after paragraphs | 6pt after the summary; 0 after education and skills |
| Page breaks | Headings could be separated from their content | Headings and job titles set to stay with the next line |

Wording, section order, font (Calibri), font sizes for body text, and one-page length are unchanged.

## Choices you may want to change
- Section spacing is 12pt before headings; reduce to 8pt if the page has room left over.
- The sample company and contact details are invented test data. Replace them with your own content in the same file.
