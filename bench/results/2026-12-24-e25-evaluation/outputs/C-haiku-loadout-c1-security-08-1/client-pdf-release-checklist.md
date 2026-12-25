# Client PDF release checklist: redaction and hidden-data check

Scope: make sure a PDF you are about to send to a client contains no confidential text, images, or metadata beyond what the client should see, and verify that on the exact file you will send.

Application-specific steps are marked **[app]**. They are still generic until you tell me which PDF application you use (for example Adobe Acrobat Pro, Foxit, Nitro, Bluebeam, PDF-XChange, macOS Preview, or a browser viewer). Those steps will be rewritten for your app.

---

## 1. Visual cover-up vs permanent redaction

A PDF is a set of drawing instructions, not a stack of editable layers. That is why a black box can look like a redaction without being one.

| | Visual cover-up | Permanent redaction |
|---|---|---|
| How it looks | Black or white box drawn over text, a highlight, a sticky note, or a picture | Same black box, or blank space where the content was |
| What is in the file | The original text and pixels are still there. The box is an extra object on top. | The text is removed from the page content. Image pixels under the box are overwritten. |
| Search (Ctrl+F) | Finds the hidden words | Does not find them |
| Copy and paste | Copies the hidden words | Copies nothing from that area |
| Text extraction (pdftotext, pypdf, etc.) | Returns the hidden words | Does not return them |
| Moving or deleting the box in an editor | Reveals the text underneath | Nothing underneath to reveal |

Key rule: **a box is not a redaction until the content under it has been removed and the saved file has been checked.**

Typical cover-up failures:
- A black rectangle drawn with a shape or highlight tool, then "Flatten" or "Print to PDF" that keeps the original text layer.
- A redaction applied to one page of a multi-page file, but the same text appears in a footer, a bookmark, or a form field on another page.
- Text set to white, very small, or placed off-page. This text is still extractable.

---

## 2. Before you start: work on a copy

- [ ] Save the original under a new name, e.g. `report_ORIGINAL_do-not-send.pdf`, and keep it out of the outgoing folder.
- [ ] Work on `report_client-release.pdf` (a copy). Keep the original as a reference.
- [ ] Note the file's full path and size. You will compare against them at the end.
- [ ] **[app]** Check whether the app has an "unsaved changes / save as" option that could overwrite the original.

---

## 3. Find everything that must be removed

Make a list of the confidential terms before you open the redaction tool. Include variations: capitalization, abbreviations, numbers with and without punctuation, names in different forms, account numbers, email addresses, and phone numbers.

- [ ] Write the list in a file **outside** the outgoing folder, e.g. `redaction-terms.txt`.
- [ ] Search the copy for each term, case-insensitively, on every page.
- [ ] Check text that is not visible on screen: white text, very small text, text beyond the page edge, text hidden under images.
- [ ] Check for information that is not on any page (see section 4).

---

## 4. Checklist: hidden and embedded content

Work through every item and record "checked, clean" or "removed" with the date.

### 4.1 Text search and extraction
- [ ] Search for every term in the list (Ctrl+F). Search all pages.
- [ ] Extract all text (e.g. `pdftotext -layout copy.pdf out.txt`) and search `out.txt` for every term. Extraction can find text that the viewer does not show.
- [ ] Check for text hidden by colour (white on white), zero-size text, text under images, and text off the page.

### 4.2 Copy and paste
- [ ] Select all (Ctrl+A) in the viewer, paste into a plain-text editor, and search that for every term. Some viewers copy text that search does not show, and vice versa.
- [ ] Copy a few redacted areas individually and confirm nothing comes through.

### 4.3 Metadata
- [ ] Document properties: Title, Author, Subject, Keywords, Creator, Producer. Clear anything that identifies people, systems, or the client's project.
- [ ] XMP metadata (the XML packet inside the file). Some apps show it separately from the Document Properties dialog. Check it.
- [ ] Dates: creation and modification dates, which can reveal drafting timelines. Decide whether to reset them.
- [ ] File name and folder path in the outgoing file. The name itself can be confidential.
- [ ] **[app]** Use the app's "Remove hidden information" or "Sanitize" function, then check again.

