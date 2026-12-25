## B. Six-turn sessions on Claude Code (Haiku 5.5)

| Per session, median of 3 | none | native, 1,204 skills | loadout, same skills |
|---|---:|---:|---:|
| First request, input tokens | 10,842 | 23,775 | 11,000 |
| Input tokens, all 6 requests | 72,972 | 149,713 | 79,271 |
| of which cache reads | 70,134 | 147,063 | 74,303 |
| of which cache writes | 2,826 | 2,638 | 5,173 |
| Largest cache shortfall between turns, tokens | 0 | 0 | 0 |
| Hook context added, characters | 0 | 0 | 5,570 |
| Time to first token per turn, ms | 2,125 | 2,011 | 3,704 |
| of which the hook, ms | 0 | 0 | 1,683 |
| Jev cost, $ | 0.0000 | 0.0000 | 0.0072 |
| Input cost at Haiku 5.5 prices, cold prefix, $ | 0.0033 | 0.0065 | 0.0038 |
| The same plus Jev, $ | 0.0033 | 0.0065 | 0.0110 |
| Input cost at Sonnet 5.6 prices, cold prefix, $ | 0.0606 | 0.1180 | 0.0700 |
| The same plus Jev, $ | 0.0606 | 0.1180 | 0.0772 |
| Input cost at Opus 5.6 prices, cold prefix, $ | 0.1212 | 0.2360 | 0.1400 |
| The same plus Jev, $ | 0.1212 | 0.2360 | 0.1471 |

## C. haiku: 28 paired prompts (20 need a skill, 8 do not); 0 invalid runs (none)

| | native | loadout |
|---|---:|---:|
| Useful skill in context, when needed | 0 of 20 (0–16%) | 17 of 20 (64–95%) |
| ...not counting injections cut by the host's cap | 0 of 20 (0–16%) | 17 of 20 (64–95%) |
| ...opened by the agent | 0 of 20 (0–16%) | 15 of 20 (53–89%) |
| Any skill in context, when none needed | 0 of 8 (0–32%) | 2 of 8 (7–59%) |

Paired, cut injections not counted: loadout only 17, native only 0, exact sign test p = 0.000015.
Injections: 5 runs, 1 over 10,000 characters; the agent opened an injected skill again in 2.
load_skill was called in 18 runs. ToolSearch came before the first load_skill in 18; the first load_skill failed in 0, and ToolSearch came after it in 0 of those; find_tools in 16. Runs that hit the turn limit: native 0, loadout 0.

| Per run | native, median | loadout, median | loadout minus native, median of pairs (95% bootstrap) |
|---|---:|---:|---:|
| Input tokens, all requests | 192333 | 111960 | -25765 (-61506 to -1272) |
| cache reads | 153094 | 97071 | -13110 (-42064 to 12929) |
| cache writes | 34370 | 19258 | -13373 (-17659 to -11792) |
| Output tokens | 17398 | 13944 | -161 (-4569 to 173) |
| Model requests | 5 | 6 | 2 (1 to 3) |
| Cache-weighted input (write 2x, read 0.1x) | 90160 | 47294 | -35579 (-41829 to -25341) |
| Wall time, s | 71.9 | 65.3 | 2.1 (-11.6 to 5.1) |
| Time to first token, s | 2.51 | 3.96 | 1.68 (0.10 to 2.49) |
| Claude cost, $ | 0.0175 | 0.0120 | -0.0042 (-0.0057 to -0.0026) |
| Jev cost, $ | 0.0000 | 0.0023 | 0.0023 (0.0012 to 0.0024) |
| Claude and Jev, $ | 0.0175 | 0.0138 | -0.0018 (-0.0039 to -0.0009) |

Totals: native $0.568; loadout $0.409 + Jev $0.053.

## C. sonnet: 12 paired prompts (10 need a skill, 2 do not); 5 invalid runs (native c1-devops-13: API error 429; native c1-web-13: API error 429; native c1-debug-07: API error 429; native c1-questions-06: API error 429; native c1-business-26: API error 429)

| | native | loadout |
|---|---:|---:|
| Useful skill in context, when needed | 0 of 10 (0–28%) | 8 of 10 (49–94%) |
| ...not counting injections cut by the host's cap | 0 of 10 (0–28%) | 8 of 10 (49–94%) |
| ...opened by the agent | 0 of 10 (0–28%) | 7 of 10 (40–89%) |
| Any skill in context, when none needed | 0 of 2 (0–66%) | 2 of 2 (34–100%) |

Paired, cut injections not counted: loadout only 8, native only 0, exact sign test p = 0.0078.
Injections: 3 runs, 0 over 10,000 characters; the agent opened an injected skill again in 0.
load_skill was called in 10 runs. ToolSearch came before the first load_skill in 2; the first load_skill failed in 8, and ToolSearch came after it in 6 of those; find_tools in 3. Runs that hit the turn limit: native 0, loadout 0.

| Per run | native, median | loadout, median | loadout minus native, median of pairs (95% bootstrap) |
|---|---:|---:|---:|
| Input tokens, all requests | 85194 | 68035 | -15203 (-24516 to 4091) |
| cache reads | 60789 | 52834 | -5796 (-14654 to 10441) |
| cache writes | 23892 | 12544 | -10057 (-11583 to -7456) |
| Output tokens | 8445 | 9376 | 135 (-428 to 846) |
| Model requests | 3 | 4 | 1 (1 to 2) |
| Cache-weighted input (write 2x, read 0.05x) | 50944 | 27674 | -20461 (-23174 to -14784) |
| Wall time, s | 50.8 | 64.8 | 5.3 (1.8 to 11.3) |
| Time to first token, s | 2.82 | 3.92 | 1.03 (-7.32 to 1.86) |
| Claude cost, $ | 0.1881 | 0.1466 | -0.0390 (-0.0514 to -0.0234) |
| Jev cost, $ | 0.0000 | 0.0012 | 0.0012 (0.0012 to 0.0018) |
| Claude and Jev, $ | 0.1881 | 0.1485 | -0.0378 (-0.0495 to -0.0215) |

Totals: native $2.691; loadout $2.237 + Jev $0.018.

## C, exploratory. The native listing plus one instruction, Haiku, 28 prompts

| | native | native + instruction | loadout |
|---|---:|---:|---:|
| Useful skill in context, when needed | 0 of 20 (0–16%) | 9 of 20 (26–66%) | 17 of 20 (64–95%) |
| Any skill in context, when none needed | 0 of 8 (0–32%) | 1 of 8 (2–47%) | 2 of 8 (7–59%) |
| Claude and Jev, $, median | 0.0175 | 0.0155 | 0.0138 |
| Wall time, s, median | 71.9 | 65.6 | 65.3 |
| Model requests, median | 5 | 5 | 6 |

Useful skill, loadout only 9, instruction only 1, exact sign test p = 0.021. Cost, loadout minus native + instruction: $-0.0021 (-0.0041 to -0.0003).

## D. Prompt hook inside Claude Code, warm-hook.json

| | command (new process) | mcp_tool (running server) |
|---|---:|---:|
| First prompt, hook ms p50 / p95 | 1558 / 1756 | 1432 / 2353 |
| Later prompts, hook ms p50 / p95 | 1530 / 1986 | 564 / 804 |
| Time to first token, later prompts, ms p50 / p95 | 3090 / 4801 | 2609 / 4418 |
| Hooks that succeeded | 24 of 24 | 24 of 24 |
