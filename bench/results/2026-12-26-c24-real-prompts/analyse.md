# C24 tables

Written by analyse.ts from the rows in this folder. Method: [METHOD.md](METHOD.md).

## Routing

Wilson 95% intervals. A surfaced skill is helpful if the judge rated it so with the choice in view, else if it is on the blind list.

| Stratum | Policy | Prompts | Not routed | Surfaced | Injected or pointed to | Judge: needs a skill | Useful | Needless | Missed | Skills shown that help | Misleading | Jev tokens a prompt |
|---|---|---:|---:|---|---:|---|---|---|---|---|---:|---:|
| erik | today | 44 | 0 | 36/44 = 82% (68–90%) | 1 | 28/44 = 64% (49–76%) | 21/44 = 48% (34–62%) | 15/44 = 34% (22–49%) | 8/28 = 29% (15–47%) | 37/120 = 31% (23–40%) | 19 | 28128 |
| erik | gate-0.3 | 44 | 0 | 30/44 = 68% (53–80%) | 0 | 28/44 = 64% (49–76%) | 16/44 = 36% (24–51%) | 14/44 = 32% (20–47%) | 13/28 = 46% (30–64%) | 27/66 = 41% (30–53%) | 6 | 28092 |
| agent | today | 40 | 0 | 28/40 = 70% (55–82%) | 2 | 9/40 = 23% (12–38%) | 12/40 = 30% (18–45%) | 16/40 = 40% (26–55%) | 1/9 = 11% (2–44%) | 14/114 = 12% (7–20%) | 9 | 29001 |
| agent | gate-0.3 | 40 | 0 | 28/40 = 70% (55–82%) | 2 | 9/40 = 23% (12–38%) | 9/40 = 23% (12–38%) | 19/40 = 48% (33–63%) | 1/9 = 11% (2–44%) | 12/95 = 13% (7–21%) | 7 | 29139 |

Jev, today: 2,397,682 tokens, $0.101.
Jev, gate-0.3: 2,401,609 tokens, $0.050.

## Sessions: sonnet (claude-sonnet-5-6, Claude Code 2.1.358)

27 runs, 0 invalid, 0 ended at a limit; 9 of 9 sessions complete in all three arms. $13.90 at list price in total.

Per session: median of each arm, and the median of the paired differences with a bootstrap 95% interval.

| | none | native | loadout | loadout - none | loadout - native |
|---|---:|---:|---:|---|---|
| Claude, list price | $0.485 | $0.429 | $0.420 | -$0.003 (-$0.103 to +$0.210) | -$0.038 (-$0.068 to +$0.058) |
| Jev | $0.0000 | $0.0000 | $0.0012 | +$0.0012 (+$0.0012 to +$0.0035) | +$0.0012 (+$0.0012 to +$0.0035) |
| Model requests | 5.0 | 5.0 | 7.0 | +0.0 (-1.0 to +4.0) | +0.0 (-1.0 to +4.0) |
| Uncached input tokens | 10 | 10 | 14 | +0 (-2 to +8) | +0 (-2 to +8) |
| Cache-write tokens | 77,835 | 72,035 | 63,519 | -1,295 (-14,316 to +34,331) | -12,820 (-16,546 to +4,113) |
| Cache-read tokens | 342,847 | 241,002 | 260,005 | +31,181 (-101,956 to +538,828) | -25,804 (-162,316 to +293,167) |
| Output tokens | 8,337 | 8,581 | 8,917 | +1,547 (+56 to +2,214) | +40 (-1,507 to +1,216) |
| Of them thinking | 2,847 | 3,929 | 3,929 | +603 (+56 to +2,423) | +244 (+0 to +1,831) |
| Time to first token, first prompt | 0.7 s | 1.3 s | 2.0 s | +1.3 s (+1.0 s to +1.9 s) | +1.0 s (+0.2 s to +3.1 s) |
| Wall time | 93 s | 95 s | 91 s | +10 s (+4 s to +12 s) | -0 s (-5 s to +14 s) |
| Skills listed by the hook, all sessions | - | - | 45 | | |
| Sessions that opened a skill | 0/9 (0–30%) | 1/9 (2–44%) | 6/9 (35–88%) | | |
| Skills opened, all sessions | 0 | 1 | 8 | | |
| Total cost of all sessions, Claude + Jev | $4.18 | $4.94 | $4.80 | | |

| Session | Prompts | Listed | Injected | Pointed to | Opened: native | Opened: loadout | Searches | Cost none / native / loadout | Wall none / native / loadout |
|---|---:|---:|---:|---:|---|---|---:|---|---|
| r56f4df18/1 | 1 | 0 | 0 | 0 | - | - | 0 | $0.04 / $0.08 / $0.03 | 5 s / 9 s / 9 s |
| rc19a317a/1 | 3 | 2+1+3 | 0+0+0 | 0+0+0 | - | open-sourcing, draft-content | 2 | $0.91 / $1.00 / $1.01 | 176 s / 152 s / 185 s |
| rfa3a783e/1 | 3 | 4+3+6 | 0+0+0 | 0+0+0 | code-review | doubt-driven-development, planning-and-task-breakdown | 0 | $0.77 / $1.15 / $1.21 | 162 s / 187 s / 174 s |
| r60f73041/1 | 1 | 4 | 0 | 0 | - | experimental-design | 0 | $0.54 / $0.43 / $0.42 | 140 s / 96 s / 91 s |
| rc48f3fe0/1 | 1 | 6 | 0 | 0 | - | planning-and-task-breakdown | 0 | $0.62 / $0.66 / $0.62 | 40 s / 52 s / 52 s |
| r1d69a715/1 | 1 | 4 | 0 | 0 | - | - | 0 | $0.07 / $0.22 / $0.16 | 12 s / 20 s / 23 s |
| r3081647d/1 | 1 | 3 | 0 | 0 | - | writing-for-agents | 0 | $0.49 / $0.64 / $0.69 | 104 s / 117 s / 131 s |
| r15f7afe3/1 | 1 | 4 | 0 | 0 | - | writing-for-agents | 0 | $0.39 / $0.35 / $0.28 | 27 s / 38 s / 35 s |
| rb4e72605/1 | 2 | 2+3 | 0+0 | 0+0 | - | - | 0 | $0.35 / $0.42 / $0.34 | 93 s / 95 s / 102 s |

