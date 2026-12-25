"""Stand-in nightly customer import, fixed."""
import codecs
import csv
import logging

log = logging.getLogger("nightly_import")


def validate(row):
    if not (row.get("id") or "").isdigit():
        return "id must be numeric"
    if not (row.get("name") or "").strip():
        return "name is required"
    if "@" not in (row.get("email") or ""):
        return "invalid email"
    return None


def _is_utf8(raw):
    try:
        raw.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def detect_encoding(lines):
    """Pick ONE encoding for the file: UTF-8, or Windows-1252 (Excel's "CSV" on Western locales).

    A BOM, or any non-ASCII line that is valid UTF-8, means UTF-8. A damaged line in such a
    file is then rejected instead of being reinterpreted as Windows-1252 and garbled.
    """
    if lines and lines[0].startswith(codecs.BOM_UTF8):
        return "utf-8"
    non_ascii = [line for line in lines if not line.isascii()]
    if non_ascii and not any(_is_utf8(line) for line in non_ascii):
        return "cp1252"
    return "utf-8"


def run_import(path, conn):
    conn.execute("CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT, email TEXT)")
    stats = {"imported": 0, "rejected": 0}
    with open(path, "rb") as f:
        lines = f.read().splitlines()
    encoding = detect_encoding(lines)
    log.info("decoding %s as %s", path, encoding)
    header_encoding = "utf-8-sig" if encoding == "utf-8" else encoding
    header = next(csv.reader([lines[0].decode(header_encoding)]))

    for number, raw in enumerate(lines[1:], start=2):
        try:
            line = raw.decode(encoding)
        except UnicodeDecodeError as exc:
            log.warning("line %d rejected: not valid %s (byte offset %d)", number, encoding, exc.start)
            stats["rejected"] += 1
            continue
        if not line.strip():
            continue
        row = dict(zip(header, next(csv.reader([line]))))
        error = validate(row)
        if error:
            log.warning("line %d rejected: %s", number, error)
            stats["rejected"] += 1
            continue
        conn.execute(
            "INSERT OR REPLACE INTO customers (id, name, email) VALUES (?, ?, ?)",
            (int(row["id"]), row["name"].strip(), row["email"].strip()),
        )
        stats["imported"] += 1
    conn.commit()
    return stats
