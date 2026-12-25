# Proposed expense categories

Fourteen spending categories plus one holding category for items that can't be classified from the evidence. Naming uses Title Case and `&` throughout.

| # | Category | Definition | Includes | Excludes (goes to) | Examples in this data |
|---|---|---|---|---|---|
| 1 | Housing | Rent, mortgage, and upkeep of the home | Rent, mortgage, repairs, hardware for fixes | Furniture and decor (Shopping); utility bills (Utilities & Connectivity) | Oakwood Apts rent; Home Depot |
| 2 | Utilities & Connectivity | Recurring home and phone/internet bills | Electricity, water, heating, internet, mobile phone | Streaming and software (Subscriptions & Software) | Comcast; City Power; T-Mobile |
| 3 | Groceries | Food and household consumables bought for home | Supermarkets, warehouse-club food purchases | Restaurants and delivery (Dining & Takeout); non-food merchandise (Shopping) | Trader Joe's; Whole Foods; Publix; Costco |
| 4 | Dining & Takeout | Prepared food and drink | Restaurants, cafés, coffee, food-delivery apps | Groceries | Starbucks; Uber Eats; DoorDash |
| 5 | Transportation | Getting around locally and running a vehicle | Fuel, rideshare, transit, parking, tolls, car maintenance and registration | Flights and hotels (Travel); auto insurance (Insurance) | Shell; Uber; Lyft; Costco gas |
| 6 | Travel | Non-routine trips | Flights, lodging, car rental on trips | Local transport (Transportation) | Delta; Airbnb |
| 7 | Health & Medical | Medical care and fitness | Doctors, dentists, pharmacy, copays, gym memberships | Health insurance premiums (Insurance) | CVS; Dr. Smith copay; Planet Fitness |
| 8 | Insurance | Premiums for insurance policies | Auto, home/renters, health, life premiums | Medical copays (Health & Medical) | State Farm; GEICO |
| 9 | Subscriptions & Software | Recurring digital services and memberships | Streaming, music, software, cloud, Amazon Prime | Gym (Health & Medical); phone and internet (Utilities & Connectivity) | Netflix; Spotify; GitHub; Adobe |
| 10 | Shopping | General merchandise, net of returns | Clothing, electronics, household goods, pet supplies, outdoor gear, online retail | Groceries; gifts intended for others (Gifts & Donations) | Amazon; Chewy; REI |
| 11 | Entertainment & Leisure | Events, games, outings, and hobbies | Movies, games, concerts, sports, hobby events | Subscriptions (Subscriptions & Software) | AMC; Steam |
| 12 | Gifts & Donations | Money or items given to others | Gifts for other people, charitable giving | Personal purchases (Shopping) | Etsy holiday gift (provisional) |
| 13 | Fees & Interest | Bank and card costs | Service fees, maintenance fees, late fees, interest charges | Purchases | Chase service fee; interest charged |
| 14 | Transfers & Payments | Movements between your own accounts or card payments. **Excluded from spending totals.** | Credit-card payments, transfers to savings | Any actual purchase | Chase card payment |
| 15 | Needs Review | Holding category. Cannot be classified from the evidence available. | Anything listed in the review summary | — | See `review_summary.md` |

## Decisions I made that you may want to change

- **Health & Medical** includes gym memberships so there is one health category. Splitting it into "Health" and "Fitness" is an option.
- **Gifts & Donations** is separate from Shopping. Merging it into Shopping would reduce the list to 13 categories.
- **Pets** has no category of its own. Pet supplies go to Shopping. Add a category if pet costs grow.
- **Transfers & Payments** is kept out of spending totals so card payments aren't counted twice.
- **Business use:** nothing in the data says whether a subscription or purchase is for work. Tag those separately if you need it.
