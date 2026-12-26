# F7 offline: C1 dev, stored answers, no Jev calls

99 requests, 44 need a skill (blind judge). Library: 1262 skills, 1231 without manual-only.
Check of the recomputed order: skills Jev reread that are outside the recomputed 200, per stored run: 0/792, 0/792, 0/792, 0/792, 0/792, 0/792, 0/792.

## 1. Where the tokens go

Measured (usage reported by the API, C17's jev-1.13.0 run): wide 19238 tokens (18434 to 20693), close 8858 (7621 to 11471), together 28097.
The rows below are ESTIMATES: characters of the rebuilt JSON body, turned into tokens at the request's own mean ratio (wide 3.66, close 4.00 characters per token). TypeSafe publishes no tokenizer.

| Part | Estimated tokens |
|---|---:|
| Wide: 200 candidates | 18463 |
| of which per candidate | 92.3 |
| of which the `trust` label, all 200 | 1256 |
| Wide: instructions of `pick` and the no-skill option | 160 |
| Wide: `model_tier` question (the hook does not use its answer) | 265 |
| Wide: two need questions | 103 |
| Wide: prompt and repository | 227 |
| Close: prompt and repository, again | 208 |
| Close: 8 skills, each text once | 2375 |
| Close: the same texts again, in the fit and specific questions | 4750 |
| Close: questions, fit levels, no-skill option | 1526 |

Candidate descriptions: median 462 characters; 76% are longer than the 300 the wide request shows.

| Description clipped at | Estimated wide tokens saved | Share of the wide request |
|---|---:|---:|
| 250 | 2192 | 11% |
| 200 | 4659 | 24% |
| 150 | 7271 | 38% |
| 100 | 9960 | 52% |

What a shorter description loses cannot be read from the stored answers: Jev never saw the shorter text.

## 2. Retrieval rank of the skills that matter

Share of request-skill pairs whose skill sits below the cut, so could not be found (95% Wilson interval; pairs of one request are not independent, so the intervals are too narrow).

| Pairs | n | Median rank | lost at 25 | lost at 40 | lost at 60 | lost at 80 | lost at 100 | lost at 150 | lost at 200 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Blind judge: useful | 108 | 36 | 54% (58/108, 44–63%) | 49% (53/108, 40–58%) | 37% (40/108, 29–46%) | 33% (36/108, 25–43%) | 31% (34/108, 23–41%) | 28% (30/108, 20–37%) | 21% (23/108, 15–30%) |
| 1.13.0 (C17): loaded, useful | 46 | 15.5 | 43% (20/46, 30–58%) | 33% (15/46, 21–47%) | 11% (5/46, 5–23%) | 7% (3/46, 2–18%) | 4% (2/46, 1–15%) | 2% (1/46, 0–11%) | 0% (0/46, 0–8%) |
| 1.13.0 (C17): loaded, all | 65 | 16 | 45% (29/65, 33–57%) | 37% (24/65, 26–49%) | 20% (13/65, 12–31%) | 14% (9/65, 7–24%) | 9% (6/65, 4–19%) | 5% (3/65, 2–13%) | 0% (0/65, 0–6%) |
| 1.13.0 (C17): offered, useful | 26 | 11 | 35% (9/26, 19–54%) | 27% (7/26, 14–46%) | 15% (4/26, 6–34%) | 8% (2/26, 2–24%) | 8% (2/26, 2–24%) | 8% (2/26, 2–24%) | 0% (0/26, 0–13%) |
| 1.13.0 (C17): offered, all | 128 | 34.5 | 58% (74/128, 49–66%) | 45% (57/128, 36–53%) | 35% (45/128, 27–44%) | 28% (36/128, 21–36%) | 25% (32/128, 18–33%) | 14% (18/128, 9–21%) | 0% (0/128, 0–3%) |
| 1.13.0 (C17): injected | 4 | 4 | 25% (1/4, 5–70%) | 25% (1/4, 5–70%) | 0% (0/4, 0–49%) | 0% (0/4, 0–49%) | 0% (0/4, 0–49%) | 0% (0/4, 0–49%) | 0% (0/4, 0–49%) |

Requests that need a skill and got a useful one, and would have none left of those the run loaded (Wilson). An upper bound on what survives is all this gives: Jev answers over the set it is shown.

| Run | Requests | lost at 25 | lost at 40 | lost at 60 | lost at 80 | lost at 100 | lost at 150 | lost at 200 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1.13.0 2026-10-08T13-13, useful load | 28 | 32% (9/28, 18–51%) | 21% (6/28, 10–40%) | 7% (2/28, 2–23%) | 0% (0/28, 0–12%) | 0% (0/28, 0–12%) | 0% (0/28, 0–12%) | 0% (0/28, 0–12%) |
| 1.13.0 2026-10-16T17-54, useful load | 30 | 33% (10/30, 19–51%) | 23% (7/30, 12–41%) | 10% (3/30, 3–26%) | 3% (1/30, 1–17%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) |
| 1.13.0 2026-10-16T18-15, useful load | 30 | 30% (9/30, 17–48%) | 20% (6/30, 10–37%) | 7% (2/30, 2–21%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) |
| 1.13.0 2026-10-16T18-22, useful load | 30 | 30% (9/30, 17–48%) | 20% (6/30, 10–37%) | 7% (2/30, 2–21%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) |
| 1.13.0 2026-12-24T11-57, useful load | 30 | 33% (10/30, 19–51%) | 23% (7/30, 12–41%) | 7% (2/30, 2–21%) | 3% (1/30, 1–17%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) | 0% (0/30, 0–11%) |
| 1.16.0 2026-12-24T11-54, useful load at gate 0.5 | 20 | 25% (5/20, 11–47%) | 20% (4/20, 8–42%) | 10% (2/20, 3–30%) | 5% (1/20, 1–24%) | 5% (1/20, 1–24%) | 5% (1/20, 1–24%) | 0% (0/20, 0–16%) |
| 1.16.0 2026-12-24T12-00, useful load at gate 0.5 | 20 | 20% (4/20, 8–42%) | 15% (3/20, 5–36%) | 10% (2/20, 3–30%) | 5% (1/20, 1–24%) | 5% (1/20, 1–24%) | 5% (1/20, 1–24%) | 0% (0/20, 0–16%) |
| 1.13.0 (C17), useful loaded or offered | 35 | 31% (11/35, 19–48%) | 23% (8/35, 12–39%) | 3% (1/35, 1–15%) | 3% (1/35, 1–15%) | 3% (1/35, 1–15%) | 3% (1/35, 1–15%) | 0% (0/35, 0–10%) |
| Blind judge: any useful skill | 44 | 36% (16/44, 24–51%) | 27% (12/44, 16–42%) | 14% (6/44, 6–27%) | 11% (5/44, 5–24%) | 9% (4/44, 4–21%) | 5% (2/44, 1–15%) | 5% (2/44, 1–15%) |


## 3. The close request: how many of the 8 reread skills matter

`decide()` replayed with only the first k wide picks. Shares are kept as answered, so they are a little low: with fewer options Jev would spread the same probability over fewer skills.
1.13.0 (C17), gate 0.5, 44 need a skill and 55 do not:

| Reread | Useful load | Useful load or offer | Needless load | Needless load or offer | Injections | Skills offered: all / useful | Skills reread, mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| first 8 | 30 | 35 | 12 | 24 | 4 | 128 / 26 | 8.0 |
| first 6 | 30 | 35 | 12 | 24 | 4 | 113 / 26 | 6.0 |
| first 5 | 30 | 35 | 12 | 24 | 4 | 105 / 24 | 5.0 |
| first 4 | 30 | 35 | 12 | 24 | 4 | 86 / 21 | 4.0 |
| first 3 | 30 | 35 | 12 | 24 | 4 | 70 / 19 | 3.0 |
| first 2 | 29 | 35 | 12 | 24 | 4 | 44 / 13 | 2.0 |
| first 1 | 26 | 32 | 12 | 19 | 4 | 16 / 6 | 1.0 |
| wide pick ≥ 0.01 | 30 | 35 | 12 | 24 | 4 | 124 / 25 | 5.5 |
| wide pick ≥ 0.02 | 30 | 35 | 12 | 23 | 4 | 106 / 22 | 4.5 |
| wide pick ≥ 0.05 | 30 | 35 | 12 | 22 | 4 | 75 / 20 | 2.5 |

1.16.0 run 1, gate 0.3, 44 need a skill and 55 do not:

| Reread | Useful load | Useful load or offer | Needless load | Needless load or offer | Injections | Skills offered: all / useful | Skills reread, mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| first 8 | 29 | 32 | 10 | 13 | 4 | 75 / 30 | 8.0 |
| first 6 | 29 | 32 | 10 | 13 | 4 | 72 / 30 | 6.0 |
| first 5 | 29 | 32 | 10 | 13 | 4 | 66 / 28 | 5.0 |
| first 4 | 29 | 32 | 10 | 13 | 4 | 55 / 26 | 4.0 |
| first 3 | 28 | 32 | 10 | 12 | 4 | 44 / 21 | 3.0 |
| first 2 | 28 | 32 | 10 | 12 | 4 | 25 / 15 | 2.0 |
| first 1 | 23 | 29 | 9 | 10 | 4 | 7 / 6 | 1.0 |
| wide pick ≥ 0.01 | 29 | 32 | 10 | 13 | 4 | 73 / 30 | 4.4 |
| wide pick ≥ 0.02 | 29 | 32 | 10 | 13 | 4 | 63 / 29 | 3.2 |
| wide pick ≥ 0.05 | 29 | 32 | 10 | 12 | 4 | 39 / 25 | 2.1 |

1.16.0 run 2, gate 0.3, 44 need a skill and 55 do not:

| Reread | Useful load | Useful load or offer | Needless load | Needless load or offer | Injections | Skills offered: all / useful | Skills reread, mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| first 8 | 28 | 32 | 10 | 13 | 2 | 78 / 31 | 8.0 |
| first 6 | 28 | 32 | 10 | 13 | 2 | 72 / 30 | 6.0 |
| first 5 | 28 | 32 | 10 | 13 | 2 | 66 / 29 | 5.0 |
| first 4 | 28 | 32 | 10 | 13 | 2 | 58 / 28 | 4.0 |
| first 3 | 28 | 32 | 10 | 12 | 2 | 46 / 23 | 3.0 |
| first 2 | 27 | 32 | 10 | 12 | 2 | 28 / 16 | 2.0 |
| first 1 | 23 | 28 | 8 | 10 | 2 | 8 / 5 | 1.0 |
| wide pick ≥ 0.01 | 28 | 32 | 10 | 13 | 2 | 75 / 31 | 4.4 |
| wide pick ≥ 0.02 | 28 | 32 | 10 | 13 | 2 | 61 / 29 | 3.1 |
| wide pick ≥ 0.05 | 28 | 32 | 10 | 12 | 2 | 41 / 25 | 2.1 |


## 4. Requests that could be skipped

Leaving out the close request when the wide answer already says no. "Certain": the need score stays below the gate even with specificity 1, so nothing can change.

| Version | Rule | Requests skipped | of which need a skill | had a useful load or offer | showed something |
|---|---:|---:|---:|---:|---:|
| 1.13.0 (C17), gate 0.5 | certain | 2% (2/99, 1–7%) | 2 | 0 | 0 |
| 1.13.0 (C17), gate 0.5 | wide `no_skill_needed` ≥ 0.5 | 29% (29/99, 21–39%) | 0 | 0 | 4 |
| 1.13.0 (C17), gate 0.5 | wide `no_skill_needed` ≥ 0.8 | 20% (20/99, 13–29%) | 0 | 0 | 2 |
| 1.13.0 (C17), gate 0.5 | wide `no_skill_needed` ≥ 0.9 | 13% (13/99, 8–21%) | 0 | 0 | 1 |
| 1.16.0 run 1, gate 0.3 | certain | 0% (0/99, 0–4%) | 0 | 0 | 0 |
| 1.16.0 run 1, gate 0.3 | wide `no_skill_needed` ≥ 0.5 | 29% (29/99, 21–39%) | 0 | 0 | 0 |
| 1.16.0 run 1, gate 0.3 | wide `no_skill_needed` ≥ 0.8 | 23% (23/99, 16–32%) | 0 | 0 | 0 |
| 1.16.0 run 1, gate 0.3 | wide `no_skill_needed` ≥ 0.9 | 20% (20/99, 13–29%) | 0 | 0 | 0 |
| 1.16.0 run 2, gate 0.3 | certain | 0% (0/99, 0–4%) | 0 | 0 | 0 |
| 1.16.0 run 2, gate 0.3 | wide `no_skill_needed` ≥ 0.5 | 30% (30/99, 22–40%) | 0 | 0 | 1 |
| 1.16.0 run 2, gate 0.3 | wide `no_skill_needed` ≥ 0.8 | 24% (24/99, 17–34%) | 0 | 0 | 0 |
| 1.16.0 run 2, gate 0.3 | wide `no_skill_needed` ≥ 0.9 | 20% (20/99, 13–29%) | 0 | 0 | 0 |

Before any Jev request:

- Shorter than three words, which the hook already skips: 0 of 99.
- Pairs of requests with a word overlap (Jaccard) of 0.8 or more: 0. C1 has no sessions, so repeats within one are not shown.
- Skipping below a cutoff on the best embedding similarity, chosen in hindsight: 21 skipped with 0 useful loads lost (20 of them need nothing); 22 skipped with 1 useful loads lost (20 of them need nothing); 23 skipped with 2 useful loads lost (20 of them need nothing).
- Skipping below a cutoff on the best BM25 score, chosen in hindsight: 12 skipped with 0 useful loads lost (11 of them need nothing); 14 skipped with 1 useful loads lost (11 of them need nothing); 20 skipped with 2 useful loads lost (15 of them need nothing).

## 5. Ranks with repository signals in the query

C1 was routed with an empty repository, but the hook adds top-level file names, dependencies and languages to the keyword query. The three below are made up for this check. Same pairs as in section 2; `none` repeats it.

| Repository | Requests with | n | lost at 25 | lost at 40 | lost at 60 | lost at 80 | lost at 100 | lost at 150 | lost at 200 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| none | useful load, C17 | 30 | 10 | 7 | 2 | 1 | 0 | 0 | 0 |
| none | any skill the judge listed | 44 | 16 | 12 | 6 | 5 | 4 | 2 | 2 |
| web app | useful load, C17 | 30 | 10 | 8 | 2 | 1 | 1 | 0 | 0 |
| web app | any skill the judge listed | 44 | 15 | 13 | 7 | 6 | 4 | 4 | 3 |
| python service | useful load, C17 | 30 | 8 | 1 | 1 | 0 | 0 | 0 | 0 |
| python service | any skill the judge listed | 44 | 13 | 8 | 5 | 4 | 4 | 2 | 2 |
| mixed monorepo | useful load, C17 | 30 | 10 | 6 | 3 | 0 | 0 | 0 | 0 |
| mixed monorepo | any skill the judge listed | 44 | 17 | 13 | 10 | 7 | 6 | 5 | 3 |


## 6. Without embeddings, and in smaller libraries (added after the paid runs)

Requests whose useful skill, loaded by a stored 1.13.0 run (C17), would sit below the cut. Without embeddings, keywords rank alone and a skill that shares no word with the request is not a candidate at all, unless the library is no larger than the cut.
30 requests. A smaller library is the request's useful skills plus random others, 20 draws each.

| Skills in the library | Embeddings | lost at 25 | lost at 40 | lost at 60 | lost at 80 | lost at 100 | lost at 150 | lost at 200 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1231 | yes | 33% | 23% | 7% | 3% | 0% | 0% | 0% |
| 1231 | no | 37% | 30% | 27% | 20% | 20% | 17% | 13% |
| 600 | yes | 18% | 4% | 0% | 0% | 0% | 0% | 0% |
| 600 | no | 30% | 23% | 18% | 15% | 13% | 13% | 8% |
| 200 | yes | 4% | 3% | 0% | 0% | 0% | 0% | 0% |
| 200 | no | 16% | 13% | 11% | 6% | 3% | 3% | 0% |
| 120 | yes | 3% | 3% | 0% | 0% | 0% | 0% | 0% |
| 120 | no | 13% | 7% | 4% | 3% | 3% | 0% | 0% |

