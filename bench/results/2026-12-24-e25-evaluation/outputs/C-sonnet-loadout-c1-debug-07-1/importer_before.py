"""Nightly customer CSV import (stand-in, BEFORE the fix). Kept for comparison."""
import csv
import logging
import sqlite3
import sys

log = logging.getLogger("nightly_import")


def decode_lines(path):
    with open(path, "rb") as f:
        for raw in f:
            try:
                yield raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                continue  # BUG: the row vanishes with no log and no count


def validate(row):
    """Return the reason a row is invalid, or None."""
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
    reader = csv.DictReader(decode_lines(path))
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
