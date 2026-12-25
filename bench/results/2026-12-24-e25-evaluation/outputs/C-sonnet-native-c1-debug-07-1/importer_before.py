"""Stand-in nightly customer import, WITH the bug. Kept so the tests can be run against it."""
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


def run_import(path, conn):
    conn.execute("CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT, email TEXT)")
    stats = {"imported": 0, "rejected": 0}
    with open(path, "rb") as f:
        lines = f.read().splitlines()
    header = next(csv.reader([lines[0].decode("utf-8-sig")]))

    for number, raw in enumerate(lines[1:], start=2):
        try:
            line = raw.decode("utf-8")
        except UnicodeDecodeError:
            continue  # BUG: the row vanishes with no log and no count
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
