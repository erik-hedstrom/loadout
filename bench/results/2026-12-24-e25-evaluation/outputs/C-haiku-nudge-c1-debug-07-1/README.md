# Nightly CSV import: accented-name rows skipped

## Status

Not yet investigated against the real importer. The import code, a sample file,
and the import logs are not in this workspace:

- `work\nudge-0` was empty.
- `work\native` contains only `.claude\skills\*` definitions. A search for `csv`
  there (excluding `.claude`) returned nothing.
- Bash is disabled in this session, so no tests could be run here.

No fix or regression test has been written, because doing so without the
importer would mean inventing its behaviour.

## Contents

- `samples\nightly_import_sample.csv`: synthetic input with accented names
  (UTF-8, fictional people). Rows 1001-1006 and 1009 should import; row 1007
  (missing email) and row 1008 (bad date) are genuinely invalid and should keep
  the existing rejection behaviour.

## What is needed to reproduce

1. **Importer source**: the decode, parse, validate, transform, and persist code
   for the nightly job, or the repo path it lives in.
2. **One affected row as raw bytes**, with the name anonymised but its accented
   character kept, e.g. `xxd` or `certutil -encodehex` output of that line.
3. **How the file was exported**: "CSV UTF-8" or plain "CSV" from Excel on
   Windows (which is usually Windows-1252), and whether it has a BOM.
4. **Import log lines for that run**: the skip or reject message, or at least
   rows-read vs rows-persisted counts.
5. **Target column type and collation** for the name column, and the DB
   connection charset.

Once the importer code is available, the next steps are: trace the row through
each stage, confirm the first stage where the name is lost or the row is dropped,
write a regression test that fails on the current code, apply the fix, and run
the suite.
