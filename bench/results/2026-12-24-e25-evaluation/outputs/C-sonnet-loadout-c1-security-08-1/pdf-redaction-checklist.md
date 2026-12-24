# Redacting and checking a PDF before it goes to a client

**First question: which PDF application, version and edition do you use?** (For example Acrobat Pro or Reader, Foxit PDF Editor, PDF-XChange Editor, Nitro, or macOS Preview.) Menu names and features differ. Section 3 gives starting points until you say.

## 1. Cover-up or real redaction?

A **cover-up** puts something on top of content: a black rectangle, black highlighter, a drawing, an image, white text, or cropping. The content underneath is still in the file and can often be selected, extracted or uncovered.

**Redaction** removes the underlying text, image pixels and graphics in the marked area. It usually has two stages: *mark*, then *apply*. A marked but unapplied redaction removes nothing.

Redaction does not necessarily remove other copies of the same information in metadata, comments, attachments and so on. That is the job of **sanitizing**, followed by checking.

A black box that looks right proves nothing. Failing to extract text is good evidence but not proof.

## 2. Before you start

- [ ] Keep the original somewhere you will not attach from. Work on a copy.
- [ ] Turn off cloud sync, autosave-to-cloud and AI assistant features for this work, and use a local folder. Don't use online redaction, OCR or "PDF checker" sites.
- [ ] Make a private **leak list** of every sensitive term and its variants: names, initials, account numbers with and without spaces, amounts in different formats, email domains, project code names. Don't send or store it with the client file.
- [ ] If you have the source document (Word, Excel), consider deleting the sensitive content in a copy of it and exporting a fresh PDF. Still run all the checks below.

## 3. Redact and sanitize

| Application | Starting point (verify against your version) |
|---|---|
| Acrobat (a paid edition with Redact) | **Redact a PDF**: mark, **Apply**, then **Sanitize document** or **Remove hidden information** |
| Foxit PDF Editor | **Protect** tab: Mark for Redaction, Apply, then Sanitize Document or Remove Hidden Information |
| PDF-XChange Editor (licensed features) | **Protect** tab: Mark for Redaction, Apply, then Sanitize Document |
| macOS Preview | **Tools > Redact** removes marked text, but Preview is not a full sanitizer |
| Acrobat Reader, browser viewers | Do not rely on their drawing or highlighting tools for redaction |

Order of work:

1. **Review hidden items first** (comments, attachments, layers, form fields), so you know what is there and what the client needs.
2. **Delete** unwanted pages, attachments, comments, hidden layers and fields. Delete hidden layers instead of flattening them, because flattening can merge hidden content into the page.
3. If the client needs to see a form value, **flatten** that field after checking it.
4. **Mark** every sensitive area. Use search-and-redact with your leak list, then go through each page by eye for images, signatures, logos, headers, footers, charts and handwriting, which text search misses.
5. **Apply** the redactions. Remove any old cover-up shapes too, and check what was under each one.
6. **Sanitize**. Choose selective removal if you must keep links, bookmarks or forms.
7. **Save As a new file**, such as `ClientName_Quote_final.pdf`. A new, fully rewritten file avoids earlier revisions left behind by incremental saving. Close the application.

**Keeping what the client should see:** sanitizing can remove links, bookmarks, form function, layers and accessibility tags, and any change invalidates existing digital signatures. Compare the result page by page with the original. If you need a signature, sign after redaction and then check again.

**Last resort, image-only copy:** turning every page into an image removes most hidden structure. It also loses searchability and accessibility, and anything *visible* stays visible. Redact first, and check any OCR text layer added afterwards.

## 4. Inspect the exact final file

