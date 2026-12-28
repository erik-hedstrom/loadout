# C5 scores, 2026-12-28

What `study.ts score` printed. The marks are explained in [METHOD.md](METHOD.md#marks). The judge was asked for every rating once and gave them all.

| Requests | Arm | Useful skill shown, needed | Useful skill loaded | Essential | Something shown, none needed | Skills shown: loaded + offered | Helpful / misleading | Prompts misled | Instructions injected (helpful) | Jev per prompt |
|---|---|---|---:|---|---|---:|---|---:|---:|---:|
| all | today | 88 of 180 | 72 | 13 of 17 | 70 of 250 | 377: 145 + 232 | 159 / 55 | 47 | 27 (23) | 27,096 tokens, $0.00114 |
| all | whole library, limit 0.5 | 117 of 180 | 85 | 16 of 17 | 87 of 250 | 625: 182 + 443 | 242 / 81 | 65 | 28 (25) | 53,397 tokens, $0.00224 |
| all | whole library, no limit | 119 of 180 | 87 | 16 of 17 | 95 of 250 | 638: 185 + 453 | 245 / 87 | 71 | 28 (25) | 53,397 tokens, $0.00224 |
| all | today, limit 0.5 | 84 of 180 | 69 | 13 of 17 | 56 of 250 | 353: 138 + 215 | 153 / 48 | 40 | 27 (23) | 27,096 tokens, $0.00114 |
| written for C5 | today | 79 of 162 | 64 | 12 of 16 | 45 of 148 | 303: 116 + 187 | 136 / 44 | 38 | 25 (22) | 27,060 tokens, $0.00114 |
| written for C5 | whole library, limit 0.5 | 108 of 162 | 77 | 15 of 16 | 59 of 148 | 503: 144 + 359 | 205 / 67 | 54 | 26 (24) | 53,367 tokens, $0.00224 |
| written for C5 | whole library, no limit | 110 of 162 | 79 | 15 of 16 | 62 of 148 | 510: 147 + 363 | 208 / 69 | 56 | 26 (24) | 53,367 tokens, $0.00224 |
| written for C5 | today, limit 0.5 | 75 of 162 | 61 | 12 of 16 | 38 of 148 | 288: 110 + 178 | 130 / 39 | 33 | 25 (22) | 27,060 tokens, $0.00114 |
| C27's unused | today | 9 of 18 | 8 | 1 of 1 | 25 of 102 | 74: 29 + 45 | 23 / 11 | 9 | 2 (1) | 27,189 tokens, $0.00114 |
| C27's unused | whole library, limit 0.5 | 9 of 18 | 8 | 1 of 1 | 28 of 102 | 122: 38 + 84 | 37 / 14 | 11 | 2 (1) | 53,473 tokens, $0.00225 |
| C27's unused | whole library, no limit | 9 of 18 | 8 | 1 of 1 | 33 of 102 | 128: 38 + 90 | 37 / 18 | 15 | 2 (1) | 53,473 tokens, $0.00225 |
| C27's unused | today, limit 0.5 | 9 of 18 | 8 | 1 of 1 | 18 of 102 | 65: 28 + 37 | 23 / 9 | 7 | 2 (1) | 27,189 tokens, $0.00114 |

whole library, limit 0.5, against today:

| | Gained | Lost | Points (95%) | p | |
|---|---:|---:|---|---:|---|
| 1. useful skill shown | 32 | 3 | 16.1 (10.0 to 21.9) | 0.000 | pass |
| 2. something shown, none needed | 28 | 11 | 6.8 (2.0 to 11.6) | 0.009 | FAIL |
| veto: essential | 3 | 0 | 17.6 (-1.7 to 39.6) | 0.250 | pass |
| veto: misled | 32 | 14 | 4.2 (1.1 to 7.4) | 0.011 | FAIL |
| useful skill loaded | 20 | 7 | 7.2 (1.7 to 12.7) | 0.019 | information |

FAIL

Jev did not answer within the hook's limits (8 s, no retry), so nothing is shown: today 0, whole library 0. Answered about a part of the library only: 0. They are in the scores as they came. Calls that did not say what they cost, so they are missing from the tokens above: today 0, whole library 0.

Wide step, ms, median and 95th percentile: 369 and 714 for today's request, 403 and 970 for the slower of it and the further ones. An estimate: those were sent after it, so a delay from sending all at once would not show.
