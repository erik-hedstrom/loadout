# Topic catalogue (synthetic sample, hand-labelled)

These labels come from my manual reading of `sample_tickets.csv` (51 synthetic tickets), recorded in `manual_labels.csv`. They are a **reference for testing the pipeline**, not evidence about real support traffic. Real topics need your data.

Counts are primary-topic assignments, including the one exact duplicate (T051) and the two near-duplicates (T008, T028).

| Code | Working label | Tickets | Example (ticket_id: subject) | Typical signals |
|---|---|---|---|---|
| LOGIN_AUTH | Can't log in / 2FA / verification | 9 | T001 "Can't log in", T048 "Locked out on new device" | login, reset, 2FA, code, locked out |
| BILLING_CHARGES | Unexpected or duplicate charges, refunds | 5 | T004 "Charged twice", T003 "Doppelte Abbuchung" | charged, refund, card, Abbuchung |
| SUBSCRIPTION_CANCEL | Cancellation | 2 | T023 "Cancel subscription" | cancel, Kündigung, end of billing period |
| TAX_AND_BILLING_DETAILS | VAT/tax rates, billing address, VAT number | 4 | T018 "Tax rate per country" | VAT, TVA, IVA, tax rate, Impuesto |
| INVOICE_PDF | Invoice PDF content or layout | 3 | T005 "PDF invoice wrong total" | PDF, logo, font, total |
| INTEGRATION_SYNC | Accounting or payment integration not syncing | 6 | T007 "Xero sync stopped", T041 "Stripe payments not marked paid" | Xero, QuickBooks, Stripe, sync, token |
| EMAIL_DELIVERY | Invoice or notification email not delivered, or sent twice | 4 | T013 "Client did not receive invoice", T038 "Duplicate invoice email" | email, spam, SPF, sent twice |
| ACCOUNT_LIFECYCLE | Account deletion, data export, workspace restore | 3 | T011 "Delete my account and data", T050 "Workspace deleted by mistake" | delete, GDPR, restore, backup |
| MOBILE_APP | Mobile app crashes or freezes | 2 | T016 "App crashes on iPhone" | iOS, Android, crash, freezes |
| DATA_IMPORT_EXPORT | CSV export bug | 1 | T034 "Export CSV empty" | CSV, export, empty |
| FEATURE_REQUEST | Requests for new capability | 4 | T009 "Feature request: bulk CSV import", T043 "API rate limit increase" | feature, planned, would love, limit |
| PERFORMANCE | Slow loading | 1 | T035 "Dashboard slow" | slow, seconds, load |
| GENERAL_QUESTION | How-to or pre-sales questions | 2 | T032 "Invoice numbering", T039 "Question about pricing" | question, difference, can I |
| NOISE | Out-of-office, spam, empty or signature-only | 5 | T015 "Automatic reply", T029 "Earn money fast" | out of office, no content |

Language mix in the sample: English 41, German 4, Spanish 3, French 3.

## Ambiguous and overlapping groups

These are the cases where a clustering run is likely to disagree with a sensible human split. Each one needs a decision from the support team, not from the algorithm.

1. **Login vs email delivery (T021, T037).** A reset email that never arrives is a login problem and an email problem. Clustering on words will put it with login (“reset”, “code”), but a triage team may want it routed to email.
2. **Email not received vs email sent twice (T013, T014 vs T036, T038).** These describe opposite symptoms in the same component. Word overlap (“invoice”, “email”) will group them together. A triage split would separate them. This is the clearest case where clustering alone is misleading.
3. **Billing vs cancellation vs integration (T030, T046, T023, T041, T042).** Refunds after cancelling, and Stripe payments not showing as paid, sit between billing and cancel. The label depends on whether the ticket is about money or about state.
4. **Export vs account deletion (T012).** A request to export data before deletion is both a data-export request and a lifecycle request.
5. **Feature request vs bug (T010, T034).** T010 asks if import is possible (a feature request). T034 is a bug in an existing export. Both mention CSV and customers.
6. **Tax vs PDF (T005, T006, T047).** A PDF that shows the wrong tax line is an output bug, but the root cause can be a tax setting. Decide which is the primary team.
7. **Multi-topic tickets (T020, T031).** T020 is a refund and a login failure. T031 is cancellation blocked by login. Single-label clustering will assign one. Record a secondary label, as in `manual_labels.csv`.

## Items that should not be clustered as product topics

- Out-of-office replies (T015, T044) and signature-only or one-word messages (T022, T033) are noise for this purpose. Excluding them early is useful for reporting volume.
- Spam (T029) should be counted separately. It is not a support topic.
