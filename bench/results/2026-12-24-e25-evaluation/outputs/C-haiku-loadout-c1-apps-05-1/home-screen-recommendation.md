# Home screen recommendation

Based on `current-screens-sample.md`, which is a provisional sample. Re-check the layout against your real app before acting on it.

## Design goal
The home screen serves two tasks: **find a recipe** and **start cooking**. Anything that does not directly help either moves into the menu, the library, or the recipe page.

## Information hierarchy

| Priority | Element | Why it's here |
|---|---|---|
| 1 | Search bar (names and ingredients) | Most common task; should be the first thing the thumb or eye reaches |
| 2 | Continue cooking (only when a session is open) | Resumes an interrupted task with one tap |
| 3 | Quick filters: 5 chips (Quick, Favorites, Collections, Dietary, Ingredients on hand) | Narrows search without a separate screen |
| 4 | Recipe list: "Recently cooked" then "Saved" | Most people re-cook known recipes; this is the fastest path |
| 5 | Today's meal plan (only if planned today) | Time-sensitive; surfaces only when relevant |

## Recommended home-screen layout (top to bottom)
1. **Top bar:** app name (small), search field (full width), menu icon (☰) on the right
2. **Continue cooking card** (conditional)
3. **Filter chips** (one row, scrollable, 5 items)
4. **Today's meal plan** card (conditional, collapses to nothing if empty)
5. **Recently cooked** list (4 to 6 cards, "See all" link)
6. **Saved** list (same card style)

**Bottom navigation (4 tabs):** Home | Library | Meal plan | Shopping
- Library merges Favorites and Collections
- Shopping merges shopping list and pantry (pantry becomes a section within it)
- "+" to add a recipe lives in the top bar, not the bottom nav, so it doesn't compete with the four tabs

## Menu structure (☰)
- **Add recipe** → sheet with: Write new, Import from URL, Scan (import and add combined here)
- **Pantry** (if not in Shopping tab)
- **Community picks**
- **Cooking tips**
- **Nutrition summary** (also shown on each recipe page)
- **Account:** profile, subscription, settings, help, sign out

## Placement of each major feature

| Feature | Where | Reason |
|---|---|---|
| Search | Home, top | Core task, used first in most sessions |
| Continue cooking | Home, top, conditional | Resumes active work |
| Recently cooked / Saved | Home | Re-cooking is the most common repeat action |
| Meal plan | Bottom tab; "today" card on home | Plan is weekly; home shows only today |
| Shopping list | Bottom tab | Used while shopping, a separate context |
| Pantry | Shopping tab section | Pantry and shopping are used together |
| Favorites / Collections | Library tab; filter chips on home | Both are ways of finding saved recipes |
| Timers | Cooking mode only | Only relevant while cooking |
| Nutrition | Recipe page; menu for the summary | Read per recipe, not on the home screen |
| Add / import recipe | "+" in top bar; menu | Infrequent, so it should not compete with browsing |
| Community picks, tips | Menu | Browsing for inspiration, not the core task |
| Promo banner | Remove or move to Account | Low tap rate; interrupts the main task |
| Recipe of the day | Remove, or move to Community picks | Competes with search and Continue cooking |
| Notification bell | Menu | Not used often enough for the top bar |
| Settings, profile | Menu → Account | Rarely used |

## Things to combine
- **Favorites + Collections** → one Library tab. Two lists of "saved recipes" confuse people.
- **Shopping list + Pantry** → one Shopping tab with sections.
- **Import + Add recipe** → one "+" sheet.
- **12 category chips** → 5 filter chips. Keep the rest inside search results as filters.
- **Profile + Settings** → one Account entry in the menu.

## Things to remove or move
- Promo banner (move to Account or cut)
- Recipe of the day (move or cut)
- Cooking tips (menu only)
- Timers from home (they belong in cooking mode)
- Notification bell from the top bar (menu)

## Cutting from 17 sections to 5
Home has 17 sections today. The proposed home has 5 (search, continue cooking, filters, meal plan today, recently cooked and saved). Everything else moves to a tab, the menu, or a recipe page.

## Assumptions to verify
- The 60/20/15 task split is a guess. Check with analytics or five short user interviews before you finalise.
- Assumes the app is mobile. On desktop the same hierarchy works, with the menu as a sidebar.
- Assumes Library, Meal plan, and Shopping are each used enough to earn a tab. If Meal plan is used in under 5% of sessions, move it into the menu and keep only the "today" card.

## Next steps
1. Replace the sample inventory with your real screens.
2. Put the new layout in a clickable prototype and test three tasks: find a recipe, start cooking, add the ingredients for a meal to the shopping list.
3. Watch whether people reach the menu for anything they used to see on home. Those items belong on home.
