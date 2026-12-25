
## Dev, Haiku 5.5: 24 prompts (18 need a skill); invalid runs: none

| | today | load | both |
|---|---:|---:|---:|
| Useful skill in context, when needed | 12 of 18 | 13 of 18 | 11 of 18 |
| ...sensitivity: opened, or injected within the host cap | 12 of 18 | 13 of 18 | 11 of 18 |
| Any skill in context, when none needed | 1 of 6 | 0 of 6 | 0 of 6 |
| Runs that opened a skill with load_skill | 16 | 13 | 12 |
| ...of those, after a ToolSearch call | 16 | 1 | 0 |
| Failed load_skill calls | 0 | 0 | 0 |
| ToolSearch calls | 19 | 2 | 2 |
| find_tools calls | 5 | 3 | 9 |
| Cached tokens lost between requests | 0 | 0 | 0 |
| Model requests, median | 5.5 | 6 | 5 |
| Wall time, median, s | 76.3 | 71.3 | 80.5 |
| Claude and Jev, mean per run, $ | 0.0190 | 0.0223 | 0.0228 |

**load minus today**, median of pairs (95% bootstrap)

- useful skill: gained 2, lost 1, exact sign test p = 1.0
- sensitivity, opened or injected within the host cap: gained 2, lost 1
- exploratory, the 19 of 24 pairs where the hook offered both arms the same skills: gained 0, lost 1
- first request, input tokens, where the hook wrote equally much: 211 (211 to 211), n = 19
- requests to skill: -1 (-1 to 0), n = 13
- time to skill, s: -0.57 (-1.30 to -0.33), n = 13
- model requests: 0 (-1 to 1), n = 24
- wall time, s: 3.1 (-1.4 to 6.7), n = 24
- wall time without the hook, s: 2.8 (-1.3 to 6.8), n = 24
- cache-weighted input (write 2x, read 0.1x as on Haiku), prefix cold: 503 (-2117 to 4210), n = 24
- output tokens: 674 (-97 to 2622), n = 24
- Claude and Jev, $: 0.0004 (-0.0002 to 0.0011), n = 24

**both minus today**, median of pairs (95% bootstrap)

- useful skill: gained 1, lost 2, exact sign test p = 1.0
- sensitivity, opened or injected within the host cap: gained 1, lost 2
- exploratory, the 18 of 24 pairs where the hook offered both arms the same skills: gained 0, lost 2
- first request, input tokens, where the hook wrote equally much: 539 (539 to 539), n = 18
- requests to skill: -1 (-1 to -1), n = 12
- time to skill, s: -0.90 (-1.23 to 0.78), n = 12
- model requests: -1 (-2 to 0), n = 24
- wall time, s: 3.9 (1.8 to 21.4), n = 24
- wall time without the hook, s: 3.8 (1.8 to 21.4), n = 24
- cache-weighted input (write 2x, read 0.1x as on Haiku), prefix cold: 1007 (-2337 to 8688), n = 24
- output tokens: 972 (123 to 5109), n = 24
- Claude and Jev, $: 0.0007 (0.0000 to 0.0041), n = 24

**both minus load**: time to skill, s: 0.07 (-0.38 to 1.14), n = 11

Spent: Claude $1.434, Jev $0.106.

## Dev, Sonnet 5.6, opening phase: 8 prompts (8 need a skill); invalid runs: none

| | today | load |
|---|---:|---:|
| Runs that opened a skill with load_skill | 7 | 7 |
| ...of those, after a ToolSearch call | 7 | 1 |
| ToolSearch calls | 7 | 1 |
| find_tools calls | 4 | 1 |
| Cached tokens lost between requests | 0 | 0 |

**load minus today**, median of pairs (95% bootstrap)

- first request, input tokens, where the hook wrote equally much: 211 (211 to 211), n = 4
- requests to skill: -1 (-2 to -1), n = 6
- time to skill, s: -1.09 (-6.51 to -0.40), n = 6

Spent: Claude $0.255 for input; output not reported, Jev $0.024.

## Test, Haiku 5.5: 24 prompts (18 need a skill); invalid runs: none

| | today | load |
|---|---:|---:|
| Useful skill in context, when needed | 16 of 18 | 14 of 18 |
| ...sensitivity: opened, or injected within the host cap | 15 of 18 | 14 of 18 |
| Any skill in context, when none needed | 3 of 6 | 3 of 6 |
| Runs that opened a skill with load_skill | 16 | 16 |
| ...of those, after a ToolSearch call | 16 | 1 |
| Failed load_skill calls | 0 | 0 |
| ToolSearch calls | 20 | 4 |
| find_tools calls | 6 | 3 |
| Cached tokens lost between requests | 0 | 0 |
| Model requests, median | 6 | 5.5 |
| Wall time, median, s | 63.7 | 81.6 |
| Claude and Jev, mean per run, $ | 0.0181 | 0.0197 |

**load minus today**, median of pairs (95% bootstrap)

- useful skill: gained 0, lost 2, exact sign test p = 0.50
- sensitivity, opened or injected within the host cap: gained 1, lost 2
- exploratory, the 18 of 24 pairs where the hook offered both arms the same skills: gained 0, lost 1
- first request, input tokens, where the hook wrote equally much: 211 (211 to 211), n = 17
- requests to skill: -1 (-2 to -1), n = 14
- time to skill, s: -1.67 (-2.52 to -0.23), n = 14
- model requests: 0 (-1 to 1), n = 24
- wall time, s: 1.3 (-0.2 to 17.3), n = 24
- wall time without the hook, s: 1.3 (-0.3 to 17.4), n = 24
- cache-weighted input (write 2x, read 0.1x as on Haiku), prefix cold: 469 (-1594 to 8344), n = 24
- output tokens: 159 (-799 to 3494), n = 24
- Claude and Jev, $: 0.0001 (-0.0006 to 0.0024), n = 24

Spent: Claude $0.839, Jev $0.068.

## Break-even, load against today

Haiku token counts from 27 pairs that opened a skill: 0.96 requests saved per opening (mean), on a prompt of 11934 tokens that then grew by 416 (smallest) to 816 (median); 6 requests per session (median).

| Prices, requests per session | Added, per 1,000 sessions | Saved, per 1,000 sessions that open a skill | Break-even share of sessions |
|---|---:|---:|---:|
| Haiku 5.5, 6 | $0.05 | $0.31 to $0.59 | 9% to 17% |
| Haiku 5.5, 30 | $0.10 | $0.41 to $0.78 | 13% to 25% |
| Sonnet 5.6, 6 | $0.95 | $4.89 to $10.43 | 9% to 19% |
| Sonnet 5.6, 30 | $1.46 | $5.85 to $12.32 | 12% to 25% |
| Opus 5.6, 6 | $1.90 | $9.77 to $20.87 | 9% to 19% |
| Opus 5.6, 30 | $2.91 | $11.69 to $24.64 | 12% to 25% |

Sessions that opened a skill here: today 32 of 48, load 29 of 48.
