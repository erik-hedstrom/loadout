# Salesforce to billing delay: analysis of SYNTHETIC sample logs

> No real logs were provided. All `sample_*.log` files were invented to demonstrate the method.
> Nothing below is a finding about your system.

## Short answer
In the sample, the traced update took **3 h 45 m 20 s**, of which **3 h 42 m 27 s was waiting in the queue**.
The likely reason for the backlog is that the poller re-reads about 6 hours of changes every 5 minutes.

## Timeline (Account 001SAMPLE00042)
All times are UTC on 2026-12-22. Line numbers include the header line.

| Stage | UTC | Time in stage | Evidence |
|---|---|---|---|
| Changed in Salesforce | 15:02:11 | | `sample_salesforce.log:2` |
| Enqueued (m-881204) | 15:05:03 | 2 m 52 s | `sample_poller.log:5` |
| Dequeued | 18:47:30 | **3 h 42 m 27 s** | `sample_worker.log:4` |
| Billing committed | 18:47:31 | 1 s | `sample_worker.log:6`, `sample_billing.log:2` |

**Timezone:** billing logs `12:47:31` in America/Chicago (`sample_billing.log:1-2`), which is 18:47:31 UTC.
Read as UTC, it would appear to happen 2 h 14 m 40 s *before* the Salesforce change.
Request ID `r-55310` links the worker and billing entries.

## Observed
1. Each poll filters from exactly 6 hours before the previous successful run (`sample_poller.log:2,4,7`).
2. Polls enqueue 609 to 615 messages each (`sample_poller.log:3,6,9`).
3. The same ID and modstamp was enqueued twice (`sample_poller.log:5,8`) and sent to billing twice (`sample_worker.log:5,9`). The second commit changed no fields (`sample_billing.log:3`).
4. Queue depth rose from 13,041 to 13,668 over two poll intervals (`sample_poller.log:3,9`).
5. The worker runs one at a time, capped at 1 request per second (`sample_worker.log:2`).

## Hypotheses
| Hypothesis | Assessment |
|---|---|
| **A. The 6 h window floods the queue with repeats** | Leading. Arrivals are about 2/s (about 612 per 300 s) against a cap of 1/s. |
| A1. The window comes from Chicago local time being written with a `Z` suffix | Plausible: 6 h equals the CST offset. It could also be a deliberate lookback setting. The logs do not show the code. |
| B. Real change volume exceeds worker capacity, repeats aside | Not ruled out. Only one repeated record is visible. |
| C. Billing API is slow | Unlikely for the traced request, which took about 1 s. |
| D. Salesforce or the poller picks changes up late | Unlikely for the traced record, which was enqueued within 3 minutes. |

## Confidence
- **Queue wait is where the delay is:** high for the traced record. It is one record, so it does not establish the typical delay.
- **Repeats cause the backlog:** moderate. The mechanism fits, but the share of the 612 messages that are repeats is not logged.
- **A1, the timezone bug:** low to moderate until the code or configuration is read.

The logs do not show when the backlog began or whether any change has been lost.

## Smallest checks, in order
1. **Count repeats.** For one hour of enqueue lines, compare the total with the number of distinct `(id, modstamp)` pairs. If most are repeats, A is confirmed. If most are distinct, B is the problem and the fix below will not be enough.
2. **Read the code that builds `soql_filter`.** Look for local time formatted with a literal `Z`, or a lookback setting of 6 hours.
3. **Trace two or three more delayed records** from other times of day, to confirm the delay is in the same stage.

## Targeted fix (if checks 1 and 2 confirm)
**1. Build the watermark in UTC, with a short deliberate overlap.** This is illustrative Python, not run, because I have no source code:

```python
from datetime import timedelta, timezone

def soql_since(last_success, overlap=timedelta(minutes=5)):
    if last_success.tzinfo is None:
        raise ValueError("last_success must be timezone-aware")
    since = last_success.astimezone(timezone.utc) - overlap
    return since.strftime("%Y-%m-%dT%H:%M:%SZ")
```

If the stored value is naive local time, attach its real zone where it is read. Test one winter and one summer date, since Chicago's offset changes with daylight saving.

**2. Skip versions already applied.** Before calling billing, the worker checks whether this `(id, modstamp)` has already succeeded. Record it only after a successful response, so failures still retry.

Step 2 also matters for the existing backlog. At 1/s, 13,668 messages take about 3 h 48 m to drain even if nothing new arrives. Skipping repeats without using the rate limit shortens that. It only helps for versions recorded as applied, so seed the record from past successful responses if possible. Do not purge the queue unless you can rebuild it, as it may hold changes not yet applied.

Leave the 1/s cap alone until you know the billing system's limit.

## Verifying the improvement
Record these for a comparable business day before and after:

| Measure | Target (proposed; adjust to your needs) |
|---|---|
| Billing commit time minus `SystemModstamp`, in UTC, first successful apply only: p50, p95, max | p95 under 10 minutes once the backlog has drained |
| Age of the oldest queued message | Falls, then stays under 5 minutes |
| `fetched` per poll | Close to the number of records changed in about 10 minutes |
| Repeat billing calls per `(id, modstamp)` | Near zero |
| Changed Salesforce records with no matching billing apply | Zero |

For the last measure, list the changes for a fixed window and match them against successful applies:

```sql
SELECT Id, SystemModstamp FROM Account
WHERE SystemModstamp >= 2026-12-22T15:00:00Z AND SystemModstamp < 2026-12-22T16:00:00Z
```

This returns only each record's latest modstamp, so a later change counts as covering an earlier one. It also omits deleted records.

## What I need for your real case
- Two or three delayed records: ID, object, and roughly when each was changed and appeared in billing.
- Salesforce history for those records, plus poller or event-subscriber, queue, worker and billing log lines covering the whole period.
- The timezone of every log source and host.
- How changes are detected (polling, Change Data Capture, Platform Events, outbound messages or a middleware product), and the schedule.
- The watermark code or configuration, queue type, worker count, retry policy and billing rate limits.

Please remove tokens, emails and other customer data before pasting.
