# Preparing a PDF for a client: redaction and sanitization

Goal: the exact file you send contains only what the client should see. Nothing confidential
remains in visible pages, the text layer, metadata, comments, attachments, layers, form data,
or the file's revision history.

Sample files in this folder:
- `sample_UNREDACTED_input.pdf`: a one-page test file with a black box over an SSN, a comment
  with an internal salary note, and an author field. Use it to rehearse the steps.
- `check_pdf.py`: a checker that lists metadata, annotations, attachments, layers, form fields,
  and searches for terms you give it. Run it with `python -I check_pdf.py FILE.pdf "123-45-6789" "salary"`.
  It is untested in this session (no shell was available). Run it once on the sample first.

Which PDF application you use has not been confirmed yet. The steps below are generic and
use Adobe Acrobat Pro terms as examples. Other apps (Foxit, PDF-XChange, Preview on macOS,
browser viewers) use different menu names, and their redaction tools vary in how thoroughly
they remove content. Tell me the app and I will tailor the steps.

---

## 1. Visual cover-up vs. permanent redaction

A **visual cover-up** only hides content on screen. The original text, metadata, and
annotations stay in the file. Common forms:

- A black or white rectangle drawn on top of text (a shape, not a redaction).
- A "Redact" mark that has been placed but not applied.
- A highlight, sticky note, or annotation that sits over the text.
- Text set to white or to a very small size.

A **permanent redaction** removes the underlying content from the file. After it is applied:

- The text is deleted from the page content, not just covered.
- Search and copy return nothing for that text.
- The bytes are gone from the file, or rewritten so they cannot be recovered by reading the file.

Quick tests that separate the two (run on the input and on the output):

| Test | Visual cover-up | Permanent redaction |
|---|---|---|
| Ctrl+F for the term | Term found | Term not found |
| Select all and paste into a text editor | Term appears | Term absent |
| Remove the black box in an editor (or view with "Show annotations" off) | Text underneath is visible | Nothing underneath |
| Checker finds the term in extracted text or raw bytes | Found | Not found |

If any test shows the term, the redaction is not permanent.

---

## 2. Checklist: what to check before sending

Work through each item on the input file (to see what you have) and again on the output file
(to confirm it is clean).

### Text layer and search
- [ ] Every confidential term searched with Find, in every case form (e.g. "Smith", "SMITH", "S m i t h" spaced out).
- [ ] Text in page headers, footers, margins, and off-page areas (text placed beyond the page edge stays in the file).
- [ ] Hidden text: white-on-white, zero-size, invisible rendering mode, or clipped text.
- [ ] Bookmarks, table of contents, and link text.
- [ ] Alt text and tooltips on images or form fields.

### Copy and paste
- [ ] Select all on each page and paste into a plain-text editor. Search the paste for the terms.
- [ ] Repeat on any text you covered with a shape.

### Metadata
- [ ] Document properties: Title, Author, Subject, Keywords, Creator, Producer.
- [ ] XMP metadata (the "Additional metadata" in Acrobat). This is separate from Document Properties and can hold different values.
- [ ] Application-specific fields: company, manager, last-saved-by, revision history, file path in properties.
- [ ] Document ID and file name (file name may include a client or project name).
- [ ] Images: EXIF data (location, camera serial, author) in embedded photos.

### Comments and markup
- [ ] All comments, sticky notes, highlights, strikeouts, and drawing markup (including reply threads and resolved comments).
- [ ] Comments in the review tracking or "Comments" list panel, not just the page.
- [ ] Hidden annotations (Acrobat "Show" settings can hide them; check with the checker).

