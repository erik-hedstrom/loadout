# C27 scores, 2026-12-28

What the commands of [METHOD.md](METHOD.md#commands) printed. The judge was asked for every rating once and gave them all, so no skill is unrated.

## The marks: `score.ts`, `jev-1.13.0`

"Sweep" is the stricter rule (P60), "against" is what loadout ships.

| | Useful skill shown, needed | Essential | Something shown, none needed | Skills shown | Helpful / misleading / unrated | Prompts with a misleading skill | Injected (helpful) | Stopped early | Jev tokens saved, at most |
|---|---|---|---|---:|---|---:|---|---|---|
| sweep | 120 of 260 (46%, 40–52%) | 20 of 21 | 41 of 340 (12%, 9–16%) | 287 | 176 / 19 / 0 | 17 | 39 (34) | 394 of 600 | 20.7% |
| against | 132 of 260 (51%, 45–57%) | 21 of 21 | 98 of 340 (29%, 24–34%) | 563 | 243 / 79 / 0 | 70 | 40 (35) | 0 of 600 | 0.0% |

| Skills nobody rated count as | Useful | Needless | Essential gained / lost | Prompts misled | Passes |
|---|---|---|---|---|---|
| misleading | 1 gained, 13 lost: -4.6 points (-7.3 to -1.9), FAIL, a loss is shown | 1 gained, 58 lost: -16.8 points (-20.9 to -12.8), pass | 0 / 1 FAIL | 1 gained, 54 lost: -8.8 points (-11.4 to -6.6), pass | no |
| helpful | 1 gained, 13 lost: -4.6 points (-7.3 to -1.9), FAIL, a loss is shown | 1 gained, 58 lost: -16.8 points (-20.9 to -12.8), pass | 0 / 1 FAIL | 1 gained, 54 lost: -8.8 points (-11.4 to -6.6), pass | no |

**Fail:** mark 1 and the veto on essential requests.

## Beside the marks: `study.ts aside`

"Helpful" and "essential" are the judge's need labels. B50 is P60 with a fit of at least 0.70.

| Requests | Rule | Useful skill shown, needed | Something shown, none needed | Skills shown | Misleading |
|---|---|---|---|---:|---:|
| all | today, 1.13.0 | 132 of 260 | 98 of 340 | 563 | 79 |
| all | P60, 1.13.0 | 120 of 260 | 41 of 340 | 287 | 19 |
| all | B50, 1.13.0 | 119 of 260 | 40 of 340 | 268 | 17 |
| helpful | today, 1.13.0 | 111 of 239 | 0 of 0 | 309 | 44 |
| helpful | P60, 1.13.0 | 100 of 239 | 0 of 0 | 191 | 12 |
| helpful | B50, 1.13.0 | 99 of 239 | 0 of 0 | 181 | 12 |
| essential | today, 1.13.0 | 21 of 21 | 0 of 0 | 64 | 2 |
| essential | P60, 1.13.0 | 20 of 21 | 0 of 0 | 32 | 0 |
| essential | B50, 1.13.0 | 20 of 21 | 0 of 0 | 31 | 0 |
| everyday themes | today, 1.13.0 | 3 of 3 | 30 of 98 | 85 | 11 |
| everyday themes | P60, 1.13.0 | 3 of 3 | 6 of 98 | 15 | 1 |
| everyday themes | B50, 1.13.0 | 3 of 3 | 6 of 98 | 15 | 1 |
| under 15 words | today, 1.13.0 | 25 of 48 | 41 of 157 | 190 | 29 |
| under 15 words | P60, 1.13.0 | 24 of 48 | 13 of 157 | 63 | 6 |
| under 15 words | B50, 1.13.0 | 24 of 48 | 13 of 157 | 63 | 6 |
| 15 to 44 words | today, 1.13.0 | 49 of 104 | 46 of 144 | 219 | 33 |
| 15 to 44 words | P60, 1.13.0 | 43 of 104 | 21 of 144 | 118 | 8 |
| 15 to 44 words | B50, 1.13.0 | 43 of 104 | 20 of 144 | 109 | 7 |
| 45 words or more | today, 1.13.0 | 58 of 108 | 11 of 39 | 154 | 17 |
| 45 words or more | P60, 1.13.0 | 53 of 108 | 7 of 39 | 106 | 5 |
| 45 words or more | B50, 1.13.0 | 52 of 108 | 7 of 39 | 96 | 4 |

Where useful skills go missing: [misses.txt](misses.txt).
