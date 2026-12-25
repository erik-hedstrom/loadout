# Accented names skipped by the CSV import

**Scope:** no real code, input or logs were available. `importer_before.py` is an invented
stand-in, so the cause below is a hypothesis about your system, not a finding.
**Nothing here has been executed.** The results are predicted by reading the code.

## Trace of one row: `1002,José Núñez,jose@example.com`, saved as Windows-1252

| Stage | Before | After |
|---|---|---|
| File bytes | `é`=`E9`, `ú`=`FA`, `ñ`=`F1` | same |
| Decoding | UTF-8 fails at offset 8 (`E9` followed by a space); `except ...: continue` | file detected as cp1252; decodes exactly |
| CSV parsing | never reached | three fields |
| Validation | never reached | passes (accents were never rejected) |
| Transformation | never reached | surrounding whitespace stripped only |
| Persistence | no row, no log, no count | `José Núñez` stored |

**Root cause (stand-in):** the file encoding is not UTF-8, and the decode error handler drops
the line silently. Invalid rows elsewhere are logged and counted; this path did neither.

## Run it

    python -m unittest -v test_importer                          # expected: 4 pass
    IMPORTER=importer_before python -m unittest -v test_importer # expected: 3 fail, BOM test passes

The second command uses bash syntax.

## Limits

- Other single-byte encodings (Windows-1250, Mac Roman) would decode to wrong characters
  without an error. Confirm what the exporting system writes; if it is fixed, configure it
  instead of detecting it.
- A UTF-8 file without a BOM whose *only* non-ASCII lines are damaged looks like cp1252.
- Rows skipped by past nightly runs need re-importing from the source files. Check that
  replaying old files will not overwrite newer data.

## To confirm against your system

1. The importer's source (file reading through database write).
2. One affected input file, or the raw bytes of the header and one skipped line with personal
   data replaced but accented characters kept. Copying text from an editor loses the encoding.
3. The log for that run, if there is one.
