# CSV upload with preview and correction

Customers choose a CSV in the browser. The file is parsed and validated locally, shown as an editable preview with row and field errors, and sent to the server only when they submit. The server runs the same contract again and is the final authority.

## Run

```
npm start            # http://localhost:3000  (PORT to change)
npm test             # node:test; needs Node 18+
```

No dependencies. Samples are in `samples/`:

| File | Expected result |
|---|---|
| `valid.csv` | Preview with 4 rows, all valid; submit enabled |
| `with-errors.csv` | Preview; 1 row valid, 5 rows need correction: 4 with invalid values (`AB 2002`, `AB-2003`, `AB-2004`, `AB-2005`), and `AB-2006` is read-only (wrong number of values, must be fixed in the file). `AB-2005` also has stray quotes |
| `malformed.csv` | Rejected before preview: unclosed quote on line 2 |

## Files

| Path | Role |
|---|---|
| `shared/csv.js` | RFC 4180 parser: quoted fields, embedded commas and line breaks, `""` escapes, CRLF/LF/CR, BOM, line numbers, fatal unclosed-quote detection |
| `shared/schema.js` | The contract: columns, types, limits, header mapping, `analyzeCsv` (browser), `validateSubmission` (server) |
| `server.js` | `POST /api/submissions` (re-validates; 201 / 422 / 400 / 413 / 415) and static files from `public/` and `shared/` |
| `public/index.html`, `app.js`, `styles.css` | Upload, preview table, inline editing, error summary, submit, result |
| `tests/` | Parser, contract, and HTTP tests |

## Flow and states

1. **Choose file.** Rejected immediately if it is not `.csv`, is empty, or is over 5 MB.
2. **Loading.** Status message shown while the file is read as UTF-8 (invalid bytes are rejected, not replaced) and parsed. Yields to the browser first so the message paints.
3. **Failure before preview.** Fatal parse error, missing or duplicate required column, no data rows, or more than 5,000 rows. Shown as an alert; the customer can pick another file.
4. **Preview.** Summary counts, error summary with links to each problem, "show only rows with errors" filter, 50 rows per page. Editing a cell revalidates only that row and updates the table in place, so focus is kept while typing. Row validity changes are announced in a live region.
5. **Submit.** Enabled only when every row is valid. The button uses `aria-disabled` while sending so focus is not lost.
6. **Submitting.** Button shows "Submitting…", the preview is `aria-busy`, 30 s timeout.
7. **Rejected (422).** Server errors are attached to the matching rows by line number, the first flagged cell gets focus, and edits are kept.
8. **Failed (network, timeout, 4xx/5xx).** Alert with a retry. Edits are kept.
9. **Success (201).** Reference ID shown; the preview is hidden. "Upload another file" resets.

Accessibility: labelled file input with hint text; skip link; visible focus; every cell has an accessible name with its line number; `aria-invalid` and `aria-describedby` on each cell; table headers with scope; pagination focus is kept when a button becomes disabled; no colour-only signals (problems are text).

## Contract decisions to confirm

No existing submission flow, product spec or data sample was provided, so the contract below is a working assumption. It lives in one file, `shared/schema.js`, so changes are local.

1. **Columns.** `sku` (required, letters/digits/hyphens, max 40), `quantity` (required, integer 1–10000), `unit_price` (required, decimal 0–1,000,000, max 2 dp), `ship_date` (optional, `YYYY-MM-DD`, real calendar date), `notes` (optional, max 500, no line breaks). These are placeholders.
2. **Header matching.** Case-, space- and hyphen-insensitive. Unknown columns are ignored and not submitted (shown as a note). Missing or duplicate required columns reject the file.
3. **Submission rule.** All-or-nothing: every row must be valid. Nothing is partially accepted. This is my default because no product rule was available; if partial acceptance is wanted, the server must return which rows were stored.
4. **Limits.** 5 MB file, 5,000 data rows, 8 MB JSON body. These are assumptions.
5. **Wire format.** The browser sends trimmed JSON strings with each row's file line number, not the raw file. The server validates every value and rejects unknown columns and non-string values with 400.
6. **Empty optional values** are stored as an empty string. Whether the backend wants `null` is a decision to make.
7. **Rows with the wrong number of values** cannot be fixed in the grid. They block submission, and the customer must fix the source file. The alternative is to let the grid split or merge values, which I did not build.
8. **Stray quotes** (for example `5" tall`) are kept as typed and flagged. Editing the row clears the flag and the value is then validated normally.
9. **Line breaks inside values** are rejected by the contract. Multi-line notes are not supported.
10. **Duplicate SKUs** within one file are allowed. Confirm whether they should be an error.
11. **Encoding and delimiter.** UTF-8 and comma only. Semicolon CSV from some European spreadsheets is not accepted (the parser supports it, the UI does not).
12. **Blank lines** are skipped. In a single-column file, a line with an empty value is also skipped.
13. **Authentication and CSRF** are not in this code. The real endpoint needs both.
14. **Storage.** `server.js` keeps submissions in memory. Replace the `store` array with the real persistence layer.

## Verification status

Bash was not available in this session, so **nothing was executed**: the tests, the server and the browser UI have not been run. Verification so far is by reading the code against the cases above. Before relying on this, run `npm test` and load `samples/with-errors.csv` in a browser.
