"""Nightly CSV import of people records into SQLite."""
import csv
import io
import re
import sqlite3
import unicodedata
from dataclasses import dataclass

# Starts with a letter (any script); then letters, spaces, apostrophes, hyphens, periods.
# [^\W\d_] matches Unicode letters only (Python str patterns are Unicode-aware).
NAME_RE = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ '\-.])*$")


@dataclass(frozen=True)
class Person:
    external_id: str
    first_name: str
    last_name: str


def create_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        "CREATE TABLE IF NOT EXISTS people ("
        " external_id TEXT PRIMARY KEY,"
        " first_name TEXT NOT NULL,"
        " last_name TEXT NOT NULL)"
    )


def read_text(path: str) -> str:
    with open(path, "rb") as fh:
        raw = fh.read()
    # The upstream export is UTF-8 (a BOM is tolerated). Decode strictly so that
    # undecodable bytes fail loudly instead of being silently replaced or mangled.
    return raw.decode("utf-8-sig")


def parse_rows(text: str):
    return list(csv.DictReader(io.StringIO(text, newline="")))


def validate(row: dict):
    external_id = (row.get("external_id") or "").strip()
    # NFC: a name typed with a combining accent (e + U+0301) is the same name as
    # the precomposed form; normalising keeps it valid and stored consistently.
    first = unicodedata.normalize("NFC", (row.get("first_name") or "").strip())
    last = unicodedata.normalize("NFC", (row.get("last_name") or "").strip())
    if not external_id or not first or not last:
        return None
    if not NAME_RE.match(first) or not NAME_RE.match(last):
        return None
    return Person(external_id, first, last)


def import_file(path: str, conn: sqlite3.Connection):
    imported = skipped = 0
    for row in parse_rows(read_text(path)):
        person = validate(row)
        if person is None:
            skipped += 1  # existing behaviour: invalid rows are skipped
            continue
        conn.execute(
            "INSERT OR REPLACE INTO people (external_id, first_name, last_name)"
            " VALUES (?, ?, ?)",
            (person.external_id, person.first_name, person.last_name),
        )
        imported += 1
    conn.commit()
    return imported, skipped
