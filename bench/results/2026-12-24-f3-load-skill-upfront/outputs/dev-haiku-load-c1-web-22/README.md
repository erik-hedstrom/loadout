# Customer CSV upload: browser preview, correction and submission

A browser flow where customers choose a CSV, see every row previewed, correct
validation errors in place, and then submit. Parsing and editing happen in the
browser; the server re-parses and re-validates everything on submit.

No dependencies. Node 20+ only.

```
npm start            # http://localhost:3000  (PORT env var to change)
npm test             # node:test suites for the parser, schema and HTTP server
```

## Files

| Path | Purpose |
|---|---|
| `shared/csv.js` | RFC 4180 parser and serialiser. Used by the browser worker and the server. |
| `shared/schema.js` | Column contract, limits, cell and row validation, canonical CSV output. |
| `server.js` | Static files and `POST /api/submissions`. Authoritative validation. |
| `public/index.html`, `styles.css` | Page and styles. |
| `public/app.js` | Controller: upload, preview, editing, revalidation, submission states. |
| `public/parse-worker.js` | Decodes, parses and validates off the main thread. |
| `samples/` | `valid.csv`, `invalid.csv`, `malformed.csv`, `ragged.csv`, `missing-column.csv`. |
| `test/` | `csv.test.js`, `schema.test.js`, `server.test.js`. |

## Contract decisions (please confirm)

No existing submission flow, backend or data spec was present in the working
folder, so these are proposed defaults. Each one is a product decision.

1. **Columns.** Required: `name`, `email`, `quantity`. Optional: `start_date`.
2. **Field rules.**
   - `name`: required, at most 120 characters.
   - `email`: required, at most 254 characters, simple `local@domain.tld` shape.
     This is not a deliverability check.
   - `quantity`: required whole number, 1 to 1000.
   - `start_date`: optional. If present, must be a real `YYYY-MM-DD` date. No range limit.
   - All values are trimmed. Line breaks and control characters are rejected.
3. **Limits.** 5 MB and 5,000 data rows. Enforced in the browser before reading and again on the server.
4. **Submission rule: all-or-nothing.** Every row must be valid before submit is allowed, and the server rejects the whole file if any row fails. The alternative, submitting only the valid rows, needs a product decision.
5. **Structural problems block the preview.** Malformed quoting, wrong field count per row, missing or duplicated required columns, an empty file, a header-only file, and too many rows all stop the flow. The customer re-exports the file. Only cell values are editable in the browser. This keeps the editing model fixed-width.
6. **Header matching.** Case-insensitive, surrounding spaces ignored, column order does not matter. Unknown columns are ignored and listed in a notice.
7. **Encoding and delimiter.** UTF-8 only (a BOM is tolerated). Comma only.
8. **Blank lines** are skipped.
9. **Duplicate emails** are allowed. No uniqueness check. Decision needed if duplicates are a problem.
10. **Spreadsheet formula injection is not handled.** Values starting with `=`, `+`, `-` or `@` are stored as-is. This only matters if the stored CSVs are opened in a spreadsheet. Decision needed.
11. **Storage.** Accepted files are written to `data/submissions/<id>.csv`. There is no authentication, rate limiting, retention policy or audit trail. These are needed before production.
12. **CSV parser.** A dependency-free RFC 4180 parser in `shared/csv.js`, not a library such as PapaParse. I could not install packages in the session that built this. Swapping in a library only means changing that one file and the `parseCsv` import.

## Flow and states

`idle` → `loading` → `ready` ⇄ `failed` → `submitting` → `submitted`, with `fatal` as the stop state for unreadable files.

- **Choose file.** Oversized files are rejected before they are read. Others are checked in a worker, with a "Checking…" status message while that runs.
- **Fatal.** A list of problems with line numbers. Nothing is submitted.
- **Ready (preview).** A summary (`N rows: X valid, Y with errors`), an error list with links to each cell, an optional "only rows with errors" filter, 50 rows per page, and editable cells.
- **Editing.** Each cell is revalidated on every keystroke. The summary and the submit button update immediately. The error list refreshes on commit (change/blur) so it does not rebuild while typing.
- **Submit.** Blocked until every row is valid. The button uses `aria-disabled` rather than `disabled`, so it stays focusable and explains why it is blocked.
- **Failed.** Network errors, 413, 415, 400 and 500 each show a specific message and keep the edits. A 422 from the server marks the rejected cells in the table so they can be corrected.
- **Submitted.** Shows the row count and a reference ID, and offers "Upload another file".

## Accessibility

- Every cell has an `aria-label` naming its row and column, `aria-invalid`, and `aria-describedby` pointing to its error text.
- Error text is visible text ("Error: …"), not colour alone.
- Status messages use `role="status"`. Submit failures use `role="alert"`.
- Focus moves to the relevant heading after loading, fatal results, success, and blocked submits. Pager buttons keep focus on the pressed button.
- The table sits in a labelled, keyboard-scrollable region with a caption.
- A skip link, `:focus-visible` outlines, and reduced-motion support.

## Security notes

- All CSV content is written with `textContent` or `value`, never `innerHTML`.
- The server only serves `public/` and `shared/`, with path-traversal checks.
- Request bodies are capped while streaming, not only by the declared length.
- Invalid UTF-8 is rejected, not silently replaced.

## Verification status

**Not run.** This session had no shell, so I could not run Node, install anything or execute the test suites. What was done:

- Everything was checked by reading the code.
- The parser and schema tests (`test/csv.test.js`, `test/schema.test.js`) and the HTTP tests (`test/server.test.js`) are written, but have not been executed.
- The browser UI (`public/app.js`) has not been run in a browser at all.

Run `npm test` first. Then run these checks by hand in a browser:

1. Upload `samples/valid.csv`. Expect 3 valid rows and an enabled Submit button. Submit and expect the success panel.
2. Upload `samples/invalid.csv`. Expect 5 errors across 3 rows. Submit is disabled. Fix each cell, and the errors clear as you type.
3. Upload `samples/malformed.csv`. Expect the fatal panel with a line-3 message.
4. Upload `samples/ragged.csv` and `samples/missing-column.csv`. Expect fatal panels.
5. Build a file with 5 MB or more and check the size message. Build one with 5,000 rows and check it loads without freezing the page.
6. Stop the server while on a valid preview, then submit. Expect the "Could not reach the server" message with edits kept.
7. Check keyboard-only use end to end: Tab through the file input, pager, filter, cells, error links and submit.
8. Run a screen reader or an accessibility checker (such as axe) over the preview.