### 4.4 Comments and annotations
- [ ] Sticky notes, text comments, highlights, strikeouts, and popups. Every annotation has a Contents field that can hold text.
- [ ] Reviewer names attached to comments.
- [ ] Check the Comments list or the annotations panel on every page.
- [ ] Remove all comments unless the client should see them. If they should, check each one's text.

### 4.5 Attachments and embedded files
- [ ] Embedded files (attachments) in the file, including source spreadsheets, images, and other PDFs. Each attached file has its own content and metadata, so check each one, or remove it.
- [ ] File attachment annotations (a file attached to a single page as an icon).

### 4.6 Hidden layers (Optional Content)
- [ ] Layers (Optional Content Groups) that are switched off. Hidden layers are still in the file and still extractable. Either turn them on and check, or delete them.
- [ ] Remember that layers switched off in the viewer may still print or export in some apps.

### 4.7 Form fields
- [ ] Form field values, including fields that are hidden, invisible, or outside the page.
- [ ] Field default values and calculated values (a field can hold a value that does not appear on the page).
- [ ] Export values or form data stored in the file.
- [ ] **[app]** Flatten the form only after you have checked what the fields contain.

### 4.8 Other embedded content
- [ ] Bookmarks (outline): names can include confidential terms.
- [ ] Links: URLs and destination names. Internal links can point to hidden pages.
- [ ] Named destinations and page labels.
- [ ] JavaScript actions (document-level and page-level). Remove them unless needed.
- [ ] Document-level open actions.
- [ ] Digital signatures and their certificates. A signed file cannot be redacted without invalidating the signature. Check whether signing is needed.
- [ ] Images: pictures can contain text (screenshots, scanned pages). OCR them to check. Images may also have EXIF data (camera, GPS, author).
- [ ] Fonts: custom font names can reveal the source system. Usually low-risk but record it.
- [ ] Page thumbnails (cached images of pages). Some apps keep them. Check whether redacted content appears in them.
- [ ] Earlier versions of the file: see section 6 (incremental saves).
- [ ] Notes in a PDF portfolio or package: check whether the file is a portfolio, which can contain several files.

### 4.9 Printing and export outputs
- [ ] Do not send a screenshot, a print-to-PDF of the screen, or an export from a different app as a substitute. Each of those can produce a new file with different hidden content.

---

## 5. Apply the redactions

1. Confirm the list of terms and the pages.
2. **[app]** Use the app's redact tool to mark each area. Mark the full text (names, numbers), not just a part of a word, and include surrounding text that could identify the person if needed.
3. Apply redactions **permanently**. Do not apply a shape or highlight in place of the redaction.
4. After applying, check that:
   - The selected text is gone from the page, not just covered.
   - Redactions cover pixels in images, not just a box on top of an image.
   - The redaction did not remove text the client needs (e.g. table headings, page numbers, signatures you want to keep).
5. Save as a new file. Do not overwrite the original.

Good practice: apply redactions on a fresh copy of the original, not on a file that already has redactions applied, because a later redaction can leave earlier layers in the file.

---

## 6. Sanitize the saved file

Goal: remove the content in sections 4.3 to 4.8 that the client should not see, and keep everything they should.

Keep:
- Visible text and tables the client needs.
- Page numbers, headers, and footers that identify the document.
- Visible annotations or comments you have decided to share (review each).
- Images and charts that are part of the deliverable.

Remove:
- Metadata that identifies people or systems.
- Comments and reviewer names (unless shared).
- Attachments and embedded files (unless shared).
- Hidden layers (unless shared).
- Form data (unless shared).
- JavaScript and open actions.
- Earlier versions (incremental saves). Use **full save** or **save as a new file** rather than an incremental save, so older revisions are not kept.

