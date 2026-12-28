# C5: other local searches (2026-12-28)

What [reach.ts](reach.ts) counts, at no cost: on how many requests **at least one** skill that the judge called useful is within the first so many of the local search. It says nothing about the other useful ones. "Opening" is the beginning of a skill's instructions, added to its description.
The sets are C1's two splits and both forms of C23's requests, which hold dev and test requests together.

**To be replaced:** the tables are from the first run of an earlier form of the script, which kept no counts per request. The script here has not run yet; it checks the library and stores them.

656 skills. Requests with a useful skill within the first 100 / 200 / 254 / 400 / 508.

C1 dev: 40 of 44 that need a skill

| Local search | 100 | 200 | 254 | 400 | 508 |
|---|---:|---:|---:|---:|---:|
| today | 38 | 39 | 39 | 40 | 40 |
| keywords | 36 | 37 | 39 | 40 | 40 |
| meaning | 34 | 38 | 39 | 40 | 40 |
| meaning + opening | 34 | 37 | 40 | 40 | 40 |
| keywords, meaning + opening | 39 | 39 | 40 | 40 | 40 |
| both + opening | 36 | 40 | 40 | 40 | 40 |
| all four | 38 | 40 | 40 | 40 | 40 |

C1 test: 77 of 84 that need a skill

| Local search | 100 | 200 | 254 | 400 | 508 |
|---|---:|---:|---:|---:|---:|
| today | 70 | 72 | 72 | 75 | 77 |
| keywords | 66 | 71 | 71 | 74 | 74 |
| meaning | 64 | 71 | 72 | 76 | 77 |
| meaning + opening | 68 | 70 | 73 | 77 | 77 |
| keywords, meaning + opening | 70 | 73 | 73 | 74 | 77 |
| both + opening | 71 | 74 | 76 | 77 | 77 |
| all four | 68 | 73 | 73 | 77 | 77 |

C23 short: 60 of 63 that need a skill

| Local search | 100 | 200 | 254 | 400 | 508 |
|---|---:|---:|---:|---:|---:|
| today | 44 | 51 | 53 | 56 | 57 |
| keywords | 44 | 48 | 50 | 50 | 50 |
| meaning | 40 | 50 | 52 | 56 | 57 |
| meaning + opening | 41 | 46 | 49 | 56 | 58 |
| keywords, meaning + opening | 45 | 51 | 52 | 56 | 59 |
| both + opening | 46 | 50 | 53 | 56 | 58 |
| all four | 47 | 51 | 52 | 56 | 58 |

C23 full: 30 of 30 that need a skill

| Local search | 100 | 200 | 254 | 400 | 508 |
|---|---:|---:|---:|---:|---:|
| today | 23 | 26 | 28 | 29 | 30 |
| keywords | 22 | 25 | 26 | 27 | 28 |
| meaning | 24 | 28 | 29 | 30 | 30 |
| meaning + opening | 23 | 25 | 26 | 30 | 30 |
| keywords, meaning + opening | 23 | 25 | 27 | 28 | 29 |
| both + opening | 23 | 25 | 27 | 29 | 30 |
| all four | 23 | 26 | 26 | 29 | 30 |

At 200, today's search is at most 2 requests behind the best other one on each set, and no other is ahead on all four. Within 508 of the 656, nearly every request has one, except with keywords alone.
