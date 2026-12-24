# Recipe app: home screen and menu recommendation

**Status:** based on a provisional sample inventory (`sample-current-features.md`), not your real app. Send a brief description or screenshots and I'll revise it.

## 1. Decision rule

An item stays on Home only if it meets at least one of these:

1. **Core task:** it helps someone find a recipe or start cooking.
2. **Time-sensitive:** it's needed at a specific moment (tonight's dinner, shopping in-store).
3. **Frequent:** most users touch it in most sessions.

Everything else goes into the menu, which keeps it one tap away without competing for attention.

## 2. Primary user tasks (ranked)

| Rank | Task | Frequency | Home placement |
|------|------|-----------|----------------|
| 1 | Find a recipe to make now | Every session | Search and quick filters, top of screen |
| 2 | Start cooking a recipe I saved or made before | Very high | "Continue cooking" and "Saved" rows |
| 3 | Know what I'm cooking tonight | Daily | "Cook tonight" card |
| 4 | Buy the ingredients | Weekly, in-store | Bottom nav tab (not a home card) |
| 5 | Get inspiration | Occasional | One featured card, not a carousel |
| 6 | Add or import a recipe | Occasional | Library tab "+" and menu |
| 7 | Account, settings, stats, promos | Rare | Menu |

## 3. Recommended home screen (top to bottom)

```
┌─────────────────────────────────┐
│ [Search recipes…]        [avatar]│  1. Search, the primary action
│ Under 30 min · Use what I have   │  2. Quick filters (5 max, scroll for more)
│ Saved · Breakfast · Vegetarian   │
├─────────────────────────────────┤
│ TONIGHT                          │  3. Cook tonight (planned meal)
│ Lemon chicken · 35 min           │     or "Plan dinner" prompt if empty
│ [ Start cooking ]                │
├─────────────────────────────────┤
│ CONTINUE COOKING                 │  4. In-progress and recently cooked
│ [card] [card] [card] →           │     (max 5, horizontal)
├─────────────────────────────────┤
│ SAVED RECIPES                    │  5. Saved recipes (max 4 in grid)
│ [ ] [ ]                          │
│ [ ] [ ]                          │
├─────────────────────────────────┤
│ SEASONAL PICK                    │  6. One featured collection
│ [ banner: "Winter soups" ]       │     (replaces hero carousel and
│                                  │      recipe-of-the-day card)
└─────────────────────────────────┘
 Home · Recipes · Plan · Shopping · Menu     (bottom nav)
```

### Why each element is placed where it is

- **Search at the top, quick filters beneath it:** Task 1 is the most common path. Filters are shortcuts for the most common constraints, so people don't have to open a full search screen.
- **"Use what I have" as a filter, not a separate screen:** It's the same job as search with an ingredient constraint. A standalone screen adds a destination and nothing else.
- **"Cook tonight" second:** It's time-sensitive and tied to the meal plan. If nothing is planned, it becomes a single prompt, which turns it into a useful entry point instead of an empty card.
- **"Continue cooking" and "Saved":** Task 2 is high-frequency and needs no browsing. Cap both rows at 4–5 items; more than that belongs in the Recipes tab.
- **One seasonal pick:** It gives inspiration without taking space from Tasks 1–3. A carousel of five slides is rarely read past slide one.
- **Shopping and Plan in the bottom nav, not on Home:** They're tasks with their own screens. Putting a summary card on Home duplicates them. Keep the nav at 5 items maximum.

## 4. Menu structure

Reach it via the **Menu** tab in the bottom nav or the avatar in the top-right.

```
Menu
├── Add recipe
│   ├── Create new
│   ├── Import from link
│   └── Import from photo
├── Tools
│   ├── Cooking timer          (also available inside a recipe in cooking mode)
│   ├── Unit converter
│   └── Substitutions
├── Community
│   ├── Feed
│   └── Weekly challenge
├── Progress
│   ├── Stats and streaks
│   └── Nutrition summary
├── Account
│   ├── Profile
│   ├── Subscription and upgrade
│   └── Export or back up recipes
├── Settings
│   ├── Notifications
│   ├── Units and measurements
│   ├── Dietary preferences
│   └── Appearance
└── Help, feedback, about
```

### Why these go in the menu

- **Add recipe / Import:** Occasional tasks. They're also available in the Recipes tab, so a home card would be a duplicate.
- **Tools:** Timer and converter are used *during* cooking, so they belong in cooking mode. Placing them on Home adds noise for people not cooking.
- **Community and challenges:** Engagement features, not core tasks. They work better as an opt-in destination.
- **Stats, nutrition, streaks:** Low-frequency and reflective. Showing them on Home adds visual weight without helping anyone cook.
- **Promotions:** Keep them out of the core screen. A promo banner on Home competes with the main task and erodes trust in the search results.
- **Notifications and settings:** Set once. They don't need a bell icon on Home unless they show an actionable alert.

## 5. Merges and removals

| Current element | Action | Reason |
|-----------------|--------|--------|
| Category row (12 chips) | **Merge** into 5 quick filters | Long chip rows are hard to scan; the rest go into search filters |
| "Ingredients you have" screen | **Merge** into a filter and search | Same job as search with a constraint |
| Featured hero carousel + recipe of the day | **Merge** into one seasonal pick | Two inspiration modules compete |
| Saved recipes row + Library tab | **Keep** the home row, **remove** the duplicate Library entry point for this | Home shows the top 4; Library holds the full list |
| Meal plan card + shopping card | **Replace** with "Cook tonight" and bottom-nav tabs | Summaries on Home duplicate the tabs |
| Add recipe floating button + menu + Library "+" | **Merge** into one "+" in the Recipes tab | Three entry points for one action |
| Import from URL on Home | **Move** to menu | Occasional |
| Community feed preview, weekly challenge | **Move** to menu | Engagement, not core |
| Promo / upgrade banner | **Move** to Account in the menu | Competes with the core task |
| Nutrition summary, stats, streaks | **Move** to menu (Progress) | Reflective, low frequency |
| Tips and articles row | **Remove** from Home | Low engagement is likely; test before deleting |
| Notifications bell | **Move** to Settings | Unless alerts are time-sensitive |
| Collections grid | **Move** to Recipes tab | Browsing, not a home task |

Net effect: Home drops from about 20 elements to about 6 sections, and every remaining section serves Tasks 1–3.

## 6. Validation before you commit

1. **Task test (5–8 people):** Ask each to "find a dinner you can make in 30 minutes and start cooking it." Record time-to-start-cooking and where they hesitate. Repeat with the current design for comparison.
2. **Analytics (if available):** For each home element, measure taps per 100 sessions. Anything below a set threshold (for example, under 5%) is a candidate for the menu.
3. **A/B test:** Show the new home to a small share of users and track search-to-cook conversion and session length.

## 7. Assumptions (provisional)

- The app has a meal-plan feature. If not, replace "Cook tonight" with "Recently cooked."
- Users are individual home cooks, not restaurant staff or teams.
- Community and challenge features exist and have some use. If they don't, remove them.
- No usage data is available; frequency ratings are estimates.
- The bottom nav is the app's primary navigation pattern.

## 8. What I need to refine this

A brief list of your real screens and features, plus any usage data (even rough) on which features people use most. Screenshots of the current home screen would be most useful.
