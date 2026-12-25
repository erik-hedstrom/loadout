# Salesforce → billing delay: investigation report

## 0. Input status

No logs were attached to this request and the working folder was empty. I created `sample-logs/integration.log` as a **synthetic** sample with the fields this investigation needs. Every finding below is about that sample. It shows the analysis method and a plausible pattern; it is not evidence about your system. To get a real diagnosis, send the entries listed in section 6.

## 1. Timeline (converted to UTC)

Salesforce and the middleware log in UTC. Billing logs `effective` in `America/New_York`. In December that is EST, UTC-5.

| Event | Source line | UTC | Billing-local (EST) |
|---|---|---|---|
| SF change (e-7781, LastModifiedDate) | L3 | 14:02:11.000 | 09:02:11 |
| Middleware received | L4 | 14:02:14.902 | 09:02:14 |
| Enqueued (depth 412) | L5 | 14:02:14.915 | 09:02:14 |
| Batch run r-1190 starts | L12 | 18:00:01.207 | 13:00:01 |
| Dequeued, wait_ms=14267635 | L13 | 18:00:02.550 | 13:00:02 |
| POST to billing | L14 | 18:00:03.118 | 13:00:03 |
| Billing ACK, effective 13:00:03 EST | L15 | 18:00:03.642 | 13:00:03 |

Elapsed SF change → billing ACK for e-7781: **3 h 58 m 52.6 s** (14:02:11.000 → 18:00:03.642 UTC).
Middleware-internal time (received → dequeued): **3 h 57 m 47.6 s**. Processing after dequeue: about 1.1 s.

Timezone note: the billing `effective` value is local time with no offset. If someone reads `13:00:03` as UTC, they see a change "effective" at 13:00 when the SF edit was at 14:02, which looks like the update was processed before it happened. That is a presentation error, not the cause. Convert everything to UTC before comparing.

## 2. Observed facts (from the sample log only)

- F1. Each of the three events (e-7781, e-7790, e-7802) was enqueued at a different time (14:02, 14:41, 17:58 UTC) (L3–L11).
- F2. All three were dequeued between 18:00:02.550 and 18:00:02.704 UTC, in the same second as `BATCH job=billing-sync-4h run_id=r-1190 start` at 18:00:01.207 (L12–L13, L16, L19).
- F3. Waits were 14267635 ms, 10967480 ms, and 119985 ms. The shortest wait (e-7802, about 2 min) is the event enqueued closest to the batch start (L11).
- F4. Each billing POST returned `status=200` within about 0.5 s of dequeue (L14–L15, L17–L18, L20–L21).
- F5. The batch completed with `processed=489 failed=0 duration_s=8.2` (L22). Processing is fast once a batch starts.
- F6. The job name is `billing-sync-4h`, which indicates a 4-hour schedule.

## 3. Hypotheses (ranked)

**H1 (primary): The consumer is a 4-hour scheduled batch, not event-driven.** Events wait in `billing-sync` until the next scheduled run.
- Supports: F1, F2, F3, F6. Waits end at the batch tick, and the longest waits come from the earliest enqueues.
- Against: nothing in the sample contradicts it.
- **Confidence: high for this sample; moderate for your system until its config is checked.**

**H2: Queue backlog or throttling.** Depth was 412–489, so a slow consumer could hold events.
- Supports: depth grows (412 → 455 → 489).
- Against: F2 shows all waiting events leave in one batch tick, and F5 shows the batch clears 489 items in 8 s. Throughput is not the limit here.
- **Confidence: low.**

**H3: Timezone error inflates the apparent delay.** Mixing UTC and EST could make the gap look like about 9 h or about 4 h wrong.
- Against: the timestamps are internally consistent once converted (section 1). The gap is about 4 h in UTC and is not a timezone artifact.
- **Confidence: rules out as the cause of the real delay; it is a reporting hazard.**

**H4: Salesforce CDC or middleware ingest is late.** SF-to-RECV latency is about 3 s (L3 → L4) and RECV-to-ENQ is 13 ms (L4 → L5). Neither is a meaningful delay.
- **Confidence: low that ingest is the cause.**

## 4. Likely cause and confidence

The ~4 h delay is consistent with H1: the middleware enqueues events as they arrive and releases them only at the `billing-sync-4h` tick. Downstream billing calls are fast. **Confidence: high for the sample. For your system, this is a hypothesis until the schedule and consumer code are confirmed.**

## 5. Smallest checks to confirm H1

1. **Find the trigger.** Check the middleware scheduler or cron for `billing-sync-4h` and confirm it fires every 4 hours. Read the job definition, not just the name.
2. **Check whether delay clusters at ticks.** For a day of real logs, compute `DEQ_time − ENQ_time` for each event. If the values bunch just below multiples of 4 h, H1 holds. If they are spread out, look at H2.
3. **Confirm the consumer is not event-driven.** Search the code for the `billing-sync` queue consumer. If it reads only inside the batch job, H1 is confirmed.
4. Optional: check billing-side ACK timestamps against the middleware POST times to rule out billing-side queuing (F4 suggests this is fine).

Stop after checks 1–3. If they confirm the schedule, no further investigation of billing is needed.

## 6. Targeted fix

Move billing-sync from batch to event-driven consumption:
- Make the `billing-sync` consumer process each event as it arrives (or on a short poll, e.g. every 1–5 min).
- Keep the 4-hour job as a **retry/reconciliation sweep** for failed events only, not the main path.
- Make the billing POST idempotent (keyed on `event_id`) so retries and duplicate deliveries are safe.

Do not just shorten the interval to 5 min without checking load and billing API rate limits; a poll loop is still a delay floor.

## 7. Verification

- Before the change, record **SF `LastModifiedDate` (UTC) → billing ACK (UTC)** for every event over 7 days. Report p50, p95, and max.
- After the change, repeat over 7 days. Success target: p95 below the new poll interval plus processing time (for example, under 5 min if you poll every minute).
- Keep the same measurement method before and after. Use UTC throughout and store `effective` in UTC alongside the local value.
- Add an alert on `ENQ → DEQ` wait above a threshold so a regression shows up quickly.

## 8. Entries needed for a real diagnosis

Please send, for at least one full day with a known late update:
1. The Salesforce CDC/Platform Event record with `LastModifiedDate` and the event ID.
2. Middleware RECV, ENQ, DEQ, POST, and ACK lines for the same event ID, with timestamps and timezone.
3. Billing ACK including its effective timestamp and timezone (or confirm it is UTC).
4. The scheduler or job config for the `billing-sync` consumer (interval, cron expression, timezone).
5. Queue depth over time, if available.
6. Any retry or dead-letter log lines for that event.

With those, I can replace the sample numbers with real ones and say whether H1 holds.
