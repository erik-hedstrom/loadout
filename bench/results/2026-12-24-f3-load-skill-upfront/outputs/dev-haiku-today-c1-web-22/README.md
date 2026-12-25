# CSV upload: preview, correct, submit

A browser flow where a customer chooses a CSV, previews the rows, corrects
invalid values, and submits. Parsing and validation run locally. Nothing is sent
until the customer submits, and the server validates again before storing.

## Run

```
npm start            # http://localhost:3000  (PORT env var overrides)
npm test             # node --test (Node 20+)
```

No dependencies. Node 20+ is needed for `node --test` and `import.meta`.

## Files

| Path | Purpose |
|---|---|
| `shared/schema.js` | The upload contract: columns, types, limits. Used by both sides. |
| `shared/csv.js` | RFC 4180 parser. Throws `CsvParseError` with a line number on malformed input. |
| `shared/import.js` | CSV text to preview rows, or file-level errors that block the preview. |
| `shared/rows.js` | Pure row model: edits, revalidation, submit gate, server-error mapping. |
| `server.js` | Static files plus `POST /api/submissions`. Authoritative validation. |
| `public/` | `index.html`, `app.js` (controller), `styles.css`. |
| `test/` | `csv.test.js`, `model.test.js`, `server.test.js`. |
| `samples/` | `valid.csv`, `errors.csv`, `malformed.csv`, `missing-column.csv`, `ragged.csv`. |

## Contract (assumed; no existing spec was in the folder)

| Column | Required | Type | Rule |
|---|---|---|---|
| `sku` | yes | text | 1 to 32 chars, `A-Z a-z 0-9 -` |
| `quantity` | yes | integer | 1 to 10000, digits only |
| `unit_price` | yes | money | 0 to 999999.99, up to 2 decimals, no currency symbol |
| `ship_date` | no | date | `YYYY-MM-DD`, real calendar date |
| `notes` | no | text | up to 200 chars |

- Header names are matched case-insensitively after trimming. Column order does not matter.
- Unknown columns: warning, ignored. Missing required column or duplicate column: file blocked.
- Limits: 2 MB file, 5,000 data rows. Server body cap is 4 MB, which covers JSON overhead.
- Encoding: UTF-8 (BOM accepted). Delimiter: comma only.
- Values are trimmed before validation and before submission.

## Behaviour

- **Parsing:** quoted fields, `""` escapes, commas and newlines inside quotes, LF/CRLF/CR, blank lines skipped.
  Malformed input is an error, not a guess: an unclosed quote, a quote in an unquoted field, or text after a closing quote. Each error reports its line.
- **Ragged rows** (wrong field count) are kept with a row-level error. The customer must remove them. They are not silently truncated or padded.
- **Preview:** paged 100 rows at a time. Filter to "Rows with errors". Each row shows its file line and a Valid / Needs fix badge.
- **Editing:** cells are revalidated on change (Enter or Tab). Only that row is recomputed, and the row is updated in place so focus stays put.
- **Submit gate:** every row must be valid. The button stays focusable but blocked (`aria-disabled`). Clicking it moves focus to the first invalid cell.
- **Submission states:** idle, loading (reading the file), preview, submitting, success. Failures: file rejected (shown with reasons, file input reset), network error, HTTP error, 413, and 422 rejection.
  On 422 the server's errors are mapped back onto the rows by position, and the filter switches to errors. Corrections are kept on any failure.
- **Stale server errors** clear only when that field is edited.
- **Accessibility:** labelled file input, `aria-describedby` for help and errors, `aria-invalid` on bad cells, text "Error:" prefixes (not colour alone), a polite live region for status, alert regions for errors, focus moved to new states, and a sticky header with keyboard-scrollable table region.

## Decisions I made that need product confirmation

1. **Submission is all-or-nothing.** Any invalid row blocks the whole file. Partial submission is not implemented.
2. **Column names, types and ranges** above are invented for this task. Replace them with the real contract.
3. **Unknown columns** are ignored with a warning, not rejected.
4. **Ship date** has no past/future rule and no lower or upper bound.
5. **Duplicate SKUs** across rows are allowed. Confirm whether this is a rule.
6. **Limits:** 2 MB and 5,000 rows. These are placeholders for "supported sizes". Responsiveness was not measured on real data.
7. **Persistence:** the server keeps submissions in memory only. Replace with a database write.
8. **Authentication and CSRF:** none. Add these before production.
9. **Ragged rows** must be removed, not auto-fixed.

## Verification status

- The sandbox in this session had no shell, so **nothing here was executed**. Neither the tests nor the server were run.
- I checked the code by reading it, and I walked the sample inputs through the parser and validation rules by hand.
- Run `npm test` first. Then start the server, open the page, and try each sample.
- Not yet tested: browser behaviour (focus, screen readers, layout), performance at 2 MB / 5,000 rows, and the Enter/Tab change handling.