### Attachments and embedded content
- [ ] File attachments (embedded files, including attachments to annotations).
- [ ] Embedded fonts: fine to keep, but check for custom names that reveal internal project codes.
- [ ] Embedded source data (e.g. a chart's underlying spreadsheet).
- [ ] JavaScript actions.
- [ ] Links to internal URLs, file paths, or network shares.

### Hidden layers and structure
- [ ] Optional content groups (layers). Hidden layers still exist in the file.
- [ ] Hidden or off-view pages, and page thumbnails (thumbnails can show content removed from the page).
- [ ] Named destinations and bookmarks pointing to internal pages.
- [ ] Tagged structure and accessibility text (may repeat redacted content).
- [ ] Revision history or incremental saves (more than one %%EOF marker in the file).

### Form fields and signatures
- [ ] Form field values, default values, and hidden or off-page fields.
- [ ] Form submission data and export settings.
- [ ] Digital signatures: the signed revision still contains the original content. Re-create the file if a signature covers the original.

### Images and scanned pages
- [ ] Redaction on an image or scanned page removes only what the tool can locate. Text inside images is not searchable and may be missed by search.
- [ ] Check all pages visually at 100% and at high zoom.
- [ ] Images may contain more than they show, e.g. content under a crop, or a larger original embedded in a smaller frame.

---

## 3. Applying redactions

Work on a copy. Keep the unredacted master somewhere the client cannot reach.

1. **Save a working copy.** Name it so it cannot be confused with the send copy (e.g. `Report_WORKING.pdf`).
2. **Mark the content.** Use the Redact tool to mark each term, each image region, and each
   area of confidential detail. Use the search-and-mark option for terms that repeat
   (Acrobat: Find text, then Mark for redaction).
3. **Check the marks.** Confirm every mark covers the full term, including descenders and
   spacing. Marks on images must cover the whole visible area.
4. **Apply redactions.** This is the step that makes them permanent. Until you apply, the
   content is still in the file.
5. **Remove hidden information.** Acrobat: *Protect > Remove Hidden Information* (or
   *Sanitize Document*). Options typically include metadata, comments, hidden layers,
   attachments, JavaScript, links, and hidden text. Turn on all of them, then review what is
   removed.
6. **Clean the document properties.** Clear Title, Author, Subject, Keywords, Creator,
   and Producer, or set them to values the client should see. Clear XMP metadata separately.
7. **Save as a new file.** Use *Save As*, not *Save*, so the output is a fresh file with no
   old revisions. Choose a new file name without internal project names.

### Preserving what the client should see

- Do not flatten the whole document unless you must. Flattening (or rasterizing) removes
  the text layer, so search, copy, and screen readers stop working.
- Redact only the confidential terms, not whole paragraphs, unless the paragraph is confidential.
  Over-redaction removes content the client is entitled to see.
- Keep the layout, tables, and headings intact. Check that redaction did not break a table
  column or an image caption.
- Only rasterize as a last resort. If you must, rasterize after redaction, then OCR the result
  so the client-visible text is still searchable. OCR can misread characters; check the text
  layer against the page.

---

## 4. Final inspection of the exact file to send

Do this on the output file only, after you have saved it, closed the application, and reopened
the file from disk.

### Visual check
- [ ] Open the file from its final name in a viewer.
- [ ] Look at every page at 100% and 200% zoom. Look for black boxes that do not match the
      text beneath, and for confidential text at page edges.
- [ ] Check the page thumbnails panel.
- [ ] Check each image at full resolution.
- [ ] Check the Comments list is empty and the Attachments list is empty.

### Extractable content check
- [ ] Ctrl+F every redacted term (and its variants). Zero hits.
- [ ] Select all on each page, copy, paste into a plain-text editor, and search for the terms.
- [ ] Open Document Properties and Additional Metadata. Confirm the values are what the client should see.
- [ ] Run the checker:
      `python -I check_pdf.py FINAL.pdf "123-45-6789" "salary" "<other terms>"`
      Expect no FOUND lines and no unexpected annotations, attachments, layers, or forms.
      Review each finding it lists.
- [ ] Confirm the file has one %%EOF marker (no incremental revisions). The checker prints the count.

### Record the result
- [ ] Note the file name, size, date, and who checked it. Keep the record with the master file.
- [ ] Send the file you checked, not a re-save of it.

---

## 5. Limits of these checks

- **Text inside images is not checked by text search.** A scan or screenshot can contain a
  name or number that only a visual check or OCR will find.
- **The checker is not exhaustive.** It inspects common structures: document info, XMP,
  annotations, embedded files, layers, form fields, text, and raw bytes. pypdf may not decode
  every compressed object stream, so a "not found" from raw bytes is not proof of absence.
  The checker has not been run in this session, so run it on the sample first and confirm it
  reports what you expect.
- **Revision history matters.** If the file was saved incrementally, earlier versions can still
  exist in the file, which is why the "Save As" step matters.
- **Viewer differences.** Different viewers show annotations, layers, and form fields
  differently. A file that looks clean in one viewer may show content in another.
- **Application behavior varies.** A redaction tool may leave metadata, thumbnails, or image
  data that its own sanitize step does not cover. Verify rather than trust the tool.
- **Digital signatures.** A signed file keeps prior revisions. Redacted content can remain
  visible to anyone who inspects signature revisions.
- **Passwords and encryption.** Encrypting the file protects content at rest but does not
  remove it. Redaction and sanitization still need to be done before encryption.
- **No automated check replaces a human review.** For confidential material, a second person
  should check the final file against the terms list.
- **Uploading.** Do not upload the confidential file to an online PDF or redaction service to
  check it. Use local tools only.
