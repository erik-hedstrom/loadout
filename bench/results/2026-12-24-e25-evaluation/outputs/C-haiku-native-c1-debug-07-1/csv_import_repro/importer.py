"""Reference reconstruction of the nightly import, AFTER the fix.

Behaviour for genuinely invalid rows is unchanged: they are skipped.
The only difference is that each skipped row is now logged at WARNING.
"""
import csv
import io
import logging
import unicodedata
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger(__name__)

# Punctuation allowed inside a name in addition to Unicode letters.
ALLOWED_NAME_PUNCT = " '-."


@dataclass(frozen=True)
class Customer:
    name: str
    email: str
    city: str


def decode_csv_bytes(raw):
    """Decode the file without silently replacing bytes.

    UTF-8 (BOM tolerated) first. Spreadsheet exports saved as Windows-1252 fall
    back to cp1252. Undecodable bytes raise instead of being replaced.
    The result is NFC-normalised so that 'e' + U+0301 compares equal to 'é'.
    """
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        log.warning("CSV is not valid UTF-8; decoding as cp1252")
        text = raw.decode("cp1252")
    return unicodedata.normalize("NFC", text)


def is_valid_name(name):
    name = name.strip()
    if not any(ch.isalpha() for ch in name):
        return False
    return all(ch.isalpha() or ch in ALLOWED_NAME_PUNCT for ch in name)


def is_valid_row(row):
    return is_valid_name(row.get("name") or "") and "@" in (row.get("email") or "")


def import_file(path):
    text = decode_csv_bytes(Path(path).read_bytes())
    customers = []
    for line_no, row in enumerate(csv.DictReader(io.StringIO(text, newline="")), start=2):
        if not is_valid_row(row):
            log.warning("skipping invalid row %d: %r", line_no, row)
            continue
        customers.append(
            Customer(
                name=row["name"].strip(),
                email=row["email"].strip(),
                city=(row.get("city") or "").strip(),
            )
        )
    return customers
