#!/usr/bin/env python3
"""Per-record latency trace: Salesforce change -> middleware queue -> billing apply.

Usage:
    python latency_trace.py salesforce_cdc.log middleware.log billing.log [--billing-tz America/New_York]

Assumptions to check against your real logs:
  * Salesforce and middleware lines start with an ISO-8601 UTC timestamp ending in 'Z'.
  * Billing lines start with 'YYYY-MM-DD HH:MM:SS.fff' in --billing-tz (no offset written).
  * Records are linked by recordId; billing lines carry the id as 'id='.

Written without being executed (no shell was available in the session that produced it).
On Windows, zoneinfo needs the tzdata package:  pip install tzdata
"""
import argparse
import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

KV = re.compile(r"(\w+)=(\S+)")


def kv(line):
    return dict(KV.findall(line))


def parse_utc(token):
    return datetime.fromisoformat(token.replace("Z", "+00:00"))


def parse_billing(date_tok, time_tok, tz):
    naive = datetime.strptime(f"{date_tok} {time_tok}", "%Y-%m-%d %H:%M:%S.%f")
    return naive.replace(tzinfo=ZoneInfo(tz)).astimezone(timezone.utc)


def secs(value):
    if value is None:
        return "n/a"
    sign = "-" if value < 0 else ""
    value = abs(value)
    h, rem = divmod(value, 3600)
    m, s = divmod(rem, 60)
    return f"{sign}{int(h)}h{int(m):02d}m{s:06.3f}s"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sf_log")
    ap.add_argument("mw_log")
    ap.add_argument("billing_log")
    ap.add_argument("--billing-tz", default="America/New_York")
    args = ap.parse_args()

    system_modstamp = {}  # recordId -> Salesforce change time (UTC)
    received = {}         # recordId -> middleware receive time (UTC)
    dequeues = {}         # recordId -> [dequeue times (UTC)]
    applied = {}          # recordId -> earliest billing apply time (UTC)

    with open(args.sf_log, encoding="utf-8") as f:
        for line in f:
            if " cdc.publish " in line:
                d = kv(line)
                system_modstamp[d["recordId"]] = parse_utc(d["SystemModstamp"])

    with open(args.mw_log, encoding="utf-8") as f:
        for line in f:
            if " receiver.received " in line:
                received[kv(line)["recordId"]] = parse_utc(line.split()[0])
            elif " worker.dequeued " in line:
                rid = kv(line)["recordId"]
                dequeues.setdefault(rid, []).append(parse_utc(line.split()[0]))

    with open(args.billing_log, encoding="utf-8") as f:
        for line in f:
            parts = line.split()
            if len(parts) > 3 and " subscription.updated " in line:
                t = parse_billing(parts[0], parts[1], args.billing_tz)
                rid = kv(line)["id"]
                if rid not in applied or t < applied[rid]:
                    applied[rid] = t

    header = (f"{'recordId':<20}{'change (UTC)':<33}{'total':>18}"
              f"{'queue wait':>18}{'dequeues':>10}  billing applied (UTC)")
    print(header)
    print("-" * len(header))
    for rid, t0 in sorted(system_modstamp.items(), key=lambda kvp: kvp[1]):
        done = applied.get(rid)
        total = (done - t0).total_seconds() if done else None
        deq = dequeues.get(rid, [])
        wait = (deq[0] - received[rid]).total_seconds() if deq and rid in received else None
        flag = "  <-- negative: check billing timezone" if total is not None and total < 0 else ""
        print(f"{rid:<20}{t0.isoformat():<33}{secs(total):>18}{secs(wait):>18}{len(deq):>10}  "
              f"{done.isoformat() if done else 'NOT APPLIED'}{flag}")


if __name__ == "__main__":
    main()
