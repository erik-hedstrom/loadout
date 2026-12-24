# Expense Categorisation: Review Summary

**Note:** The folder was empty, so the input is a made-up sample of 49 transactions (Nov 1 to Dec 17, 2026, total spend $2,866.07). Replace `01_sample_transactions.csv` with your real export and the same process applies.

## Files
| File | Contents |
|------|----------|
| `01_sample_transactions.csv` | Original data as provided (date, description, amount, original category) |
| `02_proposed_categories.md` | 14 categories with definitions, tie-break rules, and a map from old labels |
| `03_transaction_mapping.csv` | Every transaction with original category, proposed category, confidence, review flag, rationale, and alternatives |
| `04_review_summary.md` | This file |

## What was wrong with the old categories
- 29 distinct labels across 47 categorised transactions, plus 2 blanks. Many overlap: `Car`, `Gas`, `Transport`, and `Taxi` all cover getting around; `Dining`, `eating out`, `Food delivery`, and `Coffee` all cover food out.
- `Misc` was used for 2 transactions that could go anywhere.
- Subscriptions were split between `Subscriptions` and `Entertainment`.

## Proposed structure
14 categories plus a temporary **Needs Review** bucket. Full definitions are in `02_proposed_categories.md`.

| Category | Transactions | Total |
|----------|-------------:|------:|
| Travel | 3 | $779.30 |
| Utilities & Phone | 4 | $335.79 |
| Shopping | 5 | $259.18 |
| Housing | 2 | $198.56 |
| Groceries | 3 | $197.87 |
| Transportation | 6 | $199.85 |
| Dining Out | 6 | $112.60 |
| Health & Fitness | 4 | $76.49 |
| Bank Fees & Cash | 2 | $72.00 |
| Subscriptions | 4 | $51.96 |
| Work & Business | 2 | $58.22 |
| Insurance | 1 | $143.00 |
| Entertainment & Recreation | 1 | $34.50 |
| Gifts & Donations | 1 | $25.00 |
| Needs Review | 5 | $321.75 |

*Totals are the sum of the amounts in the mapping file, as worked out by hand. Check them against a spreadsheet sum before relying on them.*

## Items needing your review
Seven transactions need a decision from you. Five are in **Needs Review**. Two are categorised provisionally and flagged.

| Date | Description | Amount | Proposed | Why it is unclear | Options |
|------|-------------|-------:|----------|-------------------|---------|
| 2026-11-17 | VENMO PAYMENT - DINNER | 40.00 | Needs Review | Peer payment; could be a shared meal, a gift, or a work cost | Dining Out, Gifts & Donations, Work & Business |
| 2026-11-25 | ETSY INC | 28.00 | Needs Review | Marketplace; could be a gift, hobby supplies, or personal goods | Gifts & Donations, Shopping, Entertainment & Recreation |
| 2026-11-27 | RESTAURANT DEPOT | 103.75 | Needs Review | Wholesale food; household groceries or business supplies | Groceries, Work & Business |
| 2026-12-06 | STRIPE *CAMP ORG | 120.00 | Needs Review | Unknown organisation; could be a class, kids' camp, fitness camp, or work event | Entertainment & Recreation, Health & Fitness, Work & Business |
| 2026-12-11 | MISC DEBIT 88213 | 30.00 | Needs Review | No merchant name and no original category | Any; check the bank app for the merchant |
| 2026-11-14 | TARGET 00012 | 67.80 | Shopping (flagged) | Mixed retailer; may include groceries or home items | Groceries, Housing |
| 2026-12-13 | ATM WITHDRAWAL | 60.00 | Bank Fees & Cash (flagged) | Cash; the category depends on what it was spent on | Shopping, Dining Out, Groceries |

## Lower-confidence items I did not flag
These are assigned with medium confidence. Tell me if you want any of them flagged.
- **Amazon** (2026-11-07, 2026-11-24): assigned to Shopping. Could be groceries or business. An itemised order history would settle it.
- **Shopify** (2026-12-14): merchant name is unknown; assumed personal goods.
- **Blue Bottle** (2026-11-18): assigned to Dining Out. Could be coffee beans (Groceries).
- **Home Depot and IKEA**: assigned to Housing. Could be personal shopping if the items were not for the home.
- **Business travel**: Delta, Marriott, and Airbnb are assigned to Travel. If any were work trips, move them to Work & Business.
- **Anthropic API and AWS**: assigned to Work & Business because the original tag says Work. If either is a personal project, move it to Subscriptions.

## Decisions for you
1. **Work & Business:** do you want to track business expenses here, or keep them in personal categories and tag them? The mapping currently uses the original `Work` tag as the only evidence.
2. **Cash:** do you want ATM withdrawals counted as spending when withdrawn, or only when the cash is spent? The mapping counts them when withdrawn.
3. **Category count:** 14 is manageable, but if it still feels like too many, Entertainment & Recreation and Subscriptions could be merged, and Gifts & Donations could move into Shopping.