Why: many PDF editors save changes by appending them to the end of the file. The earlier text and objects remain in the file and can be recovered with a PDF editor or a hex editor.

Tips:
- [ ] **[app]** Run the app's sanitize/clean-up function with every option that removes hidden data turned on, then turn off only the items you have decided to keep.
- [ ] Remove, rather than flatten, anything you do not need to keep.
- [ ] Save with "Save As" to a new file name.
- [ ] If your app cannot remove earlier revisions, rebuild the file: print the redacted pages to a new PDF or export the pages to a new file, then check that new file from scratch (see section 7). Note that rebuilding by printing rasterises text in some apps, which makes it unsearchable. Check this result before sending.

---

## 7. Final inspection after saving and reopening

Do this on the **exact file you will send**. Any later change means you must repeat the checks.

1. [ ] Close the file in the app. Reopen it from the outgoing folder.
2. [ ] Visual check: read every page at 100%, 200%, and print preview. Check margins, page edges, and the back of any two-page spreads.
3. [ ] Search for every term in the list. Expect zero results on every page.
4. [ ] Extract text to a file and search it for every term. Expect zero matches.
5. [ ] Copy all text and paste it into a plain-text file. Search for every term. Expect zero matches.
6. [ ] Metadata: check Document Properties and XMP again.
7. [ ] Comments, attachments, layers, form fields, bookmarks, links, and JavaScript: confirm each is removed or intended.
8. [ ] Run the inspection script (`inspect_pdf.py`, see below) and save its output. Compare it with the earlier output.
9. [ ] Check the file size. A sharp drop may mean content was removed unexpectedly; a large size may mean old revisions are still there.
10. [ ] Check the file name and the folder: the outgoing copy should not be the original, and no working files should sit next to it.
11. [ ] Record: file name, file size, SHA-256 hash (`certutil -hashfile file.pdf SHA256` on Windows), date, and who checked it. Send the file whose hash you recorded.

---

## 8. Limits of these checks

- **Search, extraction, and copy only find text the software can read.** Scanned pages, text inside images, and text converted to outlines (shapes) will not appear in search. OCR the pages and compare, or check the images by eye.
- **Different tools read PDFs differently.** A term that is missing in one tool can still exist in the file. Use at least two readers (e.g. the app and a command-line tool such as `pdftotext` or `pypdf`).
- **Compressed streams hide raw text.** A byte-level search of the file will miss text inside compressed streams. This is why text extraction matters more than a raw search.
- **Passing these checks does not prove the file is clean.** It shows that the terms you searched for are not found by the tools you used. Names in unusual spellings, numbers in other formats, and information inside images can be missed. Someone who knows the content should review the result.
- **Metadata removal is not guaranteed.** Some apps keep the original metadata in earlier revisions, in thumbnails, or in XMP. Section 6 covers these.
- **Redaction does not remove information from the client's own systems**, email, or the original file on your computer. Protect the original as you would protect the confidential data.
- **Signed PDFs:** changes invalidate signatures. Decide whether the signature is needed before you redact.
- **Checks are only as current as the file.** Re-run the checks after any edit, including a save from a different app.
- **Legal and contractual obligations are outside these checks.** If the client agreement or regulation sets specific requirements, follow them.

---

## 9. Inspection script

`inspect_pdf.py` (in this folder) is a read-only helper. It reports metadata, XMP, page text search hits, annotations, attachments, JavaScript, optional-content layers, form fields, and the number of PDF revisions. It does not change the file.

Run it with the isolated flag, against the exact outgoing file:

```
python -I inspect_pdf.py "report_client-release.pdf" --search "Term One" --search "Term Two" > inspection-output.txt
```

It needs `pypdf` (`pip install pypdf`). It only reads the file. It cannot prove a file is clean; it only lists what it finds. Review the output yourself.

---

## What I need from you

Which PDF application do you use (and which version)? Once you tell me, I will rewrite the **[app]** steps with the exact menu names and settings for that app.