## Sessions: opus (claude-opus-5-6, Claude Code 2.1.358)

31 runs, 4 invalid, 0 ended at a limit; 9 of 9 sessions complete in all three arms. $50.42 at list price in total.

Per session: median of each arm, and the median of the paired differences with a bootstrap 95% interval.

| | none | native | loadout | loadout - none | loadout - native |
|---|---:|---:|---:|---|---|
| Claude, list price | $1.321 | $1.524 | $1.393 | +$0.036 (-$0.009 to +$0.355) | -$0.101 (-$0.322 to +$0.265) |
| Jev | $0.0000 | $0.0000 | $0.0012 | +$0.0012 (+$0.0012 to +$0.0035) | +$0.0012 (+$0.0012 to +$0.0035) |
| Model requests | 7.0 | 6.0 | 6.0 | +0.0 (-1.0 to +2.0) | +0.0 (+0.0 to +1.0) |
| Uncached input tokens | 14 | 12 | 12 | +0 (-2 to +4) | +0 (+0 to +2) |
| Cache-write tokens | 123,334 | 127,743 | 140,196 | +3,684 (-2,161 to +18,287) | -12,799 (-29,094 to +23,511) |
| Cache-read tokens | 327,273 | 560,120 | 518,729 | +53,864 (-167,172 to +191,456) | -41,391 (-119,276 to +18,584) |
| Output tokens | 12,077 | 15,319 | 13,558 | +291 (-2,524 to +1,481) | +80 (-2,462 to +1,652) |
| Of them thinking | 3,293 | 4,102 | 2,946 | -418 (-1,420 to +985) | -454 (-1,687 to +1,128) |
| Time to first token, first prompt | 1.1 s | 1.2 s | 2.7 s | +1.5 s (+0.9 s to +2.2 s) | +1.5 s (+0.8 s to +2.7 s) |
| Wall time | 105 s | 128 s | 121 s | +4 s (-14 s to +16 s) | +2 s (-19 s to +16 s) |
| Skills listed by the hook, all sessions | - | - | 45 | | |
| Sessions that opened a skill | 0/9 (0–30%) | 0/9 (0–30%) | 5/9 (27–81%) | | |
| Skills opened, all sessions | 0 | 0 | 16 | | |
| Total cost of all sessions, Claude + Jev | $13.85 | $15.87 | $15.08 | | |

| Session | Prompts | Listed | Injected | Pointed to | Opened: native | Opened: loadout | Searches | Cost none / native / loadout | Wall none / native / loadout |
|---|---:|---:|---:|---:|---|---|---:|---|---|
| r56f4df18/1 | 1 | 0 | 0 | 0 | - | - | 0 | $0.08 / $0.17 / $0.07 | 8 s / 8 s / 9 s |
| rc19a317a/1 | 3 | 2+2+2 | 0+0+0 | 0+0+0 | - | open-sourcing, impeccable, experimental-design, json-canvas, xlsx, docx, statistical-power, yara-rule-authoring, semgrep-rule-creator, durable-objects | 3 | $3.13 / $3.38 / $3.44 | 374 s / 370 s / 386 s |
| rfa3a783e/1 | 3 | 4+4+6 | 0+0+0 | 0+0+0 | - | audit-context-building, doubt-driven-development, planning-and-task-breakdown | 0 | $3.45 / $3.18 / $3.44 | 226 s / 176 s / 212 s |
| r60f73041/1 | 1 | 3 | 0 | 0 | - | experimental-design | 0 | $1.64 / $2.51 / $1.99 | 147 s / 279 s / 283 s |
| rc48f3fe0/1 | 1 | 6 | 0 | 0 | - | planning-and-task-breakdown | 0 | $1.87 / $2.05 / $1.88 | 72 s / 84 s / 65 s |
| r1d69a715/1 | 1 | 4 | 0 | 0 | - | - | 0 | $0.35 / $0.46 / $0.39 | 19 s / 21 s / 23 s |
| r3081647d/1 | 1 | 3 | 0 | 0 | - | - | 0 | $1.04 / $1.52 / $1.20 | 136 s / 170 s / 149 s |
| r15f7afe3/1 | 1 | 4 | 0 | 0 | - | writing-for-agents | 1 | $0.97 / $1.12 / $1.39 | 95 s / 79 s / 71 s |
| rb4e72605/1 | 2 | 2+3 | 0+0 | 0+0 | - | - | 0 | $1.32 / $1.47 / $1.25 | 105 s / 128 s / 121 s |
