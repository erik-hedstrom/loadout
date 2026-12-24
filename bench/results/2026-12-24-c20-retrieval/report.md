# Jev against plain retrieval

Contender, chosen on dev: **embeddings**.

| Arm | Cutoff, best skill | Cutoff, next two | Dev: listed blind, loaded when needed |
|---|---:|---:|---|
| fusion-cosine | 0.701036 | 0.677748 | 23% (10/44, 13–37%) |
| embeddings | 0.715887 | 0.696921 | 25% (11/44, 15–39%) |
| bm25 | 31.0446 | 27.2912 | 23% (10/44, 13–37%) |
| fusion-bm25 | 25.2559 | 23.3481 | 25% (11/44, 15–39%) |
| Jev | | | 68% (30/44, 53–80%) |

## dev

| Arm | Useful loaded: listed blind | known useful | unrated useful too | Quiet when none needed | Loads: useful / neutral / misleading / unrated |
|---|---|---|---|---|---|
| Jev | 68% (30/44, 53–80%) | 68% (30/44, 53–80%) | 68% (30/44, 53–80%) | 78% (43/55, 66–87%) | 46 / 16 / 1 / 2 of 65 |
| fusion-cosine | 23% (10/44, 13–37%) | 23% (10/44, 13–37%) | 41% (18/44, 28–56%) | 78% (43/55, 66–87%) | 10 / 1 / 0 / 54 of 65 |
| embeddings | 25% (11/44, 15–39%) | 25% (11/44, 15–39%) | 36% (16/44, 24–51%) | 78% (43/55, 66–87%) | 12 / 0 / 0 / 53 of 65 |
| bm25 | 23% (10/44, 13–37%) | 23% (10/44, 13–37%) | 48% (21/44, 34–62%) | 78% (43/55, 66–87%) | 10 / 0 / 0 / 55 of 65 |
| fusion-bm25 | 25% (11/44, 15–39%) | 25% (11/44, 15–39%) | 50% (22/44, 36–64%) | 78% (43/55, 66–87%) | 12 / 0 / 0 / 53 of 65 |

Jev minus retrieval in points, paired per request.

| | Useful loaded, unrated against Jev | unrated for Jev | Verdict | Listed blind | Quiet when none needed | Verdict |
|---|---|---|---|---|---|---|
| Jev against fusion-cosine | +27 (+9 to +44), 15 for Jev, 3 against, p = 0.008 | +45 (+28 to +59), 20 for Jev, 0 against, p = 0.000 | Jev better | +45 (+28 to +59), 20 for Jev, 0 against, p = 0.000 | 0 (-15 to +15), 8 for Jev, 8 against, p = 1.000 | not shown |
| Jev against embeddings | +32 (+12 to +48), 17 for Jev, 3 against, p = 0.003 | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | Jev better | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | 0 (-13 to +13), 6 for Jev, 6 against, p = 1.000 | not shown |
| Jev against bm25 | +20 (-0 to +39), 15 for Jev, 6 against, p = 0.078 | +45 (+27 to +60), 21 for Jev, 1 against, p = 0.000 | not shown | +45 (+27 to +60), 21 for Jev, 1 against, p = 0.000 | 0 (-15 to +15), 8 for Jev, 8 against, p = 1.000 | not shown |
| Jev against fusion-bm25 | +18 (+0 to +35), 12 for Jev, 4 against, p = 0.077 | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | not shown | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | 0 (-15 to +15), 8 for Jev, 8 against, p = 1.000 | not shown |
| earlier Jev sweep 1 against embeddings | +27 (+7 to +46), 17 for Jev, 5 against, p = 0.017 | +39 (+20 to +54), 19 for Jev, 2 against, p = 0.000 | Jev better | +36 (+18 to +52), 18 for Jev, 2 against, p = 0.000 | -2 (-15 to +12), 6 for Jev, 7 against, p = 1.000 | not shown |
| earlier Jev sweep 2 against embeddings | +32 (+12 to +48), 17 for Jev, 3 against, p = 0.003 | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | Jev better | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | -2 (-15 to +12), 6 for Jev, 7 against, p = 1.000 | not shown |
| earlier Jev sweep 3 against embeddings | +32 (+12 to +48), 17 for Jev, 3 against, p = 0.003 | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | Jev better | +39 (+21 to +53), 18 for Jev, 1 against, p = 0.000 | -4 (-17 to +10), 6 for Jev, 8 against, p = 0.791 | not shown |
| earlier Jev sweep 4 against embeddings | +32 (+12 to +48), 17 for Jev, 3 against, p = 0.003 | +43 (+25 to +58), 20 for Jev, 1 against, p = 0.000 | Jev better | +41 (+23 to +56), 19 for Jev, 1 against, p = 0.000 | -2 (-15 to +12), 6 for Jev, 7 against, p = 1.000 | not shown |

No cutoff: the ranking alone against the blind lists, and how well the score that opens the gate separates requests that need a skill.

| Arm | Best skill is listed | One of the best three is | AUC, needed against none |
|---|---|---|---:|
| Jev | 70% (31/44, 56–82%) | 89% (39/44, 76–95%) | 0.71 |
| fusion-cosine | 30% (13/44, 18–44%) | 39% (17/44, 26–53%) | 0.67 |
| embeddings | 27% (12/44, 16–42%) | 41% (18/44, 28–56%) | 0.68 |
| bm25 | 27% (12/44, 16–42%) | 34% (15/44, 22–49%) | 0.69 |
| fusion-bm25 | 30% (13/44, 18–44%) | 39% (17/44, 26–53%) | 0.69 |

