# Recipe app: home screen and menu recommendation

**Basis:** `sample-app-inventory.md`, a provisional sample. Frequencies are guesses. Validate them with analytics or five short user interviews before committing.

**Design goal:** Home should let someone reach a recipe or resume cooking in one or two taps. Everything else moves to a tab or the menu.

## 1. Information hierarchy

| Tier | Purpose | Contents |
|---|---|---|
| 1. Always visible | Core task: find or resume | Search bar, "Continue cooking" (only when a recipe is in progress) |
| 2. Above the fold | Answer "what do I cook?" | Tonight's plan (1 to 3 meals), recent recipes row |
| 3. Scroll | Return visits and browsing | Collections preview, shopping list status |
| 4. Menu or tabs | Occasional and admin tasks | Import, Community, Settings, Account, Help |
| Removed | No task served | Nutrition tip, seasonal hero, duplicate add buttons |

## 2. Home screen layout (top to bottom)

1. **Search bar** (sticky). Covers name, ingredient, and tag. Shows recent searches and suggestions when tapped. Trending results live here, not in a home row.
2. **Continue cooking card.** Appears only when a recipe was started and not finished. Tapping it opens cooking mode. Hidden otherwise, so it never adds empty clutter.
3. **Tonight's plan.** Shows the next 1 to 3 planned meals with a "Start" action on each. If nothing is planned, shows one line: "Plan this week."
4. **Recent recipes.** Horizontal row, 5 items max, most recent first. Replaces both "Recently viewed" and "Your collections" on home.
5. **Shopping list status.** One line: "4 items to buy" with a tap target. Optional; drop it if the Plan tab already shows it.

Anything below that is a scroll-only extra. Do not add more cards to home. Stop at about five sections.

## 3. Bottom navigation (proposed)

| Tab | Holds | Why here |
|---|---|---|
| Home | Layout above | Start point for the most frequent task |
| Library | Collections, saved recipes, all recipes | Browsing your own recipes is a medium-frequency task that deserves a dedicated place |
| **+ (center)** | Add sheet: Write a recipe, Import from URL, Import from photo | One entry point for both creation paths |
| Plan | Meal plan (week), shopping list | Meal planning and shopping are linked; one tab covers both |

## 4. Menu structure (avatar or overflow menu, top right)

- Community and Explore (moved from home)
- Shopping list (also in Plan, so this is an optional shortcut)
- Account and subscription (upgrade banner lives here, plus one contextual prompt after a milestone such as the 10th saved recipe)
- Settings (units, theme, sync, notifications)
- Help and feedback
- About

## 5. Combine, move, or remove

| Item | Action | Reason |
|---|---|---|
| Recommended + Trending rows | **Combine** into search suggestions, or drop | Discovery is low-frequency. Trending on home competes with the core task. |
| Recently viewed + Collections | **Combine** into "Recent recipes" on home and "Library" tab | Both answer "find a recipe I already have." |
| Import + Add recipe buttons | **Combine** into one "+" sheet | Creation is occasional. Two home buttons doubles the choices with no gain. |
| Meal plan + Shopping list | **Combine** into the Plan tab | Same weekly planning task. |
| Community feed preview | **Move** to menu | Very low use on home; it competes with personal recipes. |
| Upgrade banner | **Move** to Account, plus one contextual prompt | Repeated home promotion becomes noise for active users. |
| Nutrition tip | **Remove** | Serves no task on home. |
| Seasonal hero | **Remove** or move to Explore | Decorative. It pushes the search bar and tonight's plan below the fold on small screens. |
| Settings gear on home | **Move** to avatar menu | Infrequent and conventional placement. |

## 6. Why this placement

- **Search and resume are tier 1** because they are the most frequent actions (the sample assumes search is very high frequency and resume is high during cooking). Anything that delays them costs taps every session.
- **Tonight's plan is tier 2** because "what do I cook?" is the decision that begins most sessions.
- **Creation sits behind one "+"** because a single entry point is easier to learn and reduces mistakes. People who create often learn it quickly.
- **Admin and promotional items are in the menu** because they are rare. Each one on home adds a choice to every visit and gains almost nothing on those visits.

## 7. Open items

- Replace the sample inventory with the real screens and usage numbers. The tiers above will shift if "Recommended" turns out to be heavily used.
- Confirm that the "+" sheet and Plan tab fit the app's current navigation. If the app has only three tabs, merge Library into Home.
- Test on a small phone screen. Tier 1 and 2 must fit above the fold.
