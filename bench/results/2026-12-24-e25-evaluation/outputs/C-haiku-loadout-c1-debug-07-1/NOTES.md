# Nightly import drops accented names: investigation notes

## Status
- No real importer, input file, or import logs were available (the work folder was empty and
  the parent folders were not readable). This is a **reconstruction** built from the symptom:
  a UTF-8 upstream file, a CSV parser, a name validator, and SQLite persistence.
- Tests were **not executed**: the session had no shell. The before/after behaviour was
  verified by reading the code. Run `python -m unittest discover -s tests -v` to confirm.

## Trace (reconstructed pipeline)
1. **Decode**: upstream bytes are UTF-8. The original code decoded with `cp1252`. That never
   fails on these bytes, so `é` (C3 A9) became `Ã©`, and names were silently mangled.
2. **Parse**: `csv.DictReader` on the decoded text is fine once the text is correct.
3. **Validate**: the original `^[A-Za-z]...` regex rejects `Ã`, so every accented row returned
   `None` and was counted as skipped. Real invalid rows were skipped the same way.
4. **Transform**: none beyond strip. Names were not normalised.
5. **Persist**: `INSERT OR REPLACE` with the name as-is. Not the cause.

## Root cause
Wrong decode (cp1252 instead of UTF-8) combined with an ASCII-only name validator. The validator
then rejected the mojibake, so rows were skipped with no log line.

## Fix (nightly_import/importer.py)
- Decode as `utf-8-sig`: correct encoding, BOM tolerated, strict so bad bytes fail loudly.
- Validator uses Unicode letters `[^\W\d_]`, so accented and non-Latin letters pass.
- NFC normalisation of names, so decomposed input (e + combining accent) is accepted.
- Genuinely invalid rows (digits, missing name) are still skipped and counted, as before.

## Open questions (to confirm against the real system)
- Which encoding does the upstream actually write? Check the first non-ASCII bytes of one
  affected row (e.g. `xxd` on the file). If it is cp1252 or latin-1, the fix must switch decoding
  per source, not to UTF-8.
- Does the real validator use an ASCII regex the way the reconstruction does?
- Strict decoding will fail the whole nightly job on a single bad byte. Confirm that is wanted
  versus per-row handling.
- Skipped rows are counted but not logged. Adding a warning per skipped row is a behaviour
  change, so it was left out; recommend it as a follow-up.
