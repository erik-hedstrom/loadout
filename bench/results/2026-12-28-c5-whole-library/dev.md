# C5, first look on old requests (2026-12-28)

What `dev.ts --score` prints for 123 of C23's short requests: the 63 that need a skill and 60 that need none, by hash. "Useful" is what the blind judge named. Nobody rated the newly shown skills, so useful counts are lower bounds.
77 of the 123 are in the test split, which [METHOD.md](METHOD.md#what-is-tested) says more about.

| Asked about | Nothing shown when "no skill needed" is above | Useful skill shown, needed | Useful one among the 8 compared | Something shown, none needed | Skills shown | Jev tokens per prompt |
|---|---|---|---|---|---:|---:|
| 200 skills | – | 36 of 63 | 50 of 63 | 22 of 60 | 157 | 27,124 |
| 200 skills | 0.7 | 36 of 63 | 50 of 63 | 18 of 60 | 151 | 27,124 |
| 200 skills | 0.5 | 36 of 63 | 50 of 63 | 15 of 60 | 146 | 27,124 |
| 200 skills | 0.3 | 36 of 63 | 50 of 63 | 12 of 60 | 139 | 27,124 |
| all, 300 characters | – | 41 of 63 | 56 of 63 | 26 of 60 | 222 | 66,837 |
| all, 300 characters | 0.7 | 41 of 63 | 56 of 63 | 25 of 60 | 221 | 66,837 |
| all, 300 characters | 0.5 | 41 of 63 | 56 of 63 | 22 of 60 | 213 | 66,837 |
| all, 300 characters | 0.3 | 41 of 63 | 56 of 63 | 16 of 60 | 200 | 66,837 |
| all, 120 characters after the first 200 | – | 42 of 63 | 56 of 63 | 26 of 60 | 221 | 53,279 |
| all, 120 characters after the first 200 | 0.7 | 42 of 63 | 56 of 63 | 24 of 60 | 219 | 53,279 |
| all, 120 characters after the first 200 | 0.5 | 42 of 63 | 56 of 63 | 21 of 60 | 211 | 53,279 |
| all, 120 characters after the first 200 | 0.3 | 42 of 63 | 56 of 63 | 15 of 60 | 197 | 53,279 |

Time of the wide step, median: 396 ms for the first request, 397 ms until the last of the four has answered. Seven ran at once here.

Whole library with the limit of 0.5, against today: both / only the new one / only today's / neither. Useful: 36 / 6 / 0 / 21. Needless: 17 / 4 / 5 / 34.
The same by the split of AGENTS.md, useful and needless: dev 13 / 0 / 0 / 11 and 5 / 2 / 3 / 12, test 23 / 6 / 0 / 10 and 12 / 2 / 2 / 22.

Jev rounds to two decimals. With every "no skill needed" half a step higher and every skill half a step lower, the merged one crosses 0.5 upwards on 3 of the 123 requests; the other way round, downwards on 2. A check of sensitivity, not a bound.

| Chance to pass, 20,000 simulated studies | At these rates | If less good |
|---|---|---|
| Useful, 180 requests | 90%, with one loss added | 40%, one gain fewer and two losses |
| Needless, 250 requests | 78% | 50%, with one more gained |
