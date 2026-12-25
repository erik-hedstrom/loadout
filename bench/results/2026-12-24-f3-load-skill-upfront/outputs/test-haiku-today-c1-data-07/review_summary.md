# Expense categorisation: summary and items for review

Source: `sample_transactions_input.csv` (52 sample transactions, 2026-10-01 to 2026-12-18). Mapping: `transaction_mapping.csv`. Category definitions: `proposed_categories.md`.

## Totals by proposed category

| Category | Count | Total ($) |
|---|---:|---:|
| Housing | 4 | 5,617.45 |
| Groceries | 5 | 534.24 |
| Transportation | 5 | 183.95 |
| Subscriptions & Software | 5 | 101.46 |
| Utilities & Connectivity | 3 | 276.39 |
| Health & Medical | 3 | 97.16 |
| Dining & Takeout | 4 | 75.15 |
| Shopping | 4 | 282.10 |
| Insurance | 2 | 238.00 |
| Travel | 2 | 730.40 |
| Entertainment & Leisure | 2 | 57.99 |
| Gifts & Donations | 2 | 83.00 |
| Fees & Interest | 3 | 54.33 |
| Transfers & Payments (excluded from spending) | 1 | 600.00 |
| Needs Review | 7 | 620.38 |
| **Total** | **52** | **9,552.00** |

Spending excluding transfers: **$8,952.00**. Of this, $620.38 (7 items) is unclassified (Needs Review), and $561.55 across the six medium-confidence items is provisional.

## Items needing your review

13 transactions are flagged. Seven have no defensible category (Needs Review). Six have a provisional category you should confirm.

### Needs Review (no category assigned)

| Date | Description | Amount | Original | Why | Possible categories |
|---|---|---:|---|---|---|
| 2026-10-10 | TARGET T-1184 | 126.38 | Misc | Store sells food and household goods; no receipt | Groceries; Shopping |
| 2026-10-14 | VENMO PAYMENT J MARTINEZ | 40.00 | Misc | Peer payment, no purpose | Dining; Gifts; Housing (split); Transfers |
| 2026-10-22 | PAYPAL *JOHNSONPLUM | 75.00 | (blank) | Opaque merchant | Any; check PayPal receipt |
| 2026-10-25 | ZELLE TO SAM R | 200.00 | Misc | Peer transfer, purpose unknown | Housing; Transfers; Gifts |
| 2026-10-29 | CHECK #1042 | 150.00 | Misc | No payee or memo | Any; check register |
| 2026-11-22 | UNKNOWN MERCHANT 7731 PHX | 44.00 | (blank) | Unidentifiable descriptor | Any |
| 2026-12-12 | MISC RETURN ADJUSTMENT | -15.00 | Misc | Credit with no merchant; can't match to a purchase | The original purchase's category |

### Provisional (assigned, please confirm)

| Date | Description | Amount | Original | Provisional | Why | Alternative |
|---|---|---:|---|---|---|---|
| 2026-10-11 | COSTCO WHSE #1190 | 212.60 | Groceries | Groceries | Basket may include household or electronics | Shopping |
| 2026-10-20 | HOME DEPOT 2214 | 67.45 | Home | Housing | Repair (Housing) or decor (Shopping) | Shopping |
| 2026-10-28 | SQ *LOCAL BAKERY | 9.50 | Food | Dining & Takeout | Café or grocery purchase | Groceries |
| 2026-11-06 | GOFUNDME DONATION | 25.00 | Gifts | Gifts & Donations | May be a personal fundraiser, not a donation | Needs Review |
| 2026-11-16 | REI.COM 8821 | 189.00 | Outdoor | Shopping | Gear or leisure spending | Entertainment & Leisure |
| 2026-12-08 | ETSY*HOLIDAY GIFT SHOP | 58.00 | Gifts | Gifts & Donations | Gift or personal purchase | Shopping |

## Questions for you

1. Are the Venmo and Zelle payments to people for shared rent, repayments, or gifts? Those three possibilities go to different categories.
2. Is the GoFundMe a donation, or a personal fundraiser?
3. Can you check the PayPal, check #1042, and unknown-merchant entries against your bank or receipts?
4. Do you want Target and Costco split by item? That needs receipts; I can't do it from this data.

## Notes on the approach

- Classification uses only the description and the original category. No receipts, merchant lookups, or account history were available.
- Where the original category was wrong or vague (`Misc`, `Home`, `Outdoor`, `Pets`), I used the merchant name.
- Refunds stay in their category as negative amounts, so totals are net.
- **Not produced:** an Excel workbook. This session can't run scripts, so I couldn't generate or recalculate an `.xlsx`. The CSV files open directly in Excel or Sheets.
