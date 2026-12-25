"""Nightly customer CSV import (stand-in)."""
import codecs
import csv
import io
import logging
import re
import sqlite3
import sys

log = logging.getLogger("nightly_import")

# errors="surrogateescape" turns each undecodable byte into one of these.
UNDECODABLE = re.compile(r"[\udc80-\udcff]")


def detect_encoding(data):
    """UTF-8 if there is a BOM or any valid non-ASCII UTF-8 line, else Windows-1252.

    One damaged line therefore cannot flip a UTF-8 file to Windows-1252
    and garble every other name in it.
    """
    if data.startswith(codecs.BOM_UTF8):
        return "utf-8-sig"
    for line in data.split(b"\n"):
        if not line.isascii():
            try:
                line.decode("utf-8")
                return "utf-8"
            except UnicodeDecodeError:
                pass
    return "cp1252"


def read_text(path):
    with open(path, "rb") as f:
        data = f.read()
    encoding = detect_encoding(data)
    log.info("decoding %s as %s", path, encoding)
    return data.decode(encoding, errors="surrogateescape")


def validate(row):
    """Return the reason a row is invalid, or None."""
    values = []
    for value in row.values():
        # DictReader collects surplus fields into a list.
        values.extend(value if isinstance(value, list) else [value])
    if any(UNDECODABLE.search(v) for v in values if v):
        return "undecodable bytes"
    if not (row.get("name") or "").strip():
        return "missing name"
    if "@" not in (row.get("email") or ""):
        return "invalid email"
    return None


def transform(row):
    return (row["customer_id"].strip(), row["name"].strip(), row["email"].strip().lower())


def import_file(path, conn):
    conn.execute(
        "CREATE TABLE IF NOT EXISTS customers "
        "(customer_id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL)"
    )
    imported = rejected = 0
    reader = csv.DictReader(io.StringIO(read_text(path), newline=""))
    with conn:
        for row in reader:
            reason = validate(row)
            if reason:
                log.warning("line %d rejected: %s", reader.line_num, reason)
                rejected += 1
                continue
            conn.execute("INSERT OR REPLACE INTO customers VALUES (?, ?, ?)", transform(row))
            imported += 1
    log.info("imported=%d rejected=%d", imported, rejected)
    return {"imported": imported, "rejected": rejected}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    import_file(sys.argv[1], sqlite3.connect(sys.argv[2]))