Best skill listed, Jev against embeddings: +43 (+26 to +57), 19 for Jev, 0 against, p = 0.000.

## test

| Arm | Useful loaded: listed blind | known useful | unrated useful too | Quiet when none needed | Loads: useful / neutral / misleading / unrated |
|---|---|---|---|---|---|
| Jev | 69% (58/84, 59–78%) | 71% (60/84, 61–80%) | 74% (62/84, 64–82%) | 76% (89/117, 68–83%) | 78 / 29 / 2 / 6 of 115 |
| fusion-cosine | 20% (17/84, 13–30%) | 20% (17/84, 13–30%) | 33% (28/84, 24–44%) | 85% (100/117, 78–91%) | 22 / 0 / 1 / 76 of 99 |
| embeddings | 19% (16/84, 12–29%) | 19% (16/84, 12–29%) | 35% (29/84, 25–45%) | 83% (97/117, 75–89%) | 19 / 2 / 1 / 91 of 113 |
| bm25 | 20% (17/84, 13–30%) | 21% (18/84, 14–31%) | 42% (35/84, 32–52%) | 84% (98/117, 76–89%) | 19 / 1 / 0 / 94 of 114 |
| fusion-bm25 | 26% (22/84, 18–36%) | 25% (21/84, 17–35%) | 45% (38/84, 35–56%) | 77% (90/117, 69–84%) | 25 / 3 / 4 / 100 of 132 |

Jev minus retrieval in points, paired per request.

| | Useful loaded, unrated against Jev | unrated for Jev | Verdict | Listed blind | Quiet when none needed | Verdict |
|---|---|---|---|---|---|---|
| Jev against fusion-cosine | +38 (+24 to +51), 39 for Jev, 7 against, p = 0.000 | +54 (+41 to +64), 46 for Jev, 1 against, p = 0.000 | Jev better | +49 (+36 to +60), 43 for Jev, 2 against, p = 0.000 | -9 (-18 to -0), 9 for Jev, 20 against, p = 0.061 | not shown |
| Jev against embeddings | +37 (+21 to +51), 42 for Jev, 11 against, p = 0.000 | +55 (+42 to +65), 48 for Jev, 2 against, p = 0.000 | Jev better | +50 (+36 to +61), 45 for Jev, 3 against, p = 0.000 | -7 (-16 to +3), 12 for Jev, 20 against, p = 0.215 | not shown |
| Jev against bm25 | +30 (+15 to +43), 34 for Jev, 9 against, p = 0.000 | +52 (+39 to +63), 46 for Jev, 2 against, p = 0.000 | Jev better | +49 (+36 to +60), 43 for Jev, 2 against, p = 0.000 | -8 (-16 to +1), 9 for Jev, 18 against, p = 0.122 | not shown |
| Jev against fusion-bm25 | +26 (+13 to +38), 28 for Jev, 6 against, p = 0.000 | +49 (+36 to +60), 43 for Jev, 2 against, p = 0.000 | Jev better | +43 (+30 to +54), 38 for Jev, 2 against, p = 0.000 | -1 (-11 to +9), 16 for Jev, 17 against, p = 1.000 | not shown |
| earlier Jev sweep 1 against embeddings | +38 (+22 to +52), 42 for Jev, 10 against, p = 0.000 | +54 (+40 to +64), 47 for Jev, 2 against, p = 0.000 | Jev better | +51 (+38 to +62), 45 for Jev, 2 against, p = 0.000 | -9 (-19 to +0), 11 for Jev, 22 against, p = 0.080 | not shown |
| earlier Jev sweep 2 against embeddings | +36 (+20 to +50), 41 for Jev, 11 against, p = 0.000 | +54 (+40 to +64), 47 for Jev, 2 against, p = 0.000 | Jev better | +49 (+35 to +60), 44 for Jev, 3 against, p = 0.000 | -8 (-17 to +2), 12 for Jev, 21 against, p = 0.163 | not shown |
| earlier Jev sweep 3 against embeddings | +36 (+20 to +50), 41 for Jev, 11 against, p = 0.000 | +51 (+38 to +62), 46 for Jev, 3 against, p = 0.000 | Jev better | +49 (+35 to +60), 44 for Jev, 3 against, p = 0.000 | -8 (-17 to +2), 11 for Jev, 20 against, p = 0.150 | not shown |
| earlier Jev sweep 4 against embeddings | +36 (+20 to +50), 41 for Jev, 11 against, p = 0.000 | +51 (+38 to +62), 46 for Jev, 3 against, p = 0.000 | Jev better | +49 (+35 to +60), 44 for Jev, 3 against, p = 0.000 | -8 (-17 to +2), 11 for Jev, 20 against, p = 0.150 | not shown |

No cutoff: the ranking alone against the blind lists, and how well the score that opens the gate separates requests that need a skill.

| Arm | Best skill is listed | One of the best three is | AUC, needed against none |
|---|---|---|---:|
| Jev | 79% (66/84, 69–86%) | 87% (73/84, 78–93%) | 0.79 |
| fusion-cosine | 30% (25/84, 21–40%) | 40% (34/84, 31–51%) | 0.70 |
| embeddings | 25% (21/84, 17–35%) | 38% (32/84, 28–49%) | 0.71 |
| bm25 | 23% (19/84, 15–33%) | 36% (30/84, 26–46%) | 0.72 |
| fusion-bm25 | 30% (25/84, 21–40%) | 40% (34/84, 31–51%) | 0.71 |

Best skill listed, Jev against embeddings: +54 (+41 to +64), 46 for Jev, 1 against, p = 0.000.

Unrated on test, Jev and embeddings together: 97 pairs on 46 requests (unrated-test.jsonl).
