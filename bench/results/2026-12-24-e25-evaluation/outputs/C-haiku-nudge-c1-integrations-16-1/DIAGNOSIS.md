# Salesforce → Billing update delay: diagnosis

**Status of inputs:** The folder was empty, so the three log files in this folder are **synthetic samples** I wrote to match the described setup. Every "observed" fact below is observed *in those samples*. Once you paste your real logs, the same method applies, but the numbers and conclusions must be re-checked against them.

Files:
- `salesforce_changes.csv` – 5 Salesforce changes (UTC)
- `middleware.log` – 14 lines, US Eastern offset (-05:00)
- `billing_apply.log` – 12 lines, **no offset** (billing local time, assumed US Central -06:00)
- `lag_report.py` – joins the three by `event_id`, normalises to UTC, prints per-hop lag. **Not executed** (Bash is disabled in this session); the table below was computed by hand from the same timestamps. Run `python -I lag_report.py` to confirm.

---

## 1. Timezone normalisation

| Source | Written as | Offset used | Evidence for the offset |
|---|---|---|---|
| Salesforce `SystemModstamp` | `2026-12-22T13:58:04Z` | UTC (explicit `Z`) | Explicit |
| Middleware | `2026-12-22T08:58:06.112-05:00` | -05:00 (explicit) | Explicit |
| Billing | `2026-12-22 11:00:03.219` | **-06:00 assumed** | See causality check below |

**Causality check (observed, not assumed):** middleware sent batch B-1200 at `12:00:02.361-05:00` = `17:00:02.361Z` (`middleware.log:8`). Billing logged ingest of B-1200 at `11:00:03.219` (`billing_apply.log:1`). That can only be after the send if billing's offset is **-06:00 or further west**. So:
- If billing logged UTC, ingest would be `11:00:03Z`, *before* the send → impossible. Ruled out.
- If billing logged US Eastern (-05:00), ingest would be `16:00:03Z`, *before* the send → impossible. Ruled out.
- -06:00 gives a 1.9 s send→ingest gap (plausible HTTP transit). -07:00 would give a ~1 h gap, which is less plausible.

**Still open:** -06:00 vs -07:00 is not fully pinned by the logs. Confirm with billing's server timezone setting. This changes billing-side hop numbers by one hour but does **not** change where the bulk of the delay sits (see §3).

---

## 2. Timeline (all UTC)

| Event | SF change | Received by MW | Batch sent by MW | Billing ingest | Applied in billing | Total SF→applied |
|---|---|---|---|---|---|---|
| E001 | 13:58:04 | 13:58:06 | 17:00:02 (B-1200) | 17:00:03 | 17:15:01 | **3h17m57s** |
| E002 | 14:21:09 | 14:21:11 | 17:00:02 (B-1200) | 17:00:03 | 17:15:01 | **2h53m52s** |
| E003 | 16:40:30 | 16:40:32 | 17:00:02 (B-1200) | 17:00:03 | 17:15:01 | **0h34m31s** |
| E004 | 18:05:12 | 18:05:13 | 21:00:02 (B-1600) | 21:00:03 | 21:15:01 | **3h09m49s** |
| E005 | 18:30:00 | 18:30:02 | 21:00:02 (B-1600) | 21:00:03 | 21:50:03 (4th attempt, 3 × 503) | **3h20m03s** |

Per-hop breakdown (computed from the same timestamps):

| Event | SF→MW received | **MW batch wait** | MW→billing ingest | Billing ingest→applied | Billing errors |
|---|---|---|---|---|---|
| E001 | 00:00:02 | **03:02:56** | 00:00:01 | 00:14:58 | 0 |
| E002 | 00:00:02 | **02:38:51** | 00:00:01 | 00:14:58 | 0 |
| E003 | 00:00:02 | **00:19:29** | 00:00:01 | 00:14:58 | 0 |
| E004 | 00:00:01 | **02:54:49** | 00:00:00 | 00:14:58 | 0 |
| E005 | 00:00:02 | **02:30:00** | 00:00:00 | 00:49:59 | 3 (HTTP 503) |

---

## 3. Observed facts vs. hypotheses

### Observed (directly in the logs)
1. **Intake is fast.** Middleware receives each Salesforce change 1–2 s after `SystemModstamp` (`middleware.log:1,3,5,9,11`).
2. **Middleware holds events until a batch flush.** Events are `ENQUEUED` (`middleware.log:2,4,6,10,12`) and nothing is sent until `FLUSH_START` (`middleware.log:7`, `:13`).
3. **Only two flushes appear in the window**, at 12:00 ET and 16:00 ET (`middleware.log:7`, `:13`), each tagged `trigger=schedule`.
4. **Batch wait is the dominant hop** in all five events: 19 min to 3 h 2 min, i.e. 2–3 h for four of five events.
5. **Billing applies ~15 min after ingest**, in both batches (`billing_apply.log:1→2` and `:6→7`; applied at ingest + 14m58s both times).
6. **E005 hit three HTTP 503s** in billing before succeeding on attempt 4, adding ~35 min (`billing_apply.log:9–12`).
7. **Hop times are internally consistent** (no negative hop after normalisation).

