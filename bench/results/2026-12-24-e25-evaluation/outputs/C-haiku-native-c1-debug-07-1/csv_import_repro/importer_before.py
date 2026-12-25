"""Reference reconstruction of the nightly import, BEFORE the fix.

This is a model of the failure path, not the production code (none was provided).
"""
import csv
import io
import logging
import re
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger(__name__)

# Stage 2 (validation): ASCII-only name pattern rejects accented letters.
NAME_RE = re.compile(r"^[A-Za-z][A-Za-z '\-]*$")


@dataclass(frozen=True)
class Customer:
    name: str
    email: str
    city: str


def read_text(path):
    # Stage 1 (decoding): ASCII with errors="replace" turns every UTF-8 byte
    # of "é" (0xC3 0xA9) into U+FFFD, so the name is corrupted before parsing.
    return Path(path).read_bytes().decode("ascii", errors="replace")


def is_valid_row(row):
    name = row.get("name") or ""
    email = row.get("email") or ""
    return bool(NAME_RE.match(name)) and "@" in email


def import_file(path):
    text = read_text(path)
    customers = []
    for row in csv.DictReader(io.StringIO(text, newline="")):
        if not is_valid_row(row):
            continue  # Stage 2 drop: no log line, so the row vanishes silently.
        customers.append(
            Customer(
                name=row["name"].strip(),
                email=row["email"].strip(),
                city=(row.get("city") or "").strip(),
            )
        )
    return customers
