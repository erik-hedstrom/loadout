# Symptom intake (sample — replace with real observations)

No symptom description was attached to this request. The entries below are
placeholders so the comparison has something to anchor to. Fill them in
before acting on any finding.

| Field | Value (placeholder) |
|---|---|
| Observed behavior in staging | Checkout completes and invoices appear immediately |
| Observed behavior in production | Invoices appear late; some checkouts time out or reject payloads |
| Direction | Staging is more permissive / faster than production (assumed) |
| First seen | Unknown |
| Affected endpoints | `POST /checkout`, `GET /invoices/:id` (assumed) |
| Error signatures | Unknown — need 5xx and timeout counts, plus any 4xx validation errors |
| Recent changes | Staging deployed 2026-12-23 (branch main); prod last deployed 2026-12-18 |
| Reproducible in staging? | Unknown |
| Reproducible with prod config locally? | Not yet tested |

Questions that would change the analysis:
1. Does the symptom appear only under load, or on single requests too?
2. Is the difference in responses (status/body), in latency, or in side effects (invoices, emails)?
3. Are the failing production requests from one client, one region, or all?