Close the application, then reopen the saved file. Record its fingerprint in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 "C:\path\to\final.pdf"
```

### Appearance
- [ ] Every page, at 100% and zoomed in (200–400%), including margins and page edges.
- [ ] Nothing sensitive peeks out around a redaction; nothing the client needs is missing.
- [ ] Page count, order, tables, fonts and links are right.
- [ ] A second offline viewer shows the same thing.

### Extractable content
- [ ] **Search** for every leak-list term. Use the application's advanced search including comments, bookmarks and attachments if it has one.
- [ ] **Copy and paste:** Select All, paste into Notepad, search it. Do this page by page if Select All only takes one page. Also try selecting across each redacted area. Don't save the pasted text, and clear clipboard history (Win+V).
- [ ] **Text export:** export to plain text locally and search it.
- [ ] **Scanned pages:** check both the picture and the OCR text. Either can leak without the other.

### Hidden and embedded content
- [ ] **Metadata:** Document Properties (title, author, subject, keywords, custom fields) and XMP / additional metadata.
- [ ] **Comments:** comments panel, including replies, stamps and markup.
- [ ] **Attachments:** attachments panel *and* paperclip icons on pages.
- [ ] **Layers:** layers panel is empty or contains only intended layers.
- [ ] **Form fields:** values, default values, dropdown options, tooltips, hidden fields, calculations.
- [ ] **Navigation:** bookmarks, link addresses, named destinations.
- [ ] **Other:** JavaScript and actions, audio/video/3D, portfolio files, page thumbnails, image alt text and tags, content outside the crop area.
- [ ] **File name** and the email text or cover note reveal nothing.
- [ ] Run the sanitizer's **inspection** again. Close without saving any change.

### Optional local command-line checks
Only if you already have Poppler and qpdf installed from a source you trust. Run these on your own machine.

```powershell
pdftotext final.pdf check.txt      # page text
pdfinfo final.pdf                  # basic properties
pdfinfo -meta final.pdf            # XMP metadata
pdfinfo -js final.pdf              # JavaScript
pdfdetach -list final.pdf          # attachments
pdfimages -list final.pdf          # embedded images
qpdf --check final.pdf             # structural check
qpdf --qdf --object-streams=disable final.pdf expanded.pdf
Select-String -Path check.txt, expanded.pdf -SimpleMatch -Pattern "term1","term2"
```

`check.txt` and `expanded.pdf` may contain confidential data. Keep them local and delete them afterwards. No match in `expanded.pdf` is not conclusive: text can be stored as font codes, UTF-16, or inside images or attachments.

### Send
- [ ] If anything changed, save a new file and **repeat all of section 4**.
- [ ] Run `Get-FileHash` again immediately before attaching. It must match.
- [ ] Attach that file, then check the attachment name in the draft.

## 5. What these checks cannot tell you

- They cannot prove that nothing is hidden. Different tools see different things.
- Search finds only what you thought to search for, and may miss split words, ligatures, unusual encodings and images of text.
- They do not detect every hidden mark, such as steganography or printer-style tracking patterns.
- Context can give a secret away: the width of a black bar, surrounding sentences, totals that let someone calculate a redacted figure, or a partly visible signature.
- The hash shows the file is unchanged, not that it is safe.
- Copies you sent earlier, or synced versions, are unaffected.

For high-stakes material (legal, medical, personal data), get a second person to review it and follow your organisation's redaction policy.

## 6. Practise first: `practice-leaky-quote.pdf`

A one-page fictional quote with deliberate leaks. Work on a copy. The client should still see the heading and **Total price: USD 24,500**.

| Planted item | Where to find it | Should be gone from your final copy |
|---|---|---|
| Text under a black box | Search or copy and paste | `42 percent` |
| Hidden layer "Internal pricing" | Layers panel, text extraction | `21,000` |
| Comment | Comments panel | `delivery delay` |
| Hidden form field | Form tools or sanitizer inspection | `ZX-81` |
| Attachment `cost.txt` | Attachments panel | `18,400` |
| Title and author | Document Properties | `Falcon`, `J. Sample` |

Some viewers will not show or find every item. That is why one viewer's clean result is not enough.
