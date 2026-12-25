# PDF redaction and sanitizing checklist (before sending to a client)

Your PDF application was not specified, so the steps below use **Adobe Acrobat Pro** (Windows) as the reference, with notes for other tools. Tell me which app you use and I will rewrite the steps for it exactly.

---

## 1. Permanent redaction vs. visual cover-up

| | Visual cover-up | Permanent redaction |
|---|---|---|
| How it looks | Black box over text | Black box over empty space |
| What's in the file | Original text still in the page content; box is a shape or annotation on top | Text glyphs, and image pixels under the mark, removed or overwritten |
| Search (Ctrl+F) | Finds the hidden text | Does not find it |
| Select-all / copy | Hidden text copies out | Not copied |
| Text extraction | Hidden text extracted | Not extracted |
| Can it be undone? | Yes: move/delete the box, or use Edit tools | No (for the redacted content) |

**Rule:** a black box you drew yourself, a highlight, a white rectangle, or a "Redact" annotation that has not been *applied* is a cover-up. Only the **Apply** step (Acrobat: Tools > Redact > Apply) makes it permanent.

---

## 2. Before you start

- [ ] Work on a **copy**. Keep the original untouched.
- [ ] Make a **list of sensitive terms** (names, account numbers, phone numbers, email addresses, project codenames, internal costs, internal authors' names). You will search for each one at the end.
- [ ] Decide what the **client should see**: which pages, which sections, whether bookmarks, links and form fields must survive.
- [ ] Note the **document's history**: if the file was saved as an incremental update, older versions of the text may still be in it (see section 9).

---

## 3. Text search and extraction (the main leak)

- [ ] Search each sensitive term with Ctrl+F (Acrobat: Edit > Find, "Whole words" off, case-insensitive). Expect **zero** hits after redaction.
- [ ] Check variants: dates in different formats, phone numbers with/without spaces, names split across a line break, and text with different capitalization.
- [ ] Check text hidden by design: white or near-white text, text set to a tiny font size, text at the page edge, text outside the page's visible crop box, text under an image, and text in pages you intend to delete.
- [ ] Check OCR / scanned pages: an image of text will not be found by search, so inspect these **visually** at 100% zoom. If the text is in an image, redact the **pixels** (Acrobat's Redact tool does this on the image region).
- [ ] Check table cells, headers, footers, page numbers and figure captions. These are often missed.

---

## 4. Copy and paste

- [ ] Ctrl+A on each page, paste into a plain-text editor (Notepad). Search the pasted text for each sensitive term.
- [ ] Repeat for the whole document (select all pages, or use Edit > Select All with the Hand tool).
- [ ] Copy a few redacted areas by drag-selection to confirm they are blank.

---

## 5. Metadata (document properties and XMP)

- [ ] File > Properties (Description, Advanced / Custom properties): check Title, Author, Subject, Keywords, Creator, Producer, Creation and modification dates.
- [ ] Custom properties: remove any that name people, projects, or internal systems.
- [ ] XMP metadata: ask Acrobat to remove it as part of sanitizing (see section 10). Check that XMP fields such as "creator" and "document history" are gone or acceptable.
- [ ] Check the **file name** itself (e.g. `Falcon-internal-costs-v3.pdf`). The file name is not inside the PDF but is still sent with it.

---

## 6. Comments and markup

- [ ] Open the Comments list (Acrobat: Comment tool > Comments List / Show Comments List). Delete all reviewer comments, sticky notes, highlights, strikeouts, and "replies".
- [ ] Check **the author name and dates** on remaining comments, if any.
- [ ] Check for Form-field annotations and Widget annotations that carry hidden notes.
- [ ] Check for **Redact annotations that were never applied**. Either apply them (Section 8) or delete them. Do not leave them as the only protection.

---

## 7. Attachments and embedded files

- [ ] Open the Attachments pane (paperclip icon). Remove every attached file, including spreadsheets, images, source Word files and fonts that were embedded as files.
- [ ] Check for **embedded files inside annotations** (e.g. a file attached to a sticky note), which may not show in the pane.
- [ ] Check for **portfolio/packages** (PDF packages containing multiple documents). Export or remove each part.

---

## 8. Hidden layers and optional content

- [ ] Open the Layers panel. Look for layers that are **off** by default (they may contain internal notes, draft content or old versions of a figure). Delete them or flatten them.
- [ ] Check for layers with names that reveal internal content (e.g. `INTERNAL`, `DO NOT SEND`).

---

## 9. Form fields and scripts

- [ ] Form fields: check the field **values** (not just the visible text). Filled-in values, hidden fields, and default values can contain sensitive data. Clear or remove fields the client does not need.
- [ ] JavaScript: remove document-level and field-level scripts (Acrobat: Sanitize removes them; check Tools > JavaScript if available).
- [ ] Links and actions: check links for internal URLs, file paths, or internal server names. Check bookmarks (Outline panel) for internal names such as "Draft - do not share". Keep links the client needs.
- [ ] Named destinations and page labels: check for internal labels.

---

## 10. Other embedded content

- [ ] **Incremental saves / revision history.** If the file was edited and saved over an earlier version, the earlier text may still be in the file. Always save as a **new file via Save As** (or run a full sanitize that rewrites the file) rather than an incremental Save.
- [ ] **Digital signatures.** A signed PDF cannot be edited without breaking the signature. Remove signatures first (or re-sign) if they are not needed, and check signature fields for internal details.
- [ ] **Thumbnails** and **page-level annotations** that have been hidden: check with the "Show All" or "Hide" toggles.
- [ ] **Document ID / Producer / Creator** strings may name the internal template or workstation. Sanitizing usually resets some, but check.
- [ ] **Accessibility tags and alt text** may contain internal descriptions. Review the alt text on images.
- [ ] **Off-page content** outside the crop box. Set View > Show Page Boundaries and look for content beyond the page.
- [ ] **Embedded fonts** can carry font names that reveal internal font licensing or tools. Minor, but sanitize removes unused fonts in most cases.

---

## 11. Apply the redactions (Acrobat Pro, Windows)

1. Open a copy of the file. Tools > **Redact** > **Find Text** (or **Mark Area**). Search each term from your list.
2. Mark each hit. Review each mark: click **Review Redactions**. Remove marks that are not sensitive (you want to keep these visible).
3. For image areas, use **Mark Area** and drag over the region.
4. Click **Apply** and confirm the warning. Acrobat asks whether to remove the content permanently; say yes.
5. Save as a **new file** (File > Save As), not an overwrite.

---

## 12. Sanitize the document (remove hidden information)

Acrobat: **Protect > Remove Hidden Information** (or **Tools > Sanitize Document**). This removes:
- metadata, hidden layers, embedded files, comments and markup, JavaScript, links, form data, and other hidden content.

**Keep what the client should see.** In the sanitize dialog, **uncheck** any item the client needs, for example:
- Links and bookmarks: keep them if they help navigation and contain no internal references.
- Form fields: keep them if the client must fill them in.
- Document title and author: keep if they are shared and approved.
- Comments and markup: keep only if the client has been asked to review them; otherwise remove.

After sanitizing, **re-run the search and extraction checks** (sections 3 and 4). Sanitizing does not always remove the redaction marks, so confirm the redactions are still in place.

**Preserve the content the client should see:**
- Save as a new file and keep the original.
- Do not flatten pages you want searchable. Flattening (rasterizing) removes text and makes the client unable to search, copy or read accessibility text.
- Keep page count, page order, and bookmarks the client needs.
- Keep fonts and images that are part of the visible content. Only remove what is hidden or sensitive.

---

## 13. Other PDF applications (quick notes)

- **Foxit PDF Editor / Foxit Reader:** Protect > Redact; apply and then Remove hidden information; similar steps to Acrobat.
- **macOS Preview:** Markup tools are **not redaction**. Black boxes drawn in Preview leave the text in place. For true redaction you need Acrobat or another tool; flattening via Print to PDF removes hidden content but also all selectable text (see section 14).
- **Chrome / Edge "Print to PDF":** This does **not** remove hidden text. It re-saves the text layer, so text under black boxes is still in the output. Do not use it as a redaction step.
- **Microsoft Print to PDF / Word export:** Same problem: the text is kept. Redact in the source before export, or use a dedicated redaction tool.

---

## 14. Last-resort option: rasterize (flatten to images)

If you can't use true redaction, convert each page to an image and rebuild the PDF from those images. This removes all text, metadata, comments, layers, attachments and links.

Cost: the client cannot search, select or copy text. Accessibility is lost. If you need searchable text, you would have to OCR, which creates a new text layer, so you must check that layer as well.

Use this only when the client does not need searchable text.

---

## 15. Final inspection (after save and reopen)

Do all of these on the **saved file**, after closing and reopening it.

- [ ] **Close the file and reopen it** in the same app. Confirm the redacted areas still look correct.
- [ ] **Search** (Ctrl+F) every term from your list. Zero hits required.
- [ ] **Select all, copy, paste** into Notepad. Search the pasted text again.
- [ ] **Visual check at 100% and at fit-page zoom** for every page. Look at small text, headers, footers, table cells, and image areas.
- [ ] **Open in a second viewer** (e.g., Chrome or Edge built-in viewer) and repeat the search and visual check. Rendering differences can reveal leftovers.
- [ ] **File > Properties**: confirm metadata is what you intend.
- [ ] **Comments list, Attachments pane, Layers panel, Bookmarks, Form fields, Signature panel**: each should show only what the client should see.
- [ ] **File size**: a sanitized file usually shrinks. If the file is larger than the original and you did not add content, you may have saved incrementally. Re-save as a new full copy.
- [ ] **Raw check (optional, technical):** open the PDF in a hex or text editor and search for the sensitive terms. Be aware this will not find text inside compressed streams, so a clean raw search is not proof of removal. Treat it as a supplementary check only.
- [ ] **Record the result:** note the date, the tool and version used, the terms searched, and the result.

---

## 16. Limits of these checks

- **Search only finds what you searched for.** If a sensitive term is not on your list, the search will not flag it. Use a complete list, and include variants.
- **Compressed or unusual content may be missed.** Text in some fonts, OCR layers, and some object streams can evade search. Visual checks and a second viewer reduce this risk but do not remove it.
- **Image content is not text.** A redaction mark over an image hides it only if the mark was applied to the pixels. A scanned page with sensitive text needs a visual review.
- **Sanitizing is not exhaustive.** Tools remove a standard set of hidden items. Unusual embedded data (custom streams, app-specific data, unknown annotation types) may not be removed.
- **File-system and transfer metadata is outside the PDF.** File names, file paths in the document's history, the email or upload metadata, and the file's owner on your computer are not removed by PDF tools.
- **Your app's behaviour may differ from the steps here.** Check the version you use. Redaction features have changed between versions.
- **This is not legal advice.** Confirm with whoever owns the confidentiality obligations (your manager, legal team, or the client's data policy) what must be removed.
- **Do not upload the confidential file** to an online redaction, PDF or "scan" service to check it. Use local tools only. If you need a second opinion, use a redacted or dummy copy.

---

## 17. Quick sign-off

- [ ] Sensitive-term list: all zero hits (search, copy, extract)
- [ ] Redactions applied (not only marked)
- [ ] Metadata, comments, attachments, layers, forms, JavaScript, links and bookmarks reviewed
- [ ] Incremental revisions removed (saved as a new full copy)
- [ ] Visual check of every page after reopening, in two viewers
- [ ] Original file kept separately, not sent
- [ ] Result and tool version recorded
