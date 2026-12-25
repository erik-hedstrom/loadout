#!/usr/bin/env python3
"""Join Salesforce changes, middleware log and billing log by event_id and
report lag per hop. Every timestamp is normalised to UTC.

Timezone assumptions (confirm against the real systems):
  - Salesforce CSV values end in 'Z' (UTC).
  - Middleware log lines carry an explicit offset (-05:00 = US Eastern, December).
  - Billing log has NO offset; it is read with --billing-offset (default -06:00 = US Central, December).

Run with:  python -I lag_report.py
"""
import argparse
import csv
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
MW_RE = re.compile(r"^(?P<ts>\S+)\s+\w+\s+(?P<comp>\S+)\s+(?P<rest>.*)$")
BILL_RE = re.compile(
    r"^(?P<ts>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d+)\s+\w+\s+(?P<comp>\S+)\s+(?P<rest>.*)$"
)
KV_RE = re.compile(r"(\w+)=(\S+)")


def parse_offset(text):
    sign = -1 if text.startswith("-") else 1
    hh, mm = text.lstrip("+-").split(":")
    return timezone(sign * timedelta(hours=int(hh), minutes=int(mm)))


def parse_iso_utc(text):
    """ISO-8601 with 'Z' or explicit offset -> aware UTC datetime."""
    text = text.strip()
    if text.endswith("Z"):
        return datetime.fromisoformat(text[:-1]).replace(tzinfo=timezone.utc)
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        raise ValueError(f"no offset on timestamp: {text}")
    return dt.astimezone(timezone.utc)


def fmt(delta):
    if delta is None:
        return "n/a"
    total = int(delta.total_seconds())
    sign = "-" if total < 0 else ""
    total = abs(total)
    return f"{sign}{total // 3600:02d}:{(total % 3600) // 60:02d}:{total % 60:02d}"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sf", default=HERE / "salesforce_changes.csv")
    ap.add_argument("--mw", default=HERE / "middleware.log")
    ap.add_argument("--bill", default=HERE / "billing_apply.log")
    ap.add_argument("--billing-offset", default="-06:00")
    ap.add_argument("--out", default=HERE / "lag_report.csv")
    args = ap.parse_args()

    bill_tz = parse_offset(args.billing_offset)
    events = {}
    batch_sent = {}      # batch_id -> UTC time middleware sent it
    batch_ingest = {}    # batch_id -> UTC time billing ingested it

    with open(args.sf, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            events[row["event_id"]] = {"sf_change": parse_iso_utc(row["sf_systemmodstamp_utc"])}

    with open(args.mw, encoding="utf-8") as f:
        for line in f:
            m = MW_RE.match(line.rstrip("\n"))
            if not m:
                continue
            ts = parse_iso_utc(m["ts"])
            kv = dict(KV_RE.findall(m["rest"]))
            if kv.get("action") == "RECEIVED" and "event_id" in kv:
                events[kv["event_id"]]["mw_received"] = ts
            elif kv.get("action") == "SENT" and "batch_id" in kv:
                batch_sent[kv["batch_id"]] = ts
                for ev in kv.get("event_ids", "").split(","):
                    if ev in events:
                        events[ev]["mw_sent"] = ts
                        events[ev]["batch"] = kv["batch_id"]

    with open(args.bill, encoding="utf-8") as f:
        for line in f:
            m = BILL_RE.match(line.rstrip("\n"))
            if not m:
                continue
            ts = datetime.strptime(m["ts"], "%Y-%m-%d %H:%M:%S.%f").replace(tzinfo=bill_tz).astimezone(timezone.utc)
            kv = dict(KV_RE.findall(m["rest"]))
            if m["comp"] == "ingest" and "batch_id" in kv:
                batch_ingest[kv["batch_id"]] = ts
            elif m["comp"] == "apply" and "event_id" in kv and kv["event_id"] in events:
                ev = events[kv["event_id"]]
                if kv.get("result") == "APPLIED":
                    ev["applied"] = ts
                    ev["attempts"] = int(kv.get("attempt", 1))
                elif kv.get("result") == "ERROR":
                    ev["errors"] = ev.get("errors", 0) + 1

    header = ["event_id", "batch", "sf_to_mw_received", "mw_batch_wait", "mw_to_billing_ingest",
              "billing_ingest_to_applied", "billing_errors", "total_sf_to_applied"]
    rows = []
    warnings = []
    for ev_id in sorted(events):
        e = events[ev_id]
        ingest = batch_ingest.get(e.get("batch"))
        def diff(a, b):
            return e[a] - e[b] if a in e and b in e else None
        row = {
            "event_id": ev_id,
            "batch": e.get("batch", "n/a"),
            "sf_to_mw_received": diff("mw_received", "sf_change"),
            "mw_batch_wait": diff("mw_sent", "mw_received"),
            "mw_to_billing_ingest": (ingest - e["mw_sent"]) if ingest and "mw_sent" in e else None,
            "billing_ingest_to_applied": (e["applied"] - ingest) if ingest and "applied" in e else None,
            "billing_errors": e.get("errors", 0),
            "total_sf_to_applied": diff("applied", "sf_change"),
        }
        for k in ("sf_to_mw_received", "mw_batch_wait", "mw_to_billing_ingest", "billing_ingest_to_applied"):
            if row[k] is not None and row[k].total_seconds() < 0:
                warnings.append(f"{ev_id}: negative {k} -> check timezone assumptions")
        rows.append(row)

    print("\t".join(header))
    for r in rows:
        print("\t".join([r["event_id"], r["batch"]] + [fmt(r[k]) for k in header[2:7]] + [fmt(r["total_sf_to_applied"])]))
    if warnings:
        print("\nWARNINGS:")
        print("\n".join(warnings))
    else:
        print("\nNo negative hop times (timezone assumptions are internally consistent).")

    with open(args.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        for r in rows:
            w.writerow([r["event_id"], r["batch"]] + [fmt(r[k]) for k in header[2:7]] + [fmt(r["total_sf_to_applied"])])
    print(f"\nWrote {args.out}")


if __name__ == "__main__":
    main()
