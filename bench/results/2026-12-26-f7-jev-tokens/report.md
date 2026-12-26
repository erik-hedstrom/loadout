# F7: the paid arms, C1 dev

99 requests, 44 need a skill, 55 do not. Control: 200 candidates, 300 characters each, 8 reread. A: 80, 300, 4. B: 100, 150, 4.
Validity check: today's 1.13.0 control sent the same number of wide tokens as C17's run on 99 of 99 requests, and of close tokens on 64 (the reread skills depend on Jev's answer).

## Tokens, cost and latency

|  | Wide | Close | Together | Against control | $ per 1,000 prompts at $0.042 | at $0.021 | Routing p50, ms | p95, ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1.13.0 control | 19238 | 8830 | 28069 | 0% | 1.179 | 0.589 | 570 | 982 |
| 1.13.0 A | 8240 | 4701 | 12941 | -54% | 0.544 | 0.272 | 437 | 826 |
| 1.13.0 B | 7157 | 4667 | 11824 | -58% | 0.497 | 0.248 | 420 | 855 |
| 1.16.0 A | 8240 | 4707 | 12947 | -54% | 0.544 | 0.272 | 516 | 1689 |
| 1.16.0 B | 7157 | 4685 | 11842 | -58% | 0.497 | 0.249 | 495 | 1571 |

Measured per candidate, from the control and A (candidates 81 to 200): 91.7 tokens. The rest of the wide request is then about 907 tokens, if the first 80 are as long.

## jev-1.13.0, gate 0.5

|  | n | Control | A | B |
|---|---:|---:|---:|---:|
| Useful skill loaded | 44 | 68% (30/44, 53–80%) | 70% (31/44, 56–82%) | 68% (30/44, 53–80%) |
| same, unrated counted useful | 44 | 68% (30/44, 53–80%) | 70% (31/44, 56–82%) | 68% (30/44, 53–80%) |
| Useful skill loaded or offered | 44 | 77% (34/44, 63–87%) | 75% (33/44, 61–85%) | 77% (34/44, 63–87%) |
| same, unrated counted useful | 44 | 84% (37/44, 71–92%) | 80% (35/44, 65–89%) | 80% (35/44, 65–89%) |
| None needed: something loaded | 55 | 24% (13/55, 14–36%) | 20% (11/55, 12–32%) | 22% (12/55, 13–34%) |
| None needed: something loaded or offered | 55 | 44% (24/55, 31–57%) | 40% (22/55, 28–53%) | 36% (20/55, 25–50%) |
| Something injected | 99 | 5% (5/99, 2–11%) | 6% (6/99, 3–13%) | 6% (6/99, 3–13%) |
| Skills loaded: all / useful / unrated |  | 67 / 47 / 3 | 59 / 44 / 5 | 59 / 43 / 5 |
| Skills offered: all / useful / unrated |  | 126 / 26 / 98 | 73 / 20 / 51 | 68 / 23 / 43 |
| Same loaded set as the (first) control | 99 | 100% (99/99, 96–100%) | 85% (84/99, 76–91%) | 86% (85/99, 78–91%) |

Paired with the control, in points: difference (95% interval); requests gained / lost, exact sign test.

|  | A against control | B against control |
|---|---:|---:|
| Useful skill loaded | +2 (-5 to +10); 1 / 0, p = 1.00 | 0 (-6 to +6); 0 / 0, p = 1.00 |
| same, unrated counted useful | +2 (-5 to +10); 1 / 0, p = 1.00 | 0 (-6 to +6); 0 / 0, p = 1.00 |
| Useful skill loaded or offered | -2 (-10 to +5); 0 / 1, p = 1.00 | 0 (-9 to +9); 1 / 1, p = 1.00 |
| same, unrated counted useful | -5 (-13 to +4); 0 / 2, p = 0.50 | -5 (-15 to +6); 1 / 3, p = 0.63 |
| None needed: something loaded | -4 (-12 to +5); 1 / 3, p = 0.63 | -2 (-11 to +7); 2 / 3, p = 1.00 |
| None needed: something loaded or offered | -4 (-12 to +5); 1 / 3, p = 0.63 | -7 (-17 to +3); 1 / 5, p = 0.22 |
| Something injected | +1 (-3 to +5); 2 / 1, p = 1.00 | +1 (-3 to +5); 2 / 1, p = 1.00 |


## jev-1.16.0, gate 0.3; the control is C17's two stored runs

|  | n | Control, run 1 | Control, run 2 | A | B |
|---|---:|---:|---:|---:|---:|
| Useful skill loaded | 44 | 66% (29/44, 51–78%) | 64% (28/44, 49–76%) | 66% (29/44, 51–78%) | 59% (26/44, 44–72%) |
| same, unrated counted useful | 44 | 70% (31/44, 56–82%) | 64% (28/44, 49–76%) | 66% (29/44, 51–78%) | 59% (26/44, 44–72%) |
| Useful skill loaded or offered | 44 | 73% (32/44, 58–84%) | 73% (32/44, 58–84%) | 70% (31/44, 56–82%) | 70% (31/44, 56–82%) |
| same, unrated counted useful | 44 | 77% (34/44, 63–87%) | 77% (34/44, 63–87%) | 73% (32/44, 58–84%) | 70% (31/44, 56–82%) |
| None needed: something loaded | 55 | 18% (10/55, 10–30%) | 18% (10/55, 10–30%) | 18% (10/55, 10–30%) | 18% (10/55, 10–30%) |
| None needed: something loaded or offered | 55 | 24% (13/55, 14–36%) | 24% (13/55, 14–36%) | 20% (11/55, 12–32%) | 20% (11/55, 12–32%) |
| Something injected | 99 | 4% (4/99, 2–10%) | 2% (2/99, 1–7%) | 1% (1/99, 0–6%) | 2% (2/99, 1–7%) |
| Skills loaded: all / useful / unrated |  | 53 / 35 / 8 | 50 / 33 / 7 | 46 / 34 / 6 | 44 / 30 / 6 |
| Skills offered: all / useful / unrated |  | 75 / 30 / 40 | 78 / 31 / 42 | 44 / 23 / 18 | 48 / 26 / 19 |
| Same loaded set as the (first) control | 99 | 100% (99/99, 96–100%) | 95% (94/99, 89–98%) | 90% (89/99, 82–94%) | 83% (82/99, 74–89%) |

Paired with the control, in points: difference (95% interval); requests gained / lost, exact sign test.

|  | A against control run 1 | A against control run 2 | B against control run 1 | B against control run 2 |
|---|---:|---:|---:|---:|
| Useful skill loaded | 0 (-9 to +9); 1 / 1, p = 1.00 | +2 (-7 to +12); 2 / 1, p = 1.00 | -7 (-18 to +5); 1 / 4, p = 0.38 | -5 (-15 to +6); 1 / 3, p = 0.63 |
| same, unrated counted useful | -5 (-13 to +4); 0 / 2, p = 0.50 | +2 (-7 to +12); 2 / 1, p = 1.00 | -11 (-22 to -0); 0 / 5, p = 0.06 | -5 (-15 to +6); 1 / 3, p = 0.63 |
| Useful skill loaded or offered | -2 (-10 to +5); 0 / 1, p = 1.00 | -2 (-10 to +5); 0 / 1, p = 1.00 | -2 (-10 to +5); 0 / 1, p = 1.00 | -2 (-10 to +5); 0 / 1, p = 1.00 |
| same, unrated counted useful | -5 (-13 to +4); 0 / 2, p = 0.50 | -5 (-13 to +4); 0 / 2, p = 0.50 | -7 (-16 to +3); 0 / 3, p = 0.25 | -7 (-16 to +3); 0 / 3, p = 0.25 |
| None needed: something loaded | 0 (-7 to +7); 1 / 1, p = 1.00 | 0 (-7 to +7); 1 / 1, p = 1.00 | 0 (-7 to +7); 1 / 1, p = 1.00 | 0 (-7 to +7); 1 / 1, p = 1.00 |
| None needed: something loaded or offered | -4 (-10 to +3); 0 / 2, p = 0.50 | -4 (-12 to +5); 1 / 3, p = 0.63 | -4 (-12 to +5); 1 / 3, p = 0.63 | -4 (-12 to +5); 1 / 3, p = 0.63 |
| Something injected | -3 (-7 to +1); 0 / 3, p = 0.25 | -1 (-4 to +2); 0 / 1, p = 1.00 | -2 (-7 to +3); 1 / 3, p = 0.63 | 0 (-4 to +4); 1 / 1, p = 1.00 |


## How much an identical rerun moves

Stored 1.13.0 runs of the same setting, paired with today's control. The October runs still ranked manual-only skills. Each cell: requests; gained / lost.

|  | n | C17 | C1 | C13, 1 | C13, 2 | C13, 3 |
|---|---:|---:|---:|---:|---:|---:|
| Useful skill loaded | 44 | 30; 0 / 0 | 28; 0 / 2 | 30; 0 / 0 | 30; 0 / 0 | 30; 0 / 0 |
| same, unrated counted useful | 44 | 30; 0 / 0 | 28; 0 / 2 | 30; 0 / 0 | 30; 0 / 0 | 30; 0 / 0 |
| Useful skill loaded or offered | 44 | 35; 1 / 0 | 33; 1 / 2 | 35; 1 / 0 | 35; 1 / 0 | 36; 2 / 0 |
| same, unrated counted useful | 44 | 37; 1 / 1 | 34; 1 / 4 | 36; 1 / 2 | 36; 1 / 2 | 37; 1 / 1 |
| None needed: something loaded | 55 | 12; 0 / 1 | 13; 1 / 1 | 13; 1 / 1 | 14; 1 / 0 | 13; 1 / 1 |
| None needed: something loaded or offered | 55 | 24; 1 / 1 | 25; 1 / 0 | 25; 1 / 0 | 23; 0 / 1 | 23; 0 / 1 |
| Something injected | 99 | 4; 0 / 1 | 6; 1 / 0 | 7; 2 / 0 | 6; 1 / 0 | 7; 2 / 0 |

Today's control: 30, 30, 34, 37, 13, 24, 5.

## Decision (METHOD.md)

- A: useful loads 1 and 1 (holds); useful loaded or offered -1 and -2 (holds); needless loads -2 (holds); tokens -54% (holds) → **passes**
- B: useful loads 0 and 0 (holds); useful loaded or offered 0 and -2 (holds); needless loads -1 (holds); tokens -58% (holds) → **passes**
- Proposed for confirmation: **A**
- 1.16.0, A: useful loads against the lower stored run +1
- 1.16.0, B: useful loads against the lower stored run -2

## Requests that change on 1.13.0

- A, useful load gained: c1-media-08; control [], A [elevenlabs-music]
- A, useful load or offer lost: c1-web-22; control [collect-user-input], A [collect-user-input]
- B, useful load or offer lost: c1-web-22; control [collect-user-input], B [collect-user-input]
- B, useful load or offer gained: c1-devops-11; control [], B []

## Not an arm: no close request when the wide one favours "no skill needed"

Replayed on the paid rows. Needs a small rule in code. Tokens are the arm's own, less its skipped close requests.

|  | `no_skill_needed` at least | Skipped | Useful load or offer lost | Needless load or offer removed | Tokens per prompt |
|---|---:|---:|---:|---:|---:|
| 1.13.0 control | 0.5 | 28% (28/99, 20–38%) | 0 | 5 | 25520 |
| 1.13.0 control | 0.8 | 20% (20/99, 13–29%) | 0 | 2 | 26252 |
| 1.13.0 A | 0.5 | 29% (29/99, 21–39%) | 0 | 2 | 11547 |
| 1.13.0 A | 0.8 | 21% (21/99, 14–30%) | 0 | 1 | 11914 |
| 1.13.0 B | 0.5 | 30% (30/99, 22–40%) | 0 | 2 | 10402 |
| 1.13.0 B | 0.8 | 22% (22/99, 15–31%) | 0 | 0 | 10773 |
| 1.16.0 A | 0.5 | 35% (35/99, 27–45%) | 0 | 1 | 11246 |
| 1.16.0 A | 0.8 | 24% (24/99, 17–34%) | 0 | 0 | 11774 |
| 1.16.0 B | 0.5 | 32% (32/99, 24–42%) | 0 | 0 | 10293 |
| 1.16.0 B | 0.8 | 27% (27/99, 19–37%) | 0 | 0 | 10523 |


## Spend

- jev-1.13.0: 594 requests, 5230561 input tokens, $0.2197; without a usage report: 0
- jev-1.16.0: 396 requests, 2454103 input tokens, $0.0515; without a usage report: 0
