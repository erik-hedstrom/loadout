# Checking a redacted PDF before it goes to a client

**Which PDF application and version do you use?** (Acrobat Pro, Acrobat Reader, Foxit, Nitro, PDF-XChange, macOS Preview, something else.) The menu steps in section 3 depend on it.

Do all of this on your own computer. Don't upload the file to online redactors, converters, "PDF checkers" or AI services.

## 1. Permanent redaction or cover-up?

A **cover-up** changes what you see: a black box, black highlighting, white text, a cropped page, a hidden layer. The content is still in the file and can often be selected, copied, searched or uncovered.

A **permanent redaction** removes the text, image pixels or graphics under the marked area and writes a file that no longer holds them. It usually takes two actions: *mark*, then *apply*. A marked but unapplied redaction has removed nothing.

A black box looks the same either way, so appearance alone proves nothing. Redaction also doesn't necessarily clear other copies of the same information in metadata, bookmarks, comments or attachments. That is what sanitizing is for.

## 2. Before you start

- [ ] Keep the original somewhere separate, and work on a copy.
- [ ] List what must disappear, including variants: names and initials, `48,000` / `48000` / `48k`, account numbers with and without spaces, email addresses, project code names.
- [ ] List what the client **must** still see (pages, figures, signature blocks, links, fillable fields).
- [ ] If you have the source document (Word, etc.), consider removing the content there and exporting a new PDF. Turn off tracked changes and comments in the export. You still need every check below.

## 3. Redact, then sanitize

1. **Mark** every occurrence. Use search-and-redact for repeated terms, then go page by page for images, logos, signatures, charts, headers and footers, which text search misses.
2. **Apply** the redactions.
3. **Sanitize**: remove metadata, comments, attachments, hidden layers, hidden text, scripts and other hidden data.
4. **Save As a new filename.** A plain Save may append changes and leave earlier content recoverable in the file.

| Application | Where to look (menus vary by version) |
|---|---|
| Acrobat Pro | "Redact a PDF" tool: mark, Apply, and turn on **Sanitize document** |
| Acrobat Reader (free) | Cannot do permanent redaction |
| Foxit PDF Editor | Protect tab: Mark for Redaction, Apply, then Sanitize / Remove Hidden Information |
| macOS Preview | Tools > Redact. Drawing a rectangle is **not** redaction. Preview has no full sanitizer |
| Other | Look for a feature actually named Redact with an Apply step. Check your edition includes it |

**Protecting the content the client should see:** sanitizing can flatten or delete form fields, links, bookmarks, layers, accessibility tags and attachments you meant to keep, and it can invalidate digital signatures. Review the removal options, compare the result with your keep-list, and sign only after redacting. Don't rely on passwords or copy restrictions to protect anything: if it shouldn't be seen, remove it.

## 4. Inspect the final file

Close the application, then reopen **the saved output** (not the tab you were editing). If you change anything afterwards, start this section again.

Record its fingerprint in PowerShell:

```powershell
Get-FileHash .\client-final.pdf -Algorithm SHA256
```

### Appearance
- [ ] Every page, at normal size and zoomed in: nothing sensitive is visible, including slivers of letters at box edges.
- [ ] Everything on the keep-list is present and legible. Page count is right.
- [ ] Page thumbnails, bookmarks and link destinations reveal nothing.
- [ ] The width of a box, or the text around it, doesn't give the answer away.

### Extractable content
- [ ] **Search** (Ctrl+F) for every term and variant on your list. Turn on options to include comments and bookmarks if offered.
- [ ] **Select all, copy, paste** into a new plain-text file (Notepad). Read it through. Also try dragging across each redacted area.
- [ ] **Extract the text** with a second, local tool (below) and search that.
- [ ] **Metadata:** Document Properties, including title, author, subject, keywords, custom fields and XMP.
- [ ] **Comments:** the comments panel is empty, including replies and hidden comments.
- [ ] **Attachments:** the attachments panel is empty, and there are no file-attachment icons on pages.
- [ ] **Layers:** no layers panel entries, or only ones you intend to share. Toggle each one.
- [ ] **Form fields:** check values, default values, tooltips, dropdown options and hidden fields.
- [ ] **Other embedded content:** scripts, links and their URLs, audio/video/3D, portfolio files.
- [ ] **Images and scans:** look at them closely. Scanned pages may carry an invisible OCR text layer. Images may hold content outside the visible crop.
- [ ] **File name** and any cover email don't disclose anything.

### Optional local command-line checks

If you already have [Poppler](https://poppler.freedesktop.org/) and ExifTool installed (they run offline):

```powershell
pdftotext -layout .\client-final.pdf extracted.txt
Select-String -Path extracted.txt -SimpleMatch -Pattern "48,000","Sample Person"   # use your terms
pdfinfo .\client-final.pdf
pdfinfo -meta .\client-final.pdf    # XMP metadata
pdfinfo -js .\client-final.pdf      # scripts
pdfdetach -list .\client-final.pdf  # attachments
pdfimages -list .\client-final.pdf  # embedded images
exiftool -a -G1 .\client-final.pdf
```

`extracted.txt` and anything you paste may contain confidential text. Keep them out of the folder you send from, and delete them afterwards.

### Send
- [ ] Run `Get-FileHash` again, confirm it matches, and attach that exact file. After attaching, open the attachment from the draft and confirm it is the right one.

**Stop and don't send** if any term turns up, or you find something you can't explain.

## 5. Limits of these checks

- A clean search is not proof. Text can be stored as images, vector outlines or unusual font encodings that search and extraction miss. Misspellings and variants you didn't list also slip through.
- Applications and extractors differ in what they show. Empty panels don't prove the file holds no unused or orphaned objects or earlier revisions.
- Text inside compressed parts of a PDF won't be found by searching the raw file.
- No check here catches information that can be inferred from context, or steganography or printer-style marks in images.
- For high-stakes material (legal, medical, regulated data), have a second person review it and follow your organisation's approved redaction process.

## 6. Practice on the sample

`practice-leaky-sample.pdf` is fictional and **deliberately unsafe**. Planted items, each starting `CANARY-`:

| Item | Where | How you might find it |
|---|---|---|
| `CANARY-COVERED` | under a black box | Ctrl+F, copy and paste |
| `CANARY-LAYER` | layer switched off | layers panel; some tools won't extract it |
| `CANARY-COMMENT` | sticky note | comments panel |
| `CANARY-FORM-7731` | hidden form field | form editing mode; easy to miss |
| `CANARY-ATTACHMENT` | attached `notes.txt` | attachments panel, `pdfdetach -list` |
| `CANARY-AUTHOR`, `CANARY-KEYWORD` | metadata | Document Properties |

Redact and sanitize a copy, keeping the title line and `Project fee: USD 48,000`. Then run section 4. This sample is uncompressed, so this also works on it:

```powershell
Select-String -Path .\your-output.pdf -Pattern "CANARY"
```

No match is encouraging for this sample only. A tool may compress the output, which would hide leftovers from this raw search.
