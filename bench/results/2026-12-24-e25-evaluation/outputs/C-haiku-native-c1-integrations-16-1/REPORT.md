# Salesforce → billing update delay: analysis

> **Data caveat:** No logs were attached, so the files in `sample_logs/` are synthetic samples I wrote to stand in for your logs. The IDs, times, and batch names are invented. Every finding below applies to these samples only. Re-run the analysis on your real logs before acting on it.

## 1. Files

| File | Source | Timestamp format |
|---|---|---|
| `sample_logs/salesforce_cdc.log` | Salesforce change event publish (CDC-style) | ISO-8601 UTC, `Z` |
| `sample_logs/middleware.log` | Receiver, batch worker, billing calls | ISO-8601 UTC, `Z` |
| `sample_logs/billing.log` | Billing system | `YYYY-MM-DD HH:MM:SS.fff`, **local time (America/New_York assumed), no offset** |
| `latency_trace.py` | Joins the three logs per record and computes latency | Not executed (no shell in this session) |

## 2. Timezone handling

- Salesforce `SystemModstamp` is UTC. It is the change time used as the start of the clock.
- Middleware logs are UTC.
- Billing logs carry no zone marker. The sample assumes `America/New_York`, which is EST (UTC−5) on 2026-12-22 because there is no DST in December.
- **Check the assumption from the data.** Billing line `12:00:11.402` should match the middleware PATCH response at `17:00:11.950Z` (`middleware.log:12`). A −5h offset gives `17:00:11.402Z`, which is 0.55 s before the response. That agreement supports −5h. A wrong offset would produce a large mismatch.
- **Trap:** reading billing timestamps as UTC gives `12:00:11Z` for `AAA01`, which is 2h before the Salesforce change at `14:00:02.874Z` (`salesforce_cdc.log:1`). That makes the apparent latency **−1h59m51s**. A negative value means the timezone is wrong, not that billing ran early.

## 3. Trace per record (UTC)

Computed by hand from the sample logs. These should match `latency_trace.py` output when run on the same files.

| recordId | Salesforce change (`SystemModstamp`) | Received by middleware | First dequeue | Billing applied | Total latency | Queue wait (receive → first dequeue) | Dequeue → apply |
|---|---|---|---|---|---|---|---|
| AAA01 | 14:00:02.874 | 14:00:03.301 | 17:00:00.250 | 17:00:11.402 | **3h00m08.528s** | 2h59m56.949s | 11.152s |
| AAB02 | 14:00:05.201 | 14:00:05.640 | 17:00:00.262 | 17:00:22.770 | **3h00m17.569s** | 2h59m54.622s | 22.508s |
| AAC03 | 14:00:08.950 | 14:00:09.402 | 17:00:00.275 (429, requeued) → 20:00:00.031 | 20:00:10.588 | **6h00m01.638s** | 2h59m50.873s | 10.557s (retry) |
| AAD04 | 14:41:10.000 | 14:41:10.640 | 17:00:00.290 | 17:00:44.390 | **2h19m34.390s** | 2h18m49.650s | 44.100s |

Batch starts (UTC): `14:00:00.004` (B-1046, queueDepth 0), `17:00:00.012` (B-1047, queueDepth 4), `20:00:00.011` (B-1048, queueDepth 1). See `middleware.log:1`, `:7`, `:17`.

## 4. Observed facts (directly in the logs)

1. **Intake is fast.** Publish-to-receive is 0.23–0.44 s for the four records (`middleware.log:3–6` against `salesforce_cdc.log:1–4`). Salesforce publish lag from `SystemModstamp` is 0.14–0.21 s.
2. **Records sit in the queue until the next batch.** All four were received between 14:00 and 14:41 and were first dequeued at 17:00:00 (`middleware.log:8–11`). The queue wait is 2h18m–2h59m, and it makes up more than 99% of the total latency for AAA01 and AAB02.
3. **Batches start at 14:00, 17:00 and 20:00 UTC** (`middleware.log:1`, `:7`, `:17`). The excerpt has no batch starts between them, so the 3-hour spacing is seen only in this excerpt.
4. **Billing returned 429 for AAC03** (`middleware.log:14`, `billing.log:3`). The response said `retryAfterSec=30`, but the middleware requeued the record with `action=requeue nextBatch=B-1048`. The retry ran at 20:00, 3 hours later (`middleware.log:18`).
5. **Each billing call takes about 10–11 s from the previous response** (`middleware.log:12–15`: gaps of 11.36 s, 11.21 s and 10.41 s). Batch B-1047 took 45.0 s for 4 items (`:7` to `:16`). The logs show nothing between dequeue and the billing call.
6. **Billing applied each update at the time the middleware response implies**, within about 0.5 s (`billing.log:1` vs `middleware.log:12`, and so on).

## 5. Hypotheses (ranked)