### Hypotheses (not shown by the logs)
- **H1 (primary): a fixed 4-hour schedule in the middleware batch flush.** Two flushes 4 h apart fit a `0 */4` style cron, but two data points cannot distinguish "every 4 h" from "every N h" or "triggered by batch size." *Not confirmed.* The log line only says `trigger=schedule`, not the schedule itself.
- **H2 (secondary): billing apply job runs on a 15-minute cadence.** Ingest at :00, apply at :15 twice. Adds ≈15 min per batch. *Not confirmed* that this is the schedule rather than a coincidence of two samples.
- **H3 (secondary, E005 only): billing 503s** from load or rate limiting during the apply window. The logs show the 503 but not the cause.
- **H4 (unmeasured): Salesforce-side delay** between change and publish. The logs start at `SystemModstamp`, the record save time, not the event publish time. Any delay between those two is **invisible** here.

### Confidence
- **High (~90%)** that most of the delay (roughly 2–3 h per event) sits in the middleware batch wait, not in Salesforce intake, billing apply, or transit. The sample shows this directly.
- **Medium (~60%)** that the cause is a fixed 4-hour schedule (H1). This is the most likely reading of two flushes at `trigger=schedule`, but it needs the config.
- **Low–medium** on billing's 15-min cadence and the 503 cause. Both are real but small here.

---

## 4. Smallest checks to confirm

1. **Middleware config for the flush schedule.** Find the cron or interval for `batch-flush` (search the config for `flush`, `batch`, `cron`, `interval`, or the `billing-batch` queue). *Confirms or kills H1 in one step.*
2. **Next flush time.** Watch for `FLUSH_START` after 20:00 ET. Under H1 it should appear at 20:00 ET (01:00 UTC). If it appears at a different time, H1 is wrong.
3. **Billing server timezone.** Ask the billing team, or check a known record whose time is independently known. *Settles -06:00 vs -07:00.*
4. **Salesforce publish time.** Pull the outbound message or platform-event publish timestamp (or replay ID with time) for E001–E005. *Measures H4 — needed before blaming Salesforce or ruling it out.*
5. **Billing apply-job schedule and 503 cause.** Add the apply-job schedule and the 503 response body/time from billing logs for 15:15–15:35 CST. *Tests H2 and H3.*

Logs needed from you to go further: the middleware batch config, the billing apply-job config, Salesforce publish timestamps, and billing server timezone. Ideally, ~24 h of logs spanning several flush cycles, so we can see whether the pattern is fixed or variable.

---

## 5. Targeted fix (after the checks confirm H1)

1. **Change the middleware flush from scheduled to event-driven or short-interval.** Options, in order of preference:
   - Send each event immediately, or on a 1–5 min flush cycle, with a batch cap (for example 50 events) to keep the billing API under its rate limit.
   - Keep the batch sender; only the trigger changes.
2. **Reduce the billing apply-job interval** (H2) to 1–5 min, or trigger the apply on ingest. Check billing's capacity first, because more frequent runs increase load.
3. **Only if H3 is confirmed:** keep the retry backoff, but cap total retry time and alert on 503 bursts. Don't raise billing load to compensate for 503s.

Do **not** remove the batch sender or the retry: they protect billing from bursts. The aim is to shorten the wait, not remove the safeguards.

---

## 6. Verify the delay has improved

Use the same join as `lag_report.py` on logs from **before and after** the change. Measure end-to-end `total_sf_to_applied` per event, not just the batch wait:

- Baseline (from the samples, n = 5): median 3 h 09 min, max 3 h 20 min (one fast outlier at 34 min, which arrived just before a flush).
- Target after the fix: p95 under ~10 minutes, or whatever SLA billing needs. Set this with billing before deploying.
- Also track: flushes per hour, billing 503 rate, and whether any event shows a negative hop (which would mean the timezone assumption changed).

Add a dashboard metric from the start: `applied_utc - sf_systemmodstamp_utc` per event. Then the improvement is measured, not inferred.

---

## Limitations
- All sample data is synthetic. Conclusions apply to the samples and need re-checking against your real logs.
- `lag_report.py` was **not executed** here. The hand-computed numbers match its logic, but run it to confirm before relying on them.
- Five events and two flushes is a small sample. It shows the pattern, not its frequency.
