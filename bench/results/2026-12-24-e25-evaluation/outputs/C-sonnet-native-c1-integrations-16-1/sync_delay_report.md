# Salesforce to billing delay: analysis

> **All inputs are invented sample data** (`sample_*` files). The findings show the method and one plausible failure. They say nothing yet about your system.

## Conclusion (for the sample)

Both updates reach billing about 8 hours late. The time is lost **before the worker picks the record up**. The poll's query window carries a `Z` (UTC) suffix but holds Pacific wall-clock time, so it trails real UTC by 8 hours.

## Timezones

- Salesforce and billing timestamps are UTC.
- Worker timestamps are `America/Los_Angeles` with no offset (`sample_integration.env:1,3`). In December that is PST, UTC−8.
- Cross-check: request `b-7f1` is 14:05:03 in the worker log (`sample_worker.log:9`) and 22:05:03Z in billing (`sample_billing.log:1`).

## Timeline (UTC)

| Stage | 001A | 001B | Source |
|---|---|---|---|
| Salesforce change | 22nd 14:02:11 | 22nd 17:41:37 | `sample_salesforce_changes.csv:2`, `:3` |
| First scheduled poll after the change | 22nd 14:05:00, returned 0 | 22nd 17:45:00, returned 0 | `sample_worker.log:1-2`, `:3-4` |
| Poll that returned the record | 22nd 22:05:00 | 23rd 01:45:00 | `sample_worker.log:5-6`, `:10-11` |
| Dequeued | 22nd 22:05:02 | 23rd 01:45:02 | `sample_worker.log:8`, `:13` |
| Billing committed | 22nd 22:05:03 | 23rd 01:45:33 | `sample_billing.log:2`, `:5` |
| **Total delay** | **8h 02m 52s** | **8h 03m 56s** | |
| Change to pickup | 8h 02m 49s | 8h 03m 23s | |
| Pickup to commit | 3s | 33s | |

## Observed facts

1. The run at 06:05:00 local (14:05:00Z) queried `(06:00:00Z, 06:05:00Z]` (`sample_worker.log:1`). The upper bound is 8 hours before the actual time of the run. The other logged polls show the same offset (`:3`, `:5`, `:10`).
2. Each record was returned by the run whose window contains its modification time (`:5-6`, `:10-11`).
3. Queue wait was about 1s (`:7-8`, `:12-13`).
4. 001B got one 429 from billing and succeeded 30s later (`:14-15`, `sample_billing.log:3-4`). This is a real but minor delay.

## Hypotheses and confidence

| Hypothesis | Assessment |
|---|---|
| The window is built from local time and labelled `Z` | **Leading cause.** High confidence that the window is offset and that this explains the pickup times. Medium confidence about where in the code it happens, since no source is available. |
| Queue backlog | Not supported for these two records (fact 3). |
| Slow or rate-limited billing API | Explains 30s for 001B, not 8 hours. |
| A deliberate or configured 8-hour lookback lag | Not ruled out. The sample config shows none, but it is not the full code or config. |

The logs are excerpts. They do not show what happened in the polls between those listed, or how other records behaved.

## Smallest checks to confirm

All three are read-only.

1. **Stored watermark:** compare it with the current UTC time. The hypothesis predicts it trails by about 8 hours, not by 5 minutes or less.
2. **Code:** find where the window's upper bound is created and formatted. Look for a local "now" (for example `datetime.now()`) formatted with a literal `Z`.
3. **One query:** for a freshly changed record, run the poll's SOQL with the worker's current window, then with a true UTC window. Only the second should return it.

If the watermark is current, the hypothesis is wrong. Stop and re-trace before changing anything.

## Targeted fix

Create the bound as timezone-aware UTC. Illustrative Python, since your language and code are unknown:

```python
from datetime import datetime, timezone

upper = datetime.now(timezone.utc)
upper_soql = upper.strftime("%Y-%m-%dT%H:%M:%SZ")
```

Before deploying:

- **Do not convert the stored watermark from Pacific to UTC.** Its digits are already being sent to Salesforce as UTC. Adding 8 hours would skip 8 hours of changes. Leave the value as it is, and make sure the new code reads it as UTC.
- **Expect one catch-up run** covering about 8 hours. Check that the query paginates, that the billing rate limit can absorb the burst (there is already one 429), and that replaying an update is harmless.
- Changing only the host `TZ` to UTC would also move the window, but it may shift other scheduled jobs and leaves the bug in the code.

## Verify the improvement

1. **Delay:** for each record, `billing commit time − SystemModstamp`, both in UTC. Record the median, 95th percentile and maximum for a few days before the fix and after it, leaving the catch-up run out of the "after" figures.
2. **Target:** with a 5-minute poll, normal delay should be under about 5 minutes plus processing and any retries.
3. **Window check:** alert if a poll's upper bound differs from the actual UTC run time by more than 1 minute (allow for any intentional lag).
4. **Completeness:** reconcile the IDs changed in Salesforce across the deployment period against billing commits. Faster delivery must not mean missed records. Compare field values too, because the same record may change more than once.

## What I need from your real system

- For 3–5 late records: record ID, Salesforce `SystemModstamp`, and the billing commit time.
- Worker logs from the change until the billing update, including **every poll's query window** and result, plus enqueue, dequeue, retries and errors.
- The timezone of each log source and of the worker host.
- How changes are detected (polling, Change Data Capture, Platform Events, outbound messages or middleware), the schedule, any queue, and the billing API's rate limits.
- The code or configuration that builds the query window and stores the watermark.
- Whether the delay changes by about an hour between summer and winter. A Pacific-time bug of this kind gives 7 hours in summer and 8 in winter.

Please remove tokens, email addresses and other customer data before sharing.