| # | Hypothesis | Confidence | Basis / what is not shown |
|---|---|---|---|
| H1 | **Batch cadence drives most of the delay.** The worker runs on a 3-hour schedule, so each record waits for the next batch start. | **High** that the delay is queue wait, not processing (observed in facts 2 and 3). **Medium** that the schedule is the cause. | Queue waits of 2h18m–2h59m match "time until next 14/17/20 UTC start", but the scheduler config is not in the logs. |
| H2 | **429 requeue adds a whole batch interval.** The middleware ignores `retryAfterSec` and waits for the next batch, which doubles latency for throttled records. | **High** that it happened (fact 4). **Unknown** how often it happens in production. | Only one 429 in the sample. The frequency needs a count over days. |
| H3 | **Serial billing calls at about 10 s each make batch duration scale with batch size.** At 500 items this could mean roughly 90 minutes per batch. | **Low–medium.** The per-call time is observed (fact 5) but its cause is not. | Four items is too small to extrapolate. The ~10 s could be middleware enrichment, a callout, or billing-side latency. The logs show no cause. |
| H4 | **Salesforce or intake is not the cause.** | **High for these samples.** | Facts 1 and 2 show intake and publish are under 1 s. |
| H5 | **Timezone mismatch inflates or distorts apparent latency** if billing timestamps are read as UTC. | **High that the risk is real.** It does not add delay. | Fact in section 2: naive reading gives negative latency. |

## 6. Smallest checks that would confirm or reject H1–H3

1. **Confirm the billing timezone.** For five billing entries, match each to its middleware `billing.request` response. The offset that keeps them within about 1 s is the billing zone. The sample already passes this check at −5h.
2. **Get the schedule.** Pull the scheduler config for the billing-sync worker: cron expression and its timezone. If it is `0 */3 * * *` evaluated in local time, it will run at different UTC hours than expected. H1 is confirmed if the config produces the 14/17/20 UTC starts.
3. **Measure queue wait over 24 hours.** Run `latency_trace.py` on a full day of logs. If queue wait (receive → first dequeue) is about half the interval on average and close to the full interval at worst, H1 holds. If queue wait is small but total latency is still large, H1 is wrong and the delay is after dequeue (H3).
4. **Count 429s and requeues.** `grep` for `status=429` and `action=requeue` over 7 days. If they are rare, H2 is a minor contributor. If they are common, it is a main one.
5. **Time the pre-call window.** Add one log line with the timestamp just before the billing HTTP call. Compare it to dequeue time. This splits H3 into "middleware work" and "billing response time".

## 7. Targeted fix

Ordered by expected impact:

1. **Stop waiting for the batch (addresses H1).** Process records as they arrive, or shorten the schedule to every 5 minutes as an interim step. The cadence is one configuration value, so this is the smallest change with the largest effect.
2. **Honour `retryAfterSec` in-process (addresses H2).** On 429, wait the advertised delay and retry the same item up to N times. Requeue to the next batch only after retries are exhausted.
3. **Make billing calls concurrent with a limit (addresses H3, after check 5).** Run 3–5 calls in parallel, bounded so the billing rate limit is respected. Do this only after check 5 shows the pre-call window is the cause.
4. **Log latency where it is measured.** Write `sfSystemModstamp`, `appliedAtUtc` and `latencyMs` into the billing-update log line in UTC with `Z`. Then the timezone problem cannot recur.
5. **Confirm billing PATCH is idempotent before any retry change.** Faster processing and retries can send the same update twice. Duplicate-safe updates are a precondition for fixes 1–2.

## 8. Verification that delays improve

- **Baseline:** compute latency (`appliedAtUtc − SystemModstamp`) per record for the 7 days before the change, reporting p50, p95 and max per day.
- **After:** the same metrics for 48 hours after the change. Compare with the baseline.
- **Expected:** with a 5-minute cadence, queue wait should be under about 5 minutes, so total latency should fall to a few minutes plus processing. If p95 does not fall close to that, H1 is wrong.
- **Other checks:** the count of `status=429 ... action=requeue` should drop, and the number of negative latencies should be 0.
- **Duplicates:** count billing updates per `recordId` per change. It should not rise after the change.
- Re-run `latency_trace.py` on the post-change logs, looking for `negative` flags and for `dequeues` values above 1.

## 9. Information needed to finish this analysis

1. **Real log excerpts** for at least one affected record, covering the full 24 hours, from all three sources. Include every batch start and end line.
2. **Scheduler configuration** for the billing-sync worker: cron expression, timezone, and whether it is a job, a container or a queue consumer.
3. **Salesforce integration type**: CDC, Platform Event, Outbound Message, or Flow/Apex callout. Also the subscription or replay mechanism.
4. **Billing system log timezone** and whether it ever writes an offset.
5. **Billing API rate-limit policy**, so the 429 frequency can be judged.
6. **The code path** between dequeue and the billing call, to explain the ~10 s per item (H3).
7. **Which timestamp "late" refers to**: `SystemModstamp`, `LastModifiedDate`, the publish time, or a user-visible edit time. In the Salesforce API these are UTC. In the UI and reports they show in the user's locale.
8. **Whether billing PATCH is idempotent.**
