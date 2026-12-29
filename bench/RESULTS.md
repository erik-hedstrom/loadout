# Routing benchmark — results

The [benchmark guide](README.md) distinguishes offline routing tests from
host measurements and task outcomes. The original synthetic routing suite
used 199 tasks against libraries of 1,000 to 20,000 skills. Its scores
measure what reaches the agent. Task completion needs a separate check.

## C29 (2026-12-28): in one user's long sessions, a missing skill was rarely the problem between prompts, so no mid-session check is built

Erik asked whether the classifier can notice that the work in a long session has changed, so that other skills or MCP servers are needed. loadout looks only at prompts. Before building a check between them, the first question was how
often one would have something to find. $0: no Jev, no agent runs.

**There is a lot of work between prompts.** In 68 main Claude Code sessions of two tooling projects (7 October to 28 December 2026), 63% of the model requests came more than 20 requests after the last prompt that loadout would route, and there were
23 compactions in 10 sessions.

**But a skill was rarely missing there.** One labeller per part (Claude Opus 5.6) read places in the transcripts with the work before and after them, by a method written down first: places drawn from every 25th request after a routed prompt (in rounds, one random place per session and at most 6; 83 of 244 and 100 of 419), tasks given to subagents, and typed prompts for comparison.
Part 1 is the two tooling projects. Part 2 is the same person's other projects, where sessions can move between code, documents, design, research and operations; it was added because part 1 hardly held work that needs a skill. A place counts when an expert would have opened a skill of
the library (656) for the work ahead, the agent did not have it, and the last prompt did not already point to it.

| Place | Part 1 | Part 2 | 95% over whole sessions, part 1 / part 2 |
|---|---:|---:|---|
| Places between prompts (34 / 60 sessions) | 4 of 83 (4.8%) | 4 of 100 (4.0%) | 0 to 13% / 1 to 8% |
| Of these places, where the kind of work had changed since the prompt | not labelled | 0 of 13 | up to 30% of the sessions |
| Sessions with such a place | 2 of 34 (5.9%) | 4 of 60 (6.7%) | 2 to 19% / 3 to 16% |
| Subagent tasks (11 / 15 sessions) | 0 of 41 | 0 of 25 | up to 26% / 20% of the sessions |
| Typed prompts (25 / 30 sessions) | 0 of 25 | 0 of 30 | up to 13% / 11% of the sessions |

- **Tasks and typed prompts are zero largely by definition,** because their own text counts as the last prompt. Whether or not it pointed to the skill, 0 of 41 and 1 of 25 tasks and 1 of 25 and 2 of 30 typed prompts had a need that the agent's skills did not cover.
- **All eight are doubtful and "helpful", none "essential".** With every doubtful "no" counted as a yes it is 12% (4 to 23%) and 15% (9 to 21%). No missing MCP server or tool was found in either part. At 19 of 83 and 15 of 100 places an added note would have
  interrupted delicate work.
- **Rule fixed before labelling:** a share under 5%, or an interval that is not clearly above zero, speaks against building. The share is under 5% in both parts. Weighted by how many such places each session has, which was not the rule, it is 2.4% (0 to 8%) and 8.7% (1 to 18%): most of the latter comes from two long sessions.
- **Deviations in part 1.** Working rules for two skills, which all four of its places name, were set after labelling had begun; they lean towards finding a need. One label is in dispute: counted as a need, part 1 is 5 of 83 (6.0%, 0 to 14.5%).
- **What a compaction loses is not answered.** loadout's server was not connected in any of these sessions, so no skill opened through it could be lost in their compactions, 23 in part 1 and 39 in part 2 (D38).
- **No cheaper trigger stood out.** Of the eight, a check at a subagent's start would have found none (it would have seen the one task above), after a compaction one, at a new kind of tool or file two, although that fires at about 45% of all places. A fixed reminder to search could have found at most seven, if the agent followed it: not tested.

**What it does not show.** loadout was off in these sessions, except for a test with a single request: whether its prompt hook would already have found the skill was judged from the prompt's text. By the same strict reading only 2 of 25 and 6 of 30 typed prompts needed a skill at all, where the more generous judge of [C24](#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown) found 28 of 44 of
the same person's prompts. A need that left no visible mistake was not counted. Thirteen places after a change of work are too few to rule out a real share there: with every doubtful "no" counted as a yes it is 4 of 13. Code was about half of part 2. It is one person, and labellers that knew what kind of place they read; the second one knew
the result of part 1.

The transcripts and labels are private. A second count of the labels with other code gave the same figures.

## D37 (2026-12-28): in one user's sessions a median of 13 MCP servers were connected and one was called

Counted in the local transcripts of one user's 68 main Claude Code sessions in two tooling projects, 7 October to 28 December 2026, with a research script and not with `loadout audit --usage`, which came out of it.

| Per session | Median | 90th percentile | Most |
|---|---:|---:|---:|
| MCP servers connected | 13 | 30 | 33 |
| MCP servers called | 1 | 2 | 3 |

The servers' fixed text (instructions, names of deferred tools, definitions sent with the first request) was 43,899 characters per session at the median. The text of the servers that none of the 68 sessions called was 33,229 at the median. That is about 11,000 to 16,000
and 8,300 to 12,300 tokens at 4 to 2.7 characters per token, which is an assumption.

The command counts one thing more than the script: the definitions that Claude Code sends along with the tool names. And it takes a server's first announcement, whenever that comes, while the script takes the last one before the session's first compaction. By the command's rule the medians are
48,805 and 35,113 characters.

**Limits.** One user and two projects. "Connected" is inferred from the instructions and tool lists in the transcripts, and "called" counts attempts. No saving was measured: nothing was turned off and no session was compared. The transcripts are private, so the raw data is not in
this repository and others cannot recompute the figures. Cost: $0.

## D36 (2026-12-28): the server keeps answering while it loads the embedding model

[D31](#d31-2026-12-27-on-windows-a-new-hook-process-no-longer-loads-the-embedding-model) left one wait: on a Windows laptop the plugin's server was blocked for seconds while it loaded the model, and
Claude Code waits for the server even when `loadout hook` has already answered. The model now loads and runs in a worker thread, and until it is ready the server leaves each prompt to the command.

How long a prompt or a tool call early in a session takes, ms, before (`main` at `f9551ce`) and after:

| Windows | n | Before: median | max | After: median | max |
|---|---:|---:|---:|---:|---:|
| Server and command, prompt sent 2.5 s after the server's start | 10 | 5,128 | 7,483 | 242 | 258 |
| Server and command, prompt sent when the server starts | 10 | 434 | 7,667 | 344 | 365 |
| `loadout hook claude` alone | 10 | 223 | 350 | 228 | 246 |
| `load_skill`, called 2.5 s after the start | 5 | 5,098 | 5,217 | 6 | 7 |
| `find_tools`, called 2.5 s after the start | 5 | 5,691 | 5,753 | 3,606 | 3,609 |

- **How it was measured.** The first three rows are D31's `measure.ts` with its settings: an instant stand-in for Jev, a made-up key, 300 made-up skills, arms interleaved. For the last two Jev is a closed port,
  so `find_tools` includes a failed request and its retry, after its own limit of 3 s on waiting for the index.
- **While the model loads, prompts are ranked as before.** In all 40 runs of the first two rows the command had the skills, on Windows by keywords alone. A prompt sent after the load is answered by the server, with both searches.
  New: after a failed load, or when the key or the index came after the server's start, a prompt no longer waits for the load it starts, so that one is ranked by keywords.
- **What it costs: a slower command on Linux.** There a new process still loads the model, now with a thread to start first. In WSL on the same laptop `loadout hook claude` alone took a median 472 ms instead of 394 (10 runs each, max 536 and 529),
  a prompt sent as the server starts 533 ms instead of 459, and the first one after the load, which the server answers, 125 instead of 111.
- **The same vectors.** 74 vectors, 70 made-up descriptions and 4 queries, were identical to the last bit before and after, on Windows and in WSL (checked by hand, not stored).
- **Learned: ONNX Runtime aborts the process when its thread is ended during a load or an inference** (seen by hand on Windows and Linux). So a command asks the thread to stop, and waits for the call it is in, before it exits. A server whose
  host leaves while it loads therefore ends when the load does, 6 to 10 s later here, as before.

**Limits.** One laptop, and a stand-in for Jev, whose two requests come on top. Whether another Windows machine shows the slow load is unknown. No live session of Claude Code or Codex; macOS was not run.

Raw timings: `rows.json` (Windows), `rows-wsl.json` and `tools.json` with its script, in [results/2026-12-28-d36-model-worker/](results/2026-12-28-d36-model-worker/). Cost: $0.

## C5 (2026-12-28): asked about the whole library, Jev shows a useful skill more often, but also more needless and misleading ones, so the default stays

Jev was asked about all 656 automatic skills instead of the 200 that the local search picks, on 430 new requests. The useful skills it was missing are there: a useful one is shown on 65% of the requests that need one instead of 49%. But
the [method](results/2026-12-28-c5-whole-library/METHOD.md#marks) allowed no clear rise in needless lists or in misleading skills, and both rose. So `maxCandidates` stays 200. On 2026-12-29
Erik had the code for more than 254 candidates taken out again; it is in [#130](https://github.com/erik-hedstrom/loadout/pull/130).

| `jev-1.13.0` | Today, 200 candidates | Whole library, limit 0.5 | Gained / lost | Difference in points (95%) | |
|---|---|---|---|---|---|
| Useful skill shown, 180 requests that need one | 88 (49%, 42–56%) | 117 (65%, 58–72%) | 32 / 3 | +16.1 (10.0 to 21.9) | pass |
| Something shown, 250 requests that need none | 70 (28%, 23–34%) | 87 (35%, 29–41%) | 28 / 11 | +6.8 (2.0 to 11.6) | **fail:** a clear rise, and one of 5 points is not excluded |
| A misleading skill shown, all 430 | 47 (11%, 8–14%) | 65 (15%, 12–19%) | 32 / 14 | +4.2 (1.1 to 7.4) | **veto:** a clear rise |
| Useful skill shown, the 17 requests where the judge calls one essential | 13 | 16 | 3 / 0 | – | no veto |
| Useful skill loaded, 180 | 72 | 85 | 20 / 7 | +7.2 (1.7 to 12.7) | information |
| Skills shown: loaded + offered | 377: 145 + 232 | 625: 182 + 443 | | | |
| Jev per prompt | 27,096 tokens, $0.0011 | 53,397 tokens, $0.0022 | | | |

"Limit 0.5" shows nothing when "no skill needed" gets more than half of the answer merged from all wide requests. Without it the whole library shows a useful skill on 119 and something needless on 95. Today's 200 with it: 84 and 56.

- **The net rise in misleading skills is among the offered ones** ([breakdown](results/2026-12-28-c5-whole-library/breakdown.md)). A misleading skill is loaded on 7 requests instead of 9 (3 gained, 5 lost). The lists get longer, 2.9 skills instead of 2.1.
- **Leaving out the offered skills would not keep the gain.** The whole library's loaded skills alone are useful on 85 of the 180 requests, against 88 for all that is shown today. They would cut needless lists from 70 to 53 of 250 and requests with a misleading skill from
  47 to 7. But against today's loaded skills, loads that nobody needs rise from 40 to 53 (+5.2 points, 1.5 to 9.1). This point and the one above were looked at after the result, so they can suggest a test on new requests and settle nothing.
- **The gain is on the requests written for this test:** 79 → 108 of 162. On the 18 of C27's unused requests that need a skill it is 9 → 9. Most of the new ones are from the five categories where C27 had the most requests that need a skill; the others are everyday ones.
- **Price and time.** Twice the Jev tokens, $1.10 more per 1,000 prompts, and more skills for the agent to read. The slowest of the wide requests took 403 ms at the median instead of 369, and 970 instead of 714 at the 95th percentile; that is an estimate, because the
  test did not send all of them at the same moment. Every call to Jev was answered within the hook's 8 seconds.

**How it was run.** Codex (`gpt-6.2-sol`) wrote 537 requests in two rounds, 66 near-duplicates were removed, and Claude (Opus 5.6) labelled the rest before any was routed. With C27's 250 unused ones that made 721, 200 of which need a skill. 180 and
250 were drawn by a hash; 46 of the 250 are everyday requests instead of the 60 wanted, so others stand in, as the method says. Each request was routed once per arm and no call was repeated, as in the prompt hook. The judge rated every skill shown, without being told by which search.
A second count from the stored lists, with other code, gave the same figures.

**Limits.** Requests written by a model; one judge for both the need and the ratings; one user's library; each request is the first of its session. The rates hold among requests that need a skill, and among those that do not, not for how often either
occurs. Claude's tokens, the bill and the finished work were not measured.

All tables: [scores.md](results/2026-12-28-c5-whole-library/scores.md). Cost: $1.12 of Jev and $4.79 of Claude at list price; Codex: 25 calls on the subscription for the requests, and one to see that its event log shows a warning and no tool call.

## C5, first look (2026-12-28): asked about the whole library, Jev shows a useful skill more often on old requests; not confirmed, off by default

On 63 of the 260 requests in [C27](#c27-2026-12-28-the-stricter-prompt-rule-loses-useful-skills-on-600-new-requests-so-it-stays-off) that need a skill, Jev was never asked about a useful one, because the local
search leaves it out of the 200 candidates. Two remedies were tried on requests that earlier studies had used.

**Other local searches:** no clear gain. Six of them, with and without the opening of each skill's instructions, put at least one useful skill among the 200 on at most 2 more requests than today's search in any of four
sets of 30 to 77, and none is ahead in all four ([tables](results/2026-12-28-c5-whole-library/reach.md)). The sets are C1's dev and test
splits and both forms of C23's requests, dev and test together.

**The whole library:** the first request to Jev stays as it is, the rest of the 656 skills go in three more at the same time with shorter descriptions, and the answers are merged. On 123 of C23's short requests:

| | Useful skill shown, 63 that need one | Useful one among the 8 compared | Something shown, 60 that need none | Skills shown | Jev tokens per prompt |
|---|---|---|---|---:|---:|
| Today, 200 candidates | 36 | 50 | 22 | 157 | 27,124 |
| Whole library | 42 | 56 | 26 | 221 | 53,279 |
| Whole library, and nothing when "no skill needed" gets more than 0.5 | 42 | 56 | 21 | 211 | 53,279 |

- **This is a reason to test it, not a result.** The settings were chosen on these requests. 77 of the 123 are in the test split, which should not have been used for that, and all six gains are among those 77: the 24
  of the dev split that need a skill show no change. Nobody rated the newly shown skills, so the useful counts are lower bounds and misleading ones are not counted.
- **Price:** about twice the Jev tokens, $0.0022 instead of $0.0011 per prompt, and more skills for the agent to read. The three further requests took no extra time at the median (397 ms instead of 396 ms).
- **What was built:** `maxCandidates` could go up to 800, four requests, instead of 254, with 200 still the default. It was taken out on 2026-12-29, after the test failed.

The test on new requests is [above](#c5-2026-12-28-asked-about-the-whole-library-jev-shows-a-useful-skill-more-often-but-also-more-needless-and-misleading-ones-so-the-default-stays).
All limits and both description lengths: [dev.md](results/2026-12-28-c5-whole-library/dev.md). Cost: $0.56 of Jev.

## C27 (2026-12-28): the stricter prompt rule loses useful skills on 600 new requests, so it stays off

The rule of [C26](#c26-2026-12-27-a-stricter-rule-for-prompts-shows-fewer-needless-skills-on-old-requests-not-confirmed-off-by-default)
cost next to nothing on the requests that chose it. On requests nobody had tuned on, it still cuts needless lists by more than half, but it also takes away
useful skills, possibly more than the 5 points that the [method](results/2026-12-27-c27-confirm/METHOD.md#marks) allowed. So today's rule stays. The
rule was a setting, `promptRule`, off by default and never released. It is no longer one: `bench/score.ts` still computes it.

Both rules on the same stored `jev-1.13.0` answers:

| | Today's rule | Stricter rule | Only the stricter / only today's | Difference in points (95%) | |
|---|---|---|---|---|---|
| Useful skill shown, 260 requests that need one | 132 (51%, 45–57%) | 120 (46%, 40–52%) | 1 / 13 | -4.6 (-7.3 to -1.9) | **fail:** a loss of 5 points is not excluded |
| Something shown, 340 requests that need none | 98 (29%, 24–34%) | 41 (12%, 9–16%) | 1 / 58 | -16.8 (-20.9 to -12.8) | pass |
| Useful skill shown, the 21 requests where the judge calls one essential | 21 | 20 | 0 / 1 | – | **fail:** no net loss allowed |
| A misleading skill shown, all 600 | 70 | 17 | 1 / 54 | -8.8 (-11.4 to -6.6) | no veto |
| Skills shown (misleading) | 563 (79) | 287 (19) | | | |

- **What the stricter rule loses.** 10 of the 13 are document requests: there it shows a useful skill on 30 of 67 instead of 40, elsewhere on 90 of 193
  instead of 92. On 9 of the 13 the first answer gives "no skill needed" more than 0.2. On the other 4 the skill's fit or share is too low, or three others come first.
- **What it saves:** at most 20.7% of the Jev tokens, by skipping the second request for 394 of the 600. The bound leaves out prompts that name a skill.
- **The larger loss is in today's rule.** It shows no useful skill on 128 of the 260, and nothing at all on 102 of those. On 63 of the 128 Jev was never asked about
  one: of the skills the judge rated helpful, the free local search put none among the 200 candidates, out of 656.
  (The judge rated what was shown and what it had named itself, not all candidates.) Mostly that is a request to build an app or a web page, and `frontend-design` or
  `frontend-ui-engineering`. The highest `maxCandidates`, 254, would let 17 of the 63 through. On 28 more, Jev compared a useful skill but the need score was
  below 0.5. On 21 the judge named a skill before the routing and then rated none helpful. On the last 16 Jev ranked or rated the useful skill too low. ([Counts](results/2026-12-27-c27-confirm/misses.txt), made after the scores.) These
  requests can show the problem, but not test a remedy for it.
- **Not opened:** the comparison with `jev-1.16.0` and the check on synthetic libraries, which the method allows only after a pass. The answers of 1.16.0 are stored and have not been scored.
- **One user's 44 real prompts,** which helped to choose the rule: useful 23 → 22 of 31 (3 gained, 4 lost), needless 8 → 4 of 13, skills shown 137 → 80, misleading
  14 → 12. Too few to say more. Their text, answers and notes stay private.

**How it was run.** Codex (`gpt-6.2-sol`) wrote 900 requests in two rounds, 50 near-duplicates were removed, and Claude (Opus 5.6) labelled the other 850 before any was routed:
281 need a skill. 600 were drawn as the method says, and Jev answered all of them on both versions. The judge then rated every skill shown or named, without being told by which rule, and left none
unrated. A second count from the raw rows, with other code, gave the same figures for both marks.

**Limits.** Requests written by a model; one judge for both the need and the ratings; one user's library, cut from 1,262 to 684 skills the same night; each request is the
first of its session. The rates hold among requests that need a skill, and among those that do not, not for how often either occurs. Finished work was not measured.

Tables by need, theme and length: [scores.md](results/2026-12-27-c27-confirm/scores.md). Cost: $1.03 of Jev ($1.37 at the full price of 1.16.0) and $7.06 of Claude at list price; for the 44 prompts
$0.08 ($0.10) and $0.82; Codex: 41 calls on the subscription.

## D31 (2026-12-27): on Windows a new hook process no longer loads the embedding model

On one Windows laptop, loading the embedding model held up every new process that used it, for 7 to 12 seconds in this
measurement and up to 30 the day before. Nothing else in the process runs meanwhile, the hook's own 20-second deadline
included. So `loadout hook` on Windows now lets keywords alone pick the 200 skills Jev is asked about. The plugins' running server still uses
both, and Linux, macOS and WSL are unchanged.

How long a session's first prompt waits, ms, median (range), 10 runs each, before (`main` at `44d6e7b`) and after:

| First prompt | Before | After |
|---|---:|---:|
| `loadout hook claude` alone | 7,528 (7,463 to 7,991) | 220 (214 to 230) |
| Server and command, prompt sent when the server starts | 9,431 (8,771 to 11,639) | 431 (425 to 445) |
| Server and command, prompt sent 2.5 s later | 8,849 (8,311 to 9,871) | 5,159 (5,061 to 5,265) |

- **How it was measured.** A stand-in for Jev on the same machine that answers at once, a made-up key and 300 made-up skills, arms
  interleaved, no other tests running. "Before" is `44d6e7b` and "after" is the same with only this change. Jev's own two requests come on top. The two-handler rows call a real server and a real
  command as the plugin does, and end when both have answered, because Claude Code waits for both.
- **The third row is what is left.** The command has the skills after a median 245 ms, but the server cannot say that it has nothing to
  add until it has loaded the model, about 7.7 s after its start. So a prompt sent later waits less, and one sent just after loading
  begins waits longer, up to about 7 s. Loading the model outside the server's main thread removed this: [D36](#d36-2026-12-28-the-server-keeps-answering-while-it-loads-the-embedding-model).
- **Every prompt got its skills here, before and after,** because the load stayed under 20 seconds. In C24's first check it
  did not, and the hook added nothing ([C24](#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown)).
- **What it costs.** Keywords alone miss some skills that the two together find. Of the stored prompts that showed a skill the blind
  judge named, keywords still put one among the 200 candidates for 37 of 40 (C23, short requests; Wilson 80 to 97%) and 23 of 25 (C24; 75 to 98%).
  With both it is all 65. So 5 of 65 prompts lose every such skill they had shown (3 to 17%). Whether another skill the judge named is still a candidate for those five was not
  recorded; over all prompts that need one, keywords alone reach one for 50 of 63 (C23) and 32 of 36 (C24), both together for 50 and 33.
  These counts use an empty repository named "project", while the hook also searches with the real one's name, files, dependencies and languages. What Jev would pick was not asked.
  They concern every prompt that the command answers on Windows: usually the first one or none while the plugin's server answers,
  otherwise all of them ([when](../docs/hook.md#two-handlers-per-prompt)).

**Not shown:** another Windows machine, a live session, and how often the load is this slow. In
[D27](#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook) the same laptop answered six immediate first prompts within 2.1 s.

Raw timings (`rows.json`), candidate counts (`reach.txt`) and scripts: [results/2026-12-27-d31-first-prompt/](results/2026-12-27-d31-first-prompt/). C24's prompts are private, so only its counts are there. Cost: $0.

## C26 (2026-12-27): a stricter rule for prompts shows fewer needless skills on old requests, not confirmed, off by default

The prompt hook shows skills on many prompts that need none. This is a stricter rule for prompts, replayed at no cost
on stored `jev-1.13.0` answers. It was a setting, `promptRule`, until [C27](#c27-2026-12-28-the-stricter-prompt-rule-loses-useful-skills-on-600-new-requests-so-it-stays-off).

**The rule** (`{ "none": 0.2, "fit": 0.6 }`): show nothing unless the need score is at least 0.5, as today, and Jev's
first answer gives "no skill needed" at most 0.2. Then one list of at most 3 skills in the order of the second answer,
each with a share of at least 0.1, a larger share than "no skill needed", and an expected fit of at least 0.60. A
skill Jev is certain "helps with part of what this request asks" has a fit of 0.67.

| Requests | Useful skill shown when one is needed: today → rule | Something shown when none is needed | Skills shown | Of them misleading |
|---|---|---|---|---|
| C23 short | 41 → 42 of 63 | 105 → 52 of 297 | 315 → 162 | 76 → 18 |
| C23 full length | 22 → 22 of 30 | 38 → 17 of 110 | 131 → 70 | 25 → 8 |
| C1 test | 67 → 66 of 83 | 50 → 30 of 116 | 344 → 180 | 3 → 1 |
| C1 dev | 33 → 32 of 44 | 25 → 18 of 55 | 188 → 102 | 1 → 1 |
| E25's everyday requests | none needed | 32 → 17 of 90 | – | – |

- **Not confirmed: on new requests it loses useful skills ([C27](#c27-2026-12-28-the-stricter-prompt-rule-loses-useful-skills-on-600-new-requests-so-it-stays-off)). Chosen on test requests.** About 110 rules were compared on these requests, on the synthetic
  test split below, and on 84 private prompts from one user's sessions. The table includes test-split requests: C1's,
  and by the same hash about two thirds of C23's and E25's. So this broke the rule never to tune on test. Read the
  table as the outcome of a search, not as a test. None of these requests can test a prompt rule again.
- **Not shown: better work.** The rule removes skills that agents may ignore anyway. It also finds no more of the
  needed skills: on C1 it shows a useful one on 1 request fewer in each split.
- **Counting.** "Needed" is the blind judge's label on all requests; C23's own tables count its everyday requests as
  needing none. "Shown" is the list in the hook's text. A skill has the judge's rating, or counts as useful when
  the judge named it before seeing any list. Some have neither, so the misleading counts are lower bounds: under the
  rule 15 of the 162 skills on C23 short and 9 of 70 on full length, and none in today's lists there. On C1 many lack a
  rating (test: 185 of 344 today, 50 of 180 under the rule; dev: 97 of 188 and 28 of 102), so its misleading counts say little.
  C1 test leaves out 2 of its 201 requests: Jev was unavailable for them, so there is no answer to replay.
- **Injected skills:** on C23 as many as today, equally often helpful (12 of 18 short, 7 of 7 full length). These are
  the ones the rule injects itself; one more was injected on C23 short because its request names the skill.
- **Large libraries:** on the synthetic test split (two runs, 1,000 to 20,000 skills) the rule shows something on 1 of
  20 tasks that need nothing, and the right skill on 99 to 104 of about 110.
- **Tokens:** when the first answer ended it, the hook skipped the second request. That would have saved 22.0% of the Jev
  tokens on C23 short, 21.0% on full length, 14.2% on C1 test and 13.1% on C1 dev. A prompt that names a skill
  still got both requests, because the second picks among copies of a skill.
- **`jev-1.16.0`, same rule and need gate:** a smaller effect. C23 short: useful 37 → 39 of 63, needless 67 → 39 of 297.
  Full length: useful 18 → 20 of 30, needless 17 → 15 of 110.

`bench/score.ts` gives the C23 and C1 figures from the stored rows (C1: `results/2026-10-08T13-13-52-sweep`, with `--split`), and
`test/prompt-rule.test.ts` checks the C23 and synthetic ones. The everyday rows, in `results/2026-12-24T17-40-24-sweep/`, have no
labels and were counted with the same code. The number of rules tried is an estimate from working notes.

## D34 (2026-12-27): most prompt events in one user's agent sessions are notices

**What the hook receives.** Three short sessions on Claude Code 2.1.358 (`claude -p` with streamed input, Haiku, about $0.02 at list price, no TypeSafe key), with a
throwaway hook that wrote down its input. The command's stdin and the plugin's `mcp_tool` arguments held the same text in all 13 events.

| Event | Reaches the prompt hook as |
|---|---|
| A finished background agent or command | `<task-notification>…</task-notification>`, nothing after it |
| A message from a subagent to the main conversation | `<agent-message from="…">…</agent-message>`. The transcript adds a sentence before and after, which the hook does not get |
| A reminder and the user's words as two blocks | both, joined by a line break, the reminder first |
| A subagent's first prompt, or a message to a subagent | no event, so no `agent_id` either |

**How many.** Counted in one user's kept Claude Code transcripts for two repositories, October to December: 595 prompt events. The hook would have routed 590 before and
routes 169 now. The 426 others are 205 notifications, 67 messages from subagents, 88 delegated-task results, 55 pull-request updates, 5 resumes, and 6 short
follow-ups, five of which were skipped before too. No rule matched any of the 59 prompts that user typed in C24's manifest (0%, Wilson 0 to 6%), but the rules were written after seeing these sources.

- **This user runs many agents.** Someone who types into one session has few notices and saves little.
- **At C23's 28,600 Jev tokens per decision** the 421 events are about 12 million tokens, $0.51 at $0.042 per million, if a notice costs as much as an average prompt.
- **Not shown:** that a skill never helps on a notice, T3 Code's texts as a hook receives them, the interactive terminal, Codex. A text that does not match is routed as before.

The transcripts and the capture are private, so these counts cannot be recomputed from the repository. The forms are in `test/host-notices.test.ts`.

## C24 (2026-12-26): on one user's real prompts, half got a helpful skill, and better finished work is not shown

Erik asked for trials with his own prompts and real Claude models in stock Claude Code. [Method and rule](results/2026-12-26-c24-real-prompts/METHOD.md) were
written before any paid call. The prompts and outputs are private; ids, counts, skill names and verdicts are [committed](results/2026-12-26-c24-real-prompts/).

- **The rule for "worth installing on work like this" is not met on either model.** Where skills were shown, a blind judge had to prefer loadout's
  work to work without skills in two thirds of the decided pairs. It did in 4 of 7 with Sonnet 5.6 and in 4 of 8 with Opus 5.6.
- **This is not evidence of no effect.** With 9 sessions only a very large one could show.
- **Routing finds something relevant for about half of the prompts Erik typed**, and shows a lot beside it.

**Routing, today's defaults** (`jev-1.13.0`, gate 0.5; 84 prompts, each as a new session; Wilson 95%; ratings by Claude Opus 5.6):

| | Typed by Erik (44) | Written by agents or the host (40) |
|---|---:|---:|
| At least one skill shown | 82% (68–90) | 70% (55–82) |
| At least one helpful skill shown | 48% (34–62) | 30% (18–45) |
| Only skills that do not help | 34% (22–49) | 40% (26–55) |
| Judge: needs a skill | 64% (49–76) | 23% (12–38) |
| Of those, no helpful skill shown | 8 of 28 | 1 of 9 |
| Skills shown that help | 37 of 120 (31%) | 14 of 114 (12%) |
| Skills shown that would mislead | 19 of 120 (16%), on 14 prompts | 9 of 114 (8%), on 8 prompts |

`jev-1.16.0` with gate 0.3 shows fewer skills on Erik's prompts, fewer that mislead and fewer that help: of 66 shown, 27 help and 6 mislead (9%). It shows a
helpful one on 36% of the prompts (24–51) and misses 13 of 28. [C23](#c23-2026-12-26-new-requests-do-not-support-moving-to-jev-1160-in-a-study-weaker-than-planned)'s decision not to switch stands.

**Finished work.** 9 sessions (6 single prompts, 3 sequences of 2 or 3), each run without skills, with the same 1,204 skills installed natively (Claude Code left one out,
`claude-api`), and with the loadout plugin. Codex (`gpt-6.3-astra`) compared the outputs blind, in both orders; only a preference that holds in both counts.
A sequence is judged after its first prompt and again whole, so 12 comparisons come from 9 sessions. Two of the single prompts are also the last prompt of a
sequence, so there are 12 different prompts:

| loadout against | Model | loadout better | Other better | Split verdicts | Tie |
|---|---|---:|---:|---:|---:|
| No skills | Sonnet 5.6 | 4 | 3 | 4 | 1 |
| No skills | Opus 5.6 | 5 | 4 | 3 | 0 |
| Native skills | Sonnet 5.6 | 1 | 4 | 6 | 1 |
| Native skills | Opus 5.6 | 3 | 4 | 4 | 1 |

**Against native skills loadout did worse on both models, 1 to 4 and 3 to 4.** Those counts are too small to show a difference either way.
One of Opus's five wins is on the prompt where loadout showed nothing, so it says nothing about skills and is left out of the rule.
The judge favoured what it read second: 57 of the 89 verdicts that were not ties.

**Cost and time per session** (median of the paired differences, bootstrap 95%; [all tables](results/2026-12-26-c24-real-prompts/analyse.md)):

| loadout minus | Sonnet: Claude cost | Sonnet: wall time | Opus: Claude cost | Opus: wall time |
|---|---:|---:|---:|---:|
| No skills | −$0.003 (−0.103 to +0.210) | +10 s (+4 to +12) | +$0.036 (−0.009 to +0.355) | +4 s (−14 to +16) |
| Native skills | −$0.038 (−0.068 to +0.058) | 0 s (−5 to +14) | −$0.101 (−0.322 to +0.265) | +2 s (−19 to +16) |

- **Jev** adds $0.0012 to $0.007 to a session, less than 1% of Claude's list price except on the shortest one.
- **These are the times of a warmed-up plugin.** Every run, in all arms, waited 30 seconds between starting Claude Code and its first prompt, and no time includes that
  wait. It was added because in the first check the hook reached its deadline and added nothing, while the embedding model was still loading on this laptop ([D31](../docs/loop/BACKLOG.md)). A user who
  sends a prompt at once on such a machine can get no skills for it.
- **Agents open skills with loadout and hardly without it:** in 6 of 9 Sonnet and 5 of 9 Opus sessions, against 1 and 0 of 9 with native skills. That is use, not benefit.
- **Reading a listed skill from its folder never worked** (counted 2026-12-27): 9 tries in 8 turns, all refused, because the library is outside the project and nobody
  could answer the permission question. In 5 of the turns the agent went on to `load_skill`, which the harness had approved; in 3 it did not, each time after
  trying `writing-for-agents`, which was rated helpful there (the read targets are in the private streams). The text the hook gave named both ways. In Claude Code it now names only `load_skill` ([D33](../docs/loop/BACKLOG.md)); whether agents open more skills with it is not measured.
- **A slow machine loses the skills.** In one Opus run loadout's test suite took the processor, the hook hit its 20-second deadline and added nothing. The run was
  discarded and repeated; a user in that state gets no skills for that prompt.

**Limits.**
- One user, one repository, and that repository is loadout. The sessions are mostly planning, review and handoff work, where a skill for a document or a
  tool has little to do. Agents had no shell, web access or subagents; loadout's own search still asks Jev.
- Sonnet ran on 4c506bb and Opus on 9da50a0, so the models are not pooled. Opus's times were disturbed ([method](results/2026-12-26-c24-real-prompts/METHOD.md#second-part-2026-12-26-from-1400)).
- One run per cell. Claude rated the skills, and Claude wrote most agent briefs. Erik has not judged the packets.
- A packet can still show its arm by its style, or by the skill it followed.

**Cost:** Claude $67.50 at list price on the subscription (Sonnet $13.90, Opus $50.42 of which $5.64 discarded, ratings $3.15, checks $0.03), Jev $0.20, Codex
quota not priced.

## C23 (2026-12-26): new requests do not support moving to `jev-1.16.0`, in a study weaker than planned

C21's candidate, `jev-1.16.0` with a need gate of 0.3, against today's `jev-1.13.0` with 0.5, on
requests nobody has tuned on. [Method and rule](results/2026-12-26-c23-confirm/METHOD.md), committed before
any paid run. The rows describe `main` at `4c506bb`.

- **By the rule: do not switch.** Two of its four main checks fail, and the default stays `jev-1.13.0`.
- **This does not show that 1.16.0 is worse.** The judge gave a skill to 61 of 300 requests (20%), where the
  plan assumed 43%. At that size the rule would pass 25% of the time even if the versions were equal, simulated as if its
  checks were independent ([power](results/2026-12-26-c23-confirm/power-actual.txt)). They share requests, so probably more often. The burden of proof was put on the switch,
  because it buys no measured quality and, from 2027, no lower price.

| Short form, paired; the rule's checks | 1.13.0 | 1.16.0 | Gained / lost | Difference in points (95%) | Must exclude | |
|---|---:|---:|---:|---|---|---|
| 1. Skill needed: useful skill loaded | 37 of 61 | 38 of 61 | 3 / 2 | +1.6 (−5.5 to +8.7) | −10 | pass |
| 2. None needed: something loaded | 72 of 299 | 86 of 299 | 32 / 18 | +4.7 (+0.1 to +9.3) | +7.5 | **fail** |
| 3. Skill needed: useful skill loaded or offered | 39 of 61 | 42 of 61 | 3 / 0 | +4.9 (−0.6 to +10.6) | −10 | pass |
| 4. Skill needed: useful skill injected | 11 of 61 | 9 of 61 | 1 / 3 | −3.3 (−10.9 to +3.8) | −10 | **fail** |

- **Check 2** fails because more than 7.5 points of extra loads is not excluded. Whether 1.16.0 loads more at all is
  borderline: the interval clears zero by 0.1 point, and the sign test gives p = 0.065.
- **Check 4** fails on four requests that differ. With 61 requests it would fail 42% of the time between equal versions.
- **The full-length guard does not veto**, and says little: 30 of 140 requests need a skill. Useful loads 19 and
  19, loads or offers 22 and 20, injections 7 and 6 (1.13.0 first). C21's losses there (18 injections against 9 and 8 of 84) are
  neither confirmed nor ruled out.
- **Everyday requests:** 18 of 60 load something on both versions, 6 gained and 6 lost.
- **Answers vary:** a second 1.16.0 run on 90 requests loaded the same set on 84 (93%, 86–97).
- **Tokens do not differ:** about 28,600 Jev input tokens per decision on each. 1,000 decisions cost $1.20 on
  1.13.0, and $0.60 on 1.16.0 until 2026-12-31, then $1.20.

**Exploratory, not part of the rule** ([all tables](results/2026-12-26-c23-confirm/scores.md)):

- On the 239 seeded requests that need no skill, 1.16.0 loads something on 68 against 54 (26 gained, 12 lost, p = 0.034,
  uncorrected). C21 leaned the same way on short requests (10 gained, 3 lost).
- With the gate at 0.4, 1.16.0 has the control's counts on checks 1 and 2 (37 of 61, 72 of 299). That was read off
  these answers, so it would need new requests.
- On these requests 36% of 1.13.0's loads are useful (48 of 135) and 31% of 1.16.0's (48 of 154). C1's figures were higher, with other requests
  and an earlier judge, so the cause is not shown.

**Requests.** Codex (`gpt-6.2-sol`, medium) wrote 300 by C1's process and 60 everyday ones without seeing the library; 12
near-duplicates of earlier requests or of each other were replaced before routing. The short form decides (seeded median 26 words) because
people type short prompts; 140 also ran full-length (median 87).

**Limits.**
- Written by a model, one library, one judge (Claude Opus 5.6, which did not see which version chose what). Every load and offer is rated.
- "None needed" for the 60 everyday requests is the writer's instruction. The judge disagrees on 2; leaving them out changes nothing.
- Why fewer requests need a skill than in C1 is not shown: the requests, their form and the judge's version all differ.
- Whether the finished work changes is not measured.
- `scores.md` prints "a loss is shown" for check 2's interval alone; read it as the borderline result above.

**Cost:** Jev $0.96 (31.3 million tokens, from reported usage at the published prices; no keyword fallbacks), Claude $7.33 at list
price on the subscription, Codex quota not priced.

## F7 (2026-12-26): 80 candidates and 4 reread skills save 54% of the Jev tokens but lose useful skills on new requests

Plugin users pay TypeSafe for every routed prompt, so F7 asked which of its tokens can go. The setting that passed
on C1 dev failed its confirmation on C23's new requests. **The default stays at 200 candidates and 8 reread skills.**

### Confirmation on C23's requests

`jev-1.13.0`, gate 0.5, paired with C23's stored 1.13.0 rows; [rule](results/2026-12-26-c23-confirm/METHOD.md#f7-arm-planned-and-run-2026-12-26) written before the
run, [all tables](results/2026-12-26-c23-confirm/scores-f7.md). The arm ran on `main` at 9da50a0 and the control on 4c506bb; replayed with the stored
answers, both send the same 500 request bodies and decide the same.

| Short form, the rule's checks | 200 and 8 | 80 and 4 | Gained / lost | Difference in points (95%) | Must exclude | |
|---|---:|---:|---:|---|---|---|
| Skill needed: useful skill loaded | 37 of 61 | 31 of 61 | 1 / 7 | −9.8 (−18.2 to −1.1) | −10 | **fail** |
| None needed: something loaded | 72 of 299 | 61 of 299 | 9 / 20 | −3.7 (−7.3 to −0.2) | +7.5 | pass |
| Skill needed: useful skill loaded or offered | 39 of 61 | 32 of 61 | 0 / 7 | −11.5 (−19.1 to −3.5) | −10 | **fail** |
| Skill needed: useful skill injected | 11 of 61 | 12 of 61 | 2 / 1 | +1.6 (−4.8 to +8.3) | −10 | pass |
| Jev tokens per decision | 28,630 | 13,059 | | −54% | | |

- **This is a loss, not only a missing proof:** both failing intervals lie below zero.
- **The full-length guard passes** on 30 requests: useful loads 19 and 19, loads or offers 22 and 19 (0 gained, 3 lost).
- **The shorter candidate list left out the skill in most of these losses** ([trace](results/2026-12-26-c23-confirm/f7-losses.md), exploratory). In 6 of the
  7 lost short requests, and all 3 full-length ones, the skill that was useful before is at place 91 to 191 in loadout's own retrieval order, so Jev
  could not see it. In the seventh Jev reread the skill and decided otherwise. No run changed only one of the two settings, so their effects are not
  separated. C1 dev predicted that 3% of useful loads sit below place 80; here it is 6 of 37 (16%) on short requests.
- **100 to 150 candidates would leave out 4 to 2 of the 37**, by the same retrieval order.
- **Not tested:** 200 candidates with 4 reread skills, about 15% fewer tokens ($0.18 per 1,000 prompts at $0.042 per million).
- **Limits:** C23's, plus: skills nobody had rated, on 15 requests, were rated in a separate pass by the same judge.
  That pass was repeated, because the first one ran without the library; no count changed ([method](results/2026-12-26-c23-confirm/METHOD.md#f7-arm-planned-and-run-2026-12-26)).
- **Cost:** Jev $0.28 (6.6M tokens, no keyword fallbacks), Claude $1.22 at list price on the subscription, $0.22 of it for the discarded pass.

### The dev study that chose the setting

[Method](results/2026-12-26-f7-jev-tokens/METHOD.md), fixed after the offline part and before any paid call.

**Where the tokens go** (`jev-1.13.0`, C1 dev, 99 requests). Totals are the API's own counts. The parts
of a request are estimates from its characters, because TypeSafe publishes no tokenizer:

| Part | Tokens per prompt |
|---|---:|
| Wide request | 19,238 |
| of which 200 candidates, about 92 tokens each (measured on candidates 81 to 200) | about 18,300 |
| of which questions, tier, prompt and repository | about 900 |
| Close request | 8,830 |
| of which the 8 reread skills, each text sent three times | about 7,100 |
| of which questions, prompt and repository | about 1,700 |
| **Together** | **28,069** |

TypeSafe's docs (read 2026-12-26) name no price for cached input and no batch discount, so the only way to
pay less is to send less.

**What the cut could lose, offline.** The rank of each skill in loadout's own retrieval order, for the 30 dev
requests where C17's 1.13.0 run loaded a useful skill, and the 44 where the blind judge listed one (Wilson intervals):

| Requests left without one at | 25 | 40 | 60 | 80 | 100 | 150 | 200 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Useful skill loaded, of 30 | 33% (19–51) | 23% (12–41) | 7% (2–21) | 3% (1–17) | 0% (0–11) | 0% | 0% |
| Any skill the judge listed, of 44 | 36% (24–51) | 27% (16–42) | 14% (6–27) | 11% (5–24) | 9% (4–21) | 5% (1–15) | 5% (1–15) |

Jev's answers depend on the set it sees, so this is an upper bound on what survives. Replaying the close request
with 4 of its 8 skills loses no request's useful load or its last useful offer. It drops 3 to 5 of the 26 to 31 useful offers in a run.

**Paid check.** A is 80 candidates and 4 reread skills, both existing settings. B is 100 candidates, their descriptions cut
at 150 characters instead of 300, and 4 reread.

| C1 dev, `jev-1.13.0` | Today | A | B |
|---|---:|---:|---:|
| Tokens per prompt | 28,069 | **12,941 (−54%)** | 11,824 (−58%) |
| Cost per 1,000 prompts at $0.042 per million (at $0.021) | $1.18 ($0.59) | $0.54 ($0.27) | $0.50 ($0.25) |
| Useful skill loaded, of 44 that need one | 30 (68%, 53–80) | 31 (70%, 56–82) | 30 (68%, 53–80) |
| Useful skill loaded or offered, of 44 | 34 (77%, 63–87) | 33 (75%, 61–85) | 34 (77%, 63–87) |
| same, unrated skills counted as useful | 37 | 35 | 35 |
| Something loaded, of 55 that need nothing | 13 (24%, 14–36) | 11 (20%, 12–32) | 12 (22%, 13–34) |
| Requests with a skill injected, of 99 | 5 | 6 | 6 |
| Skills offered, all / useful | 126 / 26 | 73 / 20 | 68 / 23 |
| Routing time, median (p95) | 570 ms (982) | 437 ms (826) | 420 ms (855) |

| Against today, in points (95% interval; gained / lost) | A | B |
|---|---:|---:|
| Useful skill loaded | +2 (−5 to +10); 1 / 0 | 0 (−6 to +6); 0 / 0 |
| Useful skill loaded or offered | −2 (−10 to +5); 0 / 1 | 0 (−9 to +9); 1 / 1 |
| same, unrated counted as useful | −5 (−13 to +4); 0 / 2 | −5 (−15 to +6); 1 / 3 |
| Something loaded when none is needed | −4 (−12 to +5); 1 / 3 | −2 (−11 to +7); 2 / 3 |

- **Both pass the rule on dev, and the rule picks A**: B loads no more useful skills than A, saves only another 9% of A's tokens,
  and needs a code change.
- **On `jev-1.16.0` with the gate at 0.3, exploratory** ([why](results/2026-12-26-f7-jev-tokens/METHOD.md#corrections-dated)), against C17's two stored runs: useful loads 29 for A and 26 for B, against 29 and 28;
  useful loads or offers 31 and 31, against 32 and 32; needless loads 10 everywhere. B's drop is within the margin but points down
  (unrated counted as useful, 0 gained and 5 lost against run 1, p = 0.06).
- **Fewer skills are offered.** A lists 73 instead of 126 over the 99 requests, and 6 fewer known useful ones. Most requests keep another
  useful skill. With 4 reread skills a prompt can list at most 4, where it could list 7.
- **Without embeddings the cut costs more.** With keywords alone (no embeddings) in this library, 20% of the 30
  useful loads would sit below 80 candidates, against 13% below 200.
- **Skipping prompts before Jev: no safe rule found.** The hook already skips prompts under three words. C1 has no sessions, so
  repeated prompts could not be counted. A cutoff on embedding similarity picked in hindsight would skip 21 of 99 requests without
  losing a useful load, but it was chosen on the requests it is scored on.
- **A further saving, not tested as an arm:** when the wide answer gives "no skill needed" at least 0.5, leaving out the close request
  would have skipped it on 29 of 99 requests under A and lost no useful load or offer (11,547 tokens per prompt). It needs a new rule in code.

**Not shown:** that nothing is lost. 44 requests leave room for a loss of 5 points in useful loads and 10 to 13 in useful loads or
offers, and the arms were chosen on these same requests. Also not shown: `find_tools` and the launcher, which share the settings, short prompts, Jev's answers with a real repository in the request,
other libraries, and agents' results.

Setup: `main` at 4c506bb, 1,262 skills (31 manual-only), empty repository, embeddings on; today's control sent the same number of wide tokens
as C17's on all 99 requests; no keyword fallbacks in 495 decisions. C1 test was not scored. Cost: Jev $0.27 (7.7M tokens at the published prices;
the invoice was not checked). [Offline tables](results/2026-12-26-f7-jev-tokens/offline.md), [report](results/2026-12-26-f7-jev-tokens/report.md).

## E25 (2026-12-24): quality, speed, tokens, caching and cost of what is on main

Erik asked for an evaluation of the recent changes, with cache-aware tokens and total cost.
[Method](results/2026-12-24-e25-evaluation/METHOD.md), fixed before the runs, with its corrections.
Claude Code 2.1.357 on Windows, 1,204 skills (part A: 1,262), `main` at `9200812`.

- **loadout puts a useful skill in front of the agent far more often than the native listing:**
  17 of 20 prompts against 0 of 20 on Haiku 5.5, 8 of 10 against 0 of 10 on Sonnet 5.6. About half
  of that is available without a router, in an exploratory arm added after the native result: the
  native listing plus one instruction reached 9 of 20 on Haiku.
- **It keeps the prompt cache.** No session with loadout or the native listing lost a cached token between turns.
- **It costs less than a listing of this size, Jev included, except on Haiku in short chats.**
- **The hook takes a median of 1.5 to 1.7 s per prompt** in the sessions of parts B and D. Single hooks in B took 1.49 to
  2.67 s; in C, with two arms side by side, the median was 2.1 s and the longest 4.1 s. Two thirds of the
  median is starting a process, which later prompts no longer wait for since
  [D27](#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook).
- **A defect:** Claude Code cuts hook context above 10,000 characters to a preview. 48% of the
  library's skills are longer than that once wrapped, and loadout still counts them as delivered.

**Not shown:** whether the finished work is better. The outputs are stored for a judge of another
family; Codex is out until 2026-12-28. Codex as a host was not run.

### E25 A: `jev-1.16.0` on short prompts

`jev-1.16.0` is half the price of 1.13.0 until 2026-12-31. C19 left open whether it is safe on short
prompts. Test split of the C1 seeds (84 need a skill), and 90 everyday requests written to need none:

| Policy | Everyday: something loaded | Seeds: useful skill loaded | Gained / lost against today, both runs agreeing | Each run alone | Safe by the rule |
|---|---:|---:|---:|---:|---|
| 1.13.0, today | 26 of 90 (21–39%) | 47 of 84 (45–66%) | | | |
| **1.16.0, today's thresholds** | 13, 14 | 39, 37 | 3 / 11, p = 0.057 | 3 / 11, p = 0.057; 4 / 14, p = 0.031 | **yes, narrowly** |
| **1.16.0, need gate 0.3** | 26, 26 | 48, 48 | 4 / 3, p = 1.0 | 4 / 3, p = 1.0; 5 / 4, p = 1.0 | **yes** |
| 1.16.0, no gate | 36, 36 | 50, 50 | 5 / 2, p = 0.453 | 5 / 2, p = 0.453; 6 / 3, p = 0.508 | no |
| 1.16.0, no gate, P(exact) ≥ 0.5 (C19's choice) | 48, 50 | 52, 52 | 5 / 1, p = 0.219 | 6 / 1, p = 0.125, both | no |

**Corrected 2026-12-26.** The method registered the blind labels, but the script let C1's later ratings win over
them. Those cover only what 1.13.0 loaded, which favours it. The table now uses the blind labels, and **two policies pass
the rule, not one**. The rows are unchanged. The earlier scoring, kept as a sensitivity check that was not registered:

| Later ratings first | Seeds: useful skill loaded | Gained / lost, both runs agreeing | Safe |
|---|---:|---:|---|
| 1.13.0, today | 50 of 84 | | |
| 1.16.0, today's thresholds | 40, 38 | 2 / 12, p = 0.013 | no |
| 1.16.0, need gate 0.3 | 50, 49 | 3 / 3, p = 1.0 | yes |
| 1.16.0, no gate | 52, 51 | 4 / 2, p = 0.688 | no |
| 1.16.0, no gate, P(exact) ≥ 0.5 | 53, 53 | 4 / 1, p = 0.375 | no |

- **Passing does not make 1.16.0 with today's thresholds a candidate.** It misses significance by little, fails
  in the second run alone, and on C1's full-length test requests it loads a useful skill on 42 and 42 of 84 against 58 (gained 2,
  lost 18 in each run, p < 0.001).
- The rule asks two runs to agree against one control run, so gains and losses are not equally likely when nothing
  differs. It stays as registered; the tests of each run alone do not have that flaw.
- Two numbers are the two runs. With gate 0.3 no loss is shown on C1's full-length test requests either, from C17's stored
  sweeps: 54 and 52 of 84 against 58 (gained 2, lost 6, p = 0.289; gained 2, lost 8, p = 0.109; later ratings first,
  57 and 56 against 60). Needless loads are 24 and 26 against 28 of 117.
- On the 117 seeds that need no skill, gate 0.3 loads something on 32 and 32, against 25 today (gained 10,
  lost 3, p = 0.09). The rule does not cover these. "Safe by the rule" means no significant loss of useful
  loads and at most 5 points more everyday loads; it does not show that the two are equivalent.
- Gate 0.3 is one of two candidates out of four that passed, on these same test requests. It is not confirmed on
  fresh ones.
- C19's choice loads something on more than half of the everyday requests, so **it should not ship**.
- 29% of everyday requests load something today. Generic skills do it: `git-workflow-and-versioning` on
  8 of the 26. The label "needs none" is the writer's instruction, and the git prompts are debatable.
- Both Jev requests together take 0.53–0.60 s at p50 and 0.9–1.3 s at p95, for about 28,000
  tokens. The versions do not differ visibly.

[Full table](results/2026-12-24-e25-evaluation/short.md).

### E25 B: six cached turns on Claude Code (F1)

Haiku 5.5, median of three sessions per arm:

| Per session | No skills | Native, 1,204 skills | loadout, same skills |
|---|---:|---:|---:|
| First request, input tokens | 10,842 | 23,775 | 11,000 |
| Input tokens, all six requests | 72,972 | 149,713 | 79,271 |
| of which read from cache | 70,134 | 147,063 | 74,303 |
| Largest shortfall in cached tokens between two turns | 0 | 0 | 0 |
| Time to first token per turn | 2.1 s | 2.0 s | 3.7 s |
| Input cost, Haiku 5.5 | $0.0033 | $0.0065 | $0.0038 + $0.0072 Jev |
| Input cost, Sonnet 5.6 | $0.061 | $0.118 | $0.070 + $0.007 Jev |
| Input cost, Opus 5.6 | $0.121 | $0.236 | $0.140 + $0.007 Jev |

- The shortfall is each session's largest, then the median. No loadout or native session had any. One of the three
  measured sessions without skills read one token less than expected on four of its five later turns.
- Costs price Haiku's token buckets at each model's list price (1-hour writes, no prefix cached
  beforehand). Only Haiku ran. On Haiku, Jev costs more than the model's input.
- The saving is all in the first request. Requests 2 to 6 together cost more with loadout than with the native
  listing: Haiku $0.0076 against $0.0018, Sonnet $0.031 against $0.023, Opus $0.056 against $0.046. Most of the
  difference is Jev, about $0.006 (5/6 of the session's). On Sonnet and Opus the text loadout adds costs more too.
- loadout's two tools add 156 tokens to the first request with Claude Code's default tool search, and
  695 without it ([probe](results/2026-12-24-e25-evaluation/prefix-probe-haiku.json); the same on Sonnet).

### E25 C: which skills reach the agent

C1 test requests, one run per arm and prompt, blind labels. *In context* means opened or injected.

| | Native | Native + one instruction (exploratory) | loadout |
|---|---:|---:|---:|
| Haiku: useful skill in context, when needed | 0 of 20 (0–16%) | 9 of 20 (26–66%) | **17 of 20** (64–95%) |
| Haiku: any skill, when none needed | 0 of 8 | 1 of 8 | 2 of 8 |
| Sonnet: useful skill in context, when needed | 0 of 10 (0–28%) | not run | **8 of 10** (49–94%) |
| Sonnet: any skill, when none needed | 0 of 2 | not run | 2 of 2 |

- Paired against native: 17 to 0 on Haiku (p < 0.001), 8 to 0 on Sonnet (p = 0.008). The native arm can
  open skills here: it did when a prompt named one or asked for one
  ([control](results/2026-12-24-e25-evaluation/native-control.json)).
- **The instruction explains part of the gap.** It read "Before starting on a request, check whether an
  installed skill fits it. If one does, open it with the Skill tool first." loadout still did
  better, 9 to 1 (p = 0.021). This arm was added after seeing the native result.
- C1's requests are long (median 100 words). With 1,204 skills, a native listing shows mostly names.

| loadout minus native, median of pairs (95% bootstrap) | Haiku, 28 pairs | Sonnet, 12 pairs |
|---|---:|---:|
| Cache-weighted input tokens (write 2×; read 0.1× on Haiku, 0.05× on Sonnet) | −35,579 (−41,829 to −25,341) | −20,461 (−23,174 to −14,784) |
| Model requests | +2 (1 to 3) | +1 (1 to 2) |
| Wall time | +2.1 s (−11.6 to 5.1) | +5.3 s (1.8 to 11.3) |
| Claude and Jev, per run | −$0.0018 (−0.0039 to −0.0009) | −$0.038 (−0.050 to −0.022) |

- The saving is the native listing's cost, so it shrinks with the library. A small library was not tested.
- Of the 28 runs that called `load_skill`, 20 called `ToolSearch` first: 18 of 18 on Haiku, 2 of 10 on
  Sonnet. In the other eight Sonnet runs the first `load_skill` call failed; six then called `ToolSearch`
  and two did not ([output](results/2026-12-24-e25-evaluation/analyse.md)).
- Five native Sonnet runs hit the subscription limit and were repeated two hours later.

### E25: injected skills that Claude Code cuts

Claude Code's hook context is [capped at 10,000 characters](https://code.claude.com/docs/en/hooks) (read
2026-12-24); above it the model gets a file path and a 2,000-character preview. loadout allows 12,000 per skill.

- Live check, with a code word at the end of the skill. Sonnet repeated it in 4 of 4 runs up to 9,125
  characters and in 0 of 6 from 10,125 to 12,125 ([rows](results/2026-12-24-e25-evaluation/inject-cap-sonnet.json)).
  Haiku repeated it in only 1 of 4 below the cap and 0 of 6 above, so its answers show little
  ([rows](results/2026-12-24-e25-evaluation/inject-cap-haiku.json)). Two more runs per model, at 13,361
  characters, do not count: loadout's own limit had already cut the code word.
- Input tokens show the cut on both models. From 9,125 to 10,125 characters the request shrank from 5,486 to
  at most 3,619 tokens on Haiku, and from at least 5,286 to at most 3,422 on Sonnet.
- 585 of 1,231 skills (48%) exceed the cap once wrapped, and so do 24 of the 57 injections in three
  stored 1.13.0 sweeps ([sizes](results/2026-12-24-e25-evaluation/injection-size.txt),
  [script](results/2026-12-24-e25-evaluation/injection-size.ts)).
- loadout records the skill as injected, so it is not injected again in that session.

### E25 D: a prompt hook on the running server (D27)

The same six prompts inside Claude Code, four sessions per arm, p50 / p95:

| | Today: a process per prompt | `mcp_tool` hook on the running server |
|---|---:|---:|
| Hook, first prompt | 1,558 / 1,756 ms | 1,432 / 2,353 ms |
| Hook, later prompts | 1,530 / 1,986 ms | **564 / 804 ms** |
| Time to first token, later prompts | 3,090 / 4,801 ms | 2,609 / 4,418 ms |

- What remains is almost all Jev. All 48 hooks succeeded; 9 of 24 on the server and 8 of 24 as a process
  returned context. Whether the model received it was not recorded.
- The routing tool shows up in the model's tool list and adds 14 tokens. Hiding it with a permission
  rule (`warm-hook.ts --deny`) has no committed rows, so it is not shown.
- Not tested: a server that is not ready at the first prompt, SessionStart, the trial journal, and Codex.
  The `hook-latency.ts` runs that the method planned on WSL and Windows were dropped.
- Scratch prototype ([warm-server.ts](results/2026-12-24-e25-evaluation/warm-server.ts)), not product code.

### E25: repository checks

At `9200812`: typecheck clean, 1,602 tests passed and 156 skipped, build clean, package 95 kB.
`npm audit --omit=dev` reports four advisories. One is critical: `cross-spawn` below 7.1.1, command
injection on Windows, reached through the MCP SDK's stdio client that the gateway uses.

**Spend.** Jev about $1.10 with 1.16.0's discount. Claude about $7.70 at list price, on subscription
quota, $6.64 of it in the committed rows.
Rows, scripts and outputs: [results/2026-12-24-e25-evaluation/](results/2026-12-24-e25-evaluation/).

## D27 results (2026-12-24): the running server answers the prompt hook

The plugins now send each prompt to their running `loadout mcp` server and to
`loadout hook` at once, and the first to claim it answers
([how](../docs/hook.md#two-handlers-per-prompt)). Measured in Claude Code 2.1.357 with
the shipped plugin, before (`main` at `9200812`) and after: E25's six prompts per session
(three that need a skill, three that do not), Haiku, real Jev, the 1,204-skill library,
arms interleaved. One Windows 11 laptop on mains, shared with other agents' work. The wait
runs from the first handler's start to the last one's end. Nearest-rank percentiles, ms.

| Arm | Sessions | First prompt, sent at once: p50 (max) | Later prompts: p50 / p95 |
|---|---:|---:|---:|
| Before: a process per prompt | 6 | 1,543 (1,879) | 1,493 / 1,856 (n = 30) |
| After: server and command | 6 | 868 (2,100) | 643 / 885 (n = 30) |
| Server without the command, not shipped | 6 | 896 (1,050) | 690 / 983 (n = 30) |

| Arm | Sessions | First prompt, 6 s after start: p50 (max) | Later prompts: p50 / p95 |
|---|---:|---:|---:|
| Before | 6 | 1,522 (1,686) | 1,469 / 1,687 (n = 30) |
| After | 6 | 845 (875) | 680 / 940 (n = 30) |

- **The fallback costs no measurable wait.** The command that loses a prompt was done after
  176 to 179 ms at p50 and 202 to 210 ms at p95, well before the server had Jev's answer. It
  still costs a process start per prompt. For a follow-up ("go on"), which needs no Jev, the
  command is the whole wait, as before.
- **What is left is mostly Jev.** In one run with a stand-in that takes 270 ms per request, the
  server added about 150 ms, half of it to scan the library (rows not kept).
- **Same routing.** For 30 prompts, `main`'s command and the new server sent Jev
  byte-identical requests and returned identical output
  ([same-requests.ts](results/2026-12-24-d27-warm-hook/same-requests.ts)). With the real Jev the arms
  still differ in how many prompts got context (18, 13 and 16 of 36 in the first run; 13 and
  13 in the second), mostly on one prompt. The identical requests point to Jev's own variation.
- **Requests and cache.** The hook's tool was listed in no session. With the first prompt
  sent after six seconds, the first request was 11,028 tokens in all 12 sessions of both arms,
  and against a stand-in for the model it was byte-identical in both, ids aside. Sent at once, it was
  10,988 tokens in five of six sessions before and 11,027 after: Claude Code sometimes builds it
  before the server has connected and then says so instead of listing the server's two
  tools. That also happened to `main`. In `"trial": "shadow"` the first request was
  byte-identical, ids aside, to that of a session without loadout.
- A repeat at `e38d22f`, after Codex was added: two more sessions per arm, later prompts 1,440 / 1,929
  before and 672 / 778 after (n = 10). Review fixes after that commit were not timed: the model
  now loads at start only with a key and an index, which these runs had, and git gets one more option.

Behaviour checked with [host-checks.ts](results/2026-12-24-d27-warm-hook/host-checks.ts): the real
hosts, headless, with stand-ins for the model and Jev, at no cost
([rows](results/2026-12-24-d27-warm-hook/host-checks.json)). A Claude Code session had two prompts to
route and a follow-up, a Codex one had one prompt. Outside shadow, each prompt to route got context exactly once,
from two Jev requests.

| Setup | Hook errors | Hook's tool in the model's request |
|---|---|---|
| Claude Code 2.1.357, shipped plugin; also with the server's handler alone | none | no |
| new plugin, `main`'s loadout | every prompt: `Tool route_prompt not found` | no |
| `main`'s plugin, new loadout | none | no |
| server cannot start | every prompt: `not connected` | no |
| server 5 s late, its handler alone: the prompt waits | none | no |
| server 12 s late, hook timeout cut to 3 s: the command answers | `not connected` | no |
| Claude Code 2.1.345 | none | no |
| Claude Code 2.1.270 | none | **yes** |
| Claude Code 2.1.117, before `mcp_tool` hooks: the command answers | none | **yes** |
| Codex 0.179.0, shipped plugin; also with the server's handler alone, and with `main`'s loadout | not recorded | no |
| Codex 0.160.1 | not recorded | no |

- When the stand-in model called the hidden tool in 2.1.357, with a permission rule allowing it, no
  Jev request followed.
- In an earlier probe, a hooks file with an `mcp_tool` handler made 2.1.117 drop the command hook in the
  same file too, so the new handler has a file of its own.
- Hook trust was bypassed in the Codex runs.
- **Exactly once needs the prompt's text as well as its id** (2026-12-25, rows named "exactly once"). The id names a turn:
  in Claude Code 2.1.358 a prompt sent while a tool ran came with the first prompt's `prompt_id`, and Codex's
  [own test](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/tests/suite/hooks.rs) expects one
  `turn_id` for three prompts. With the id alone, the second would have been dropped; both were routed.
  The text reached both handlers alike in Claude Code; the Codex rows do not record which handlers ran, so there it is inferred. One prompt with line breaks, CRLF, non-ASCII, quotes, backslashes, `$&` and a
  literal `${cwd}` was routed once in Claude Code 2.1.358, 2.1.345 and 2.1.270 and Codex 0.180.0. In a first
  Codex run the server had not connected when the prompt was sent, so that row shows the command alone.
  Claude Code 2.1.358 and Codex 0.180.0 did not list the hook's tool either.

**Not shown:** interactive sessions, how a hook error looks there, a compaction, Linux, macOS,
and any timing or live model turn in Codex.

Raw rows, without text: [results/2026-12-24-d27-warm-hook/](results/2026-12-24-d27-warm-hook/), from
[measure.ts](results/2026-12-24-d27-warm-hook/measure.ts). Cost, with an 18-prompt pilot whose
rows were not kept: Haiku $0.12 at list price ($0.11 in the rows); Jev about $0.27, estimated from one
routing's $0.0012 and 224 routings (204 in the rows, 18 in the pilot, two single `loadout route` calls).

## E23 (2026-12-24): runs where a failed hook would have gone unnoticed

`loadout hook` exits 0 when it fails or reaches its 20 s deadline, and says so
only on stderr. Until E23 neither [ab.ts](ab.ts) nor [invoke.ts](invoke.ts)
read those notes, so such a run would have counted as a loadout run. Both now
reject it. The table describes what each harness could detect; it does not show
that any hook failed.

| Committed study | What the harness checked about the hook | Loadout rows with the hook's context |
|---|---|---|
| [Search tool + prompt hook](#do-agents-use-what-they-are-given) (2026-10-07) | nothing; rows have no hook record | not recorded |
| C8, hook-only plugin (2026-10-12) | invocation count, not its success | 10 of 10 |
| [D13](#the-plugin-with-its-mcp-server-d13-2026-11-03), plugin with MCP server (2026-11-03) | invocation count, not its success | 10 of 10 |
| [C14 pilot](#c14-results-2026-10-26-codex-luna-pilot-inconclusive) (2026-10-26) | exit status and keyword notes, not the failure or deadline note | 4 of 6 measured |
| [C14 rerun](#c14-rerun-2026-10-26-codex-luna-with-the-fixes) (2026-10-26) | the same | 3 of 6 measured |
| [C15 primary](#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex) (2026-11-04) | the same | 6 of 20 measured |
| C15 secondary (2026-11-04) | the same | 4 of 10 measured |

- A row with context had a hook that neither failed nor hit its deadline: at
  these runs' commits, `runHook` printed its context as its last step, and the
  failure and deadline paths printed nothing to stdout. C8's commit is not
  recorded; `main` before and after that run behaved this way.
- A row without context cannot be told apart: the hook adds nothing on purpose
  too. The harnesses did not keep its stderr.
- `invoke.ts` did not look for the no-key or keyword-fallback note either.
- The D11 follow-up timings of 2026-10-08 (`followup-*.txt` in
  [results/2026-10-08-hook-phases/](results/2026-10-08-hook-phases/)) record
  durations only, so a failing hook would have been timed as a success. The
  [hook-latency.ts](hook-latency.ts) runs could detect one: it requires exit 0
  and empty stderr.

## D29 (2026-12-24): injected skills stay within the hosts' hook cap

Both hosts give the model a preview of hook context over a limit (docs read 2026-12-24): Claude Code
[over 10,000 characters](https://code.claude.com/docs/en/hooks), Codex
[over about 2,500 tokens](https://learn.chatgpt.com/docs/hooks#large-hook-output), which 0.179.0
[counts as UTF-8 bytes / 4](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/utils/string/src/truncate.rs).
The hook allowed 12,000 characters per skill and added the list on top. Its whole context now stays
within 10,000 bytes, and it points the agent to `load_skill` for a skill that does not fit whole.

One made-up skill (ASCII) with a codeword in its last line, named in the prompt, two runs per size and
model. Claude Code 2.1.357 on Windows, keyword routing, no Jev:

| Hook context | How the skill arrives | Haiku 5.5 gave the codeword | Sonnet 5.6 gave the codeword |
|---|---|---:|---:|
| 10,000 characters | injected, no MCP server attached | 2 of 2 | 2 of 2 |
| 798, skill one character longer | pointer, then `load_skill` | 2 of 2 | 2 of 2 |
| 798, skill of 11,000 characters | pointer, then `load_skill` | 2 of 2 | 2 of 2 |

- The prompts asked for the skill by name. How often an agent follows the pointer when the router
  picked the skill is not measured. Each load took two more tool calls, `ToolSearch` and `load_skill`.
- In the real library, 593 of 1,231 automatic skills (48%) do not fit with their wrapper alone. Next to a
  list of 1,000 bytes it is 670 (54%), of 2,000 bytes 769 (62%). The hook points to those
  ([count](results/2026-12-24-d29-injection-cap/size.json)).
- Not shown: Codex in a live session, or whether finished work improves.
- Discarded, rows not kept: a Haiku pass whose pointer runs had no MCP server through a harness mistake
  (0 of 4), and one in which a run called `load_skill` for a skill it already had, so the injected case
  now runs without the server. A third Haiku pass, with the same outcomes, was replaced after the limit
  changed from characters to bytes. The Sonnet rows are from before that change, which ASCII text does not see.
- Cost: $0.14 of Claude at list price, $0.12 of it in the rows. [Script and rows](results/2026-12-24-d29-injection-cap/).

## F3 (2026-12-24): loading `load_skill` upfront saves a request; not adopted, inconclusive on skill opening

Claude Code defers MCP tools, so an agent calls `ToolSearch` before its first `load_skill`. A tool can opt
out with `_meta: {"anthropic/alwaysLoad": true}` ([docs](https://code.claude.com/docs/en/mcp)).
[Method and rule](results/2026-12-24-f3-load-skill-upfront/METHOD.md), fixed before the runs. Claude Code
2.1.357 on Windows, 1,204 skills, `main` at `9200812`, the hook on.

**Not adopted under the rule as written; nothing in `src/` changed.** The rule allowed a net loss of one useful
skill per split. On test the change lost two and gained none. That may be chance (p = 0.50): 18 prompts cannot
settle it.

**Inconclusive:** the one failed criterion flips when skills cut by the host's cap are not counted. Claude Code
shows the model only a preview of hook context over 10,000 characters, and the rule's measure counts an injected
skill even then. On test prompt `c1-ml-02` both contexts were 13,713 characters: today's arm never opened
`scikit-learn`, the upfront arm did. Counting only skills that arrived whole or were opened, test is 15 of 18
today and 14 upfront, one gained and two lost: a net loss of one, which the rule allows. Dev does not change.
This count was added after review and does not replace the rule. Rerun after
[D29](https://github.com/erik-hedstrom/loadout/pull/108).

| Haiku 5.5, `load_skill` upfront against today | Dev, 24 prompts | Test, 24 prompts |
|---|---:|---:|
| Useful skill in context, when needed: today, upfront | 12, 13 of 18 | 16, 14 of 18 |
| ...gained / lost | 2 / 1 | 0 / 2 |
| Sensitivity, skills cut by the host's cap not counted: today, upfront | 12, 13 of 18 | 15, 14 of 18 |
| ...gained / lost | 2 / 1 | 1 / 2 |
| Any skill, when none needed: today, upfront | 1, 0 of 6 | 3, 3 of 6 |
| Runs that opened a skill: today, upfront | 16, 13 | 16, 16 |
| `ToolSearch` calls: today, upfront | 19, 2 | 20, 4 |
| Requests until the skill arrives | −1 (−1 to 0) | −1 (−2 to −1) |
| Time until the skill arrives | −0.57 s (−1.30 to −0.33) | −1.67 s (−2.52 to −0.23) |
| Wall time, whole run | +3.1 s (−1.4 to 6.7) | +1.3 s (−0.2 to 17.3) |
| Claude and Jev, per run | +$0.0004 (−0.0002 to 0.0011) | +$0.0001 (−0.0006 to 0.0024) |

Differences are medians of pairs with a 95% bootstrap interval; the two "until the skill arrives" rows use the
13 and 14 pairs where both arms opened one.

- **Prefix cost.** `load_skill` alone adds 211 tokens to the first request, both search tools 539. No cached token
  was lost between requests in any run.
- **The detour goes away, the run does not get shorter.** The request and the second or so it takes are saved. Whole-run
  time and cost show no gain, and their intervals are wide: they depend on how much the agent writes.
- **Both tools upfront** failed the rule on dev: whole runs took longer (+3.9 s, 1.8 to 21.4) and the skill did not
  arrive reliably sooner.
- **Sonnet 5.6**, eight dev prompts, stopped when the skill arrived: `ToolSearch` came first in 7 of 7 openings
  today and in 1 of 7 upfront, and the skill arrived 1.09 s sooner (0.40 to 6.51, six pairs).
- **Exploratory.** Jev does not answer identically each time, so the hook offered the two arms different skills in 11 of 48
  pairs. In the other 37 the change gained no useful skill and lost two, one per split. The second test loss
  (`c1-data-07`) came where the hook offered `xlsx` to today's arm and nothing to the other, so the change may not be
  to blame. The rule counts it all the same.
- **When the server is late.** If the plugin's server is still connecting at the first request, the opt-out does
  nothing. That happened without the hook. With it, the first request was 211 to 250 tokens larger in both probes, as
  expected if `load_skill` was in it
  ([with](results/2026-12-24-f3-load-skill-upfront/plugin-probe.json),
  [without](results/2026-12-24-f3-load-skill-upfront/prefix-probe.json)).

**Break-even**, if opening were intact. It is a model from Haiku's token counts, not a measured saving:

| Prices | Added, per 1,000 sessions | Share of sessions that must open a skill |
|---|---:|---:|
| Haiku 5.5 | $0.05 to $0.10 | 9% to 25% |
| Sonnet 5.6 | $0.95 to $1.46 | 9% to 25% |
| Opus 5.6 | $1.90 to $2.91 | 9% to 25% |

The ranges cover sessions of 6 and 30 requests, and for the share also the smallest and the median detour. The
median also holds a parallel `Glob` that both arms make, so 9% is optimistic. The prefix counts as uncached, with 1-hour
writes. A user who never opens a skill pays the middle column and gets nothing for it.

**Not shown:** whether finished work is as good (it needs a judge of another family; the
[outputs](results/2026-12-24-f3-load-skill-upfront/outputs/) are kept), whole Sonnet runs, any Opus run, and Codex. Codex
0.179.0 listed the tool with the field and without an error
([probe](results/2026-12-24-f3-load-skill-upfront/codex-probe.json)); no model call was made there.
Cost: Claude $2.29 on Haiku and at least $0.26 on Sonnet, whose output was not reported; Jev $0.20.
[Full analysis](results/2026-12-24-f3-load-skill-upfront/analysis.md).

## B12 method: native listing remeasurement

Harness added 2026-10-28; [results](#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts). B1's generated-name
measurement remains historical evidence in its original scope.

`bench/listing.ts` installs placeholder-only skill prefixes of size 0, 50,
250 and the full valid library in deterministic name-hash order. Two
sequential fresh sessions per arm use the fixed B1 no-tool prompt. Claude
uses B1's isolated Skill-only argv for size arms, then a separate default-tools
pair without MCP versus loadout's lexical MCP with a temporary home and the
full sanitized library. Codex uses ephemeral exec sessions. Versions, models,
counts and four usage buckets are recorded; no context or ambient plugin
names are retained. Claude's init counts are discovery, not description
visibility. Codex initial-list visibility is not exposed and remains unknown.

Current host documentation describes [Claude's listing budget](https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short)
and [Codex's listing budget](https://learn.chatgpt.com/docs/build-skills).
These motivate the size arms; a token plateau alone does not establish its
cause. Claude's default tool search can defer MCP schemas, so the MCP pair
records ToolSearch presence, expected loadout tools in init and connection
status. Cache hits are observed, not assumed from call order. No quality,
router or model-tier claim is tested.

[Run instructions and limits](README.md#b12-native-listing-remeasurement).

<a id="b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts"></a>

## B12 results (2026-10-28) on Claude Code 2.1.308 and Codex 0.163.0

These are historical first-request measurements. Since 0.176.0,
[Codex CLI lists names and locations by default](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli)
and omits descriptions. Neither B12 nor C15 measures the cost of that default.

Raw rows: [Claude](results/2026-10-28T03-49-08Z-b12-listing-claude/rows.jsonl),
[Codex](results/2026-10-28T04-01-09Z-b12-listing-codex/rows.jsonl). Each
session sent one "Reply with exactly OK" request; two fresh sessions per arm.
Skills carried real names and descriptions from the 1,262-skill library (1,235
valid and distinct) with placeholder bodies. Input is uncached plus cache-write
plus cache-read tokens. All 20 calls were valid, and both sessions of every arm
had the same input total. The Claude skill arms ran B1's isolated
configuration with built-in tools removed (`--tools Skill`); the MCP pair
below ran with the default tools. The Claude rows came from the harness at
bd01181, the Codex rows from 376b0a6 (which added the budget-notice parsing).

| Skills installed | Claude Code 2.1.308, Haiku | Codex 0.163.0, gpt-6-luna |
|---|---:|---:|
| 0 (baseline input) | 5,746 | 13,020 |
| 50 | +8,049 | +4,484 |
| 250 | +9,668 | +6,226 |
| 1,235 | +15,030 | +6,744 |

- **First request in each fresh session.**
  50 skills added 8,049 input tokens in Claude Code and 4,484
  in Codex. From 250 to 1,235 skills, Claude Code grew by 5,362 tokens (about
  5.4 per added skill) and Codex by 518.
- **Codex drops skills.** With the 1,235 probe skills installed, Codex
  reported that it removed every skill description and left 888 skills out of
  the model-visible list. Its catalog may also hold built-in or ambient skills
  that were not counted, so how many probe names remained is not shown. At 50
  and 250 skills it reported nothing. Claude Code reports no such notice. Its init listed all
  1,235 probe skills, which shows discovery, not what the model saw.
- **Caching.** Claude Code's second session read almost the whole prompt from
  cache (20,774 of 20,776 tokens at 1,235 skills). Codex reported 11,392 cached
  tokens in both sessions of every arm, so the listing was not reported as
  cached across separate ephemeral sessions. Caching within one session is not
  measured here.
- **loadout's own tools.** With Claude Code's default tools (ToolSearch
  present), adding loadout's MCP server (lexical, with the full library behind
  it) raised input from 15,536 to 15,694, **+158 per request**. Init listed
  `find_tools` and `load_skill`. For default-tools sessions this replaces B1's
  +546, which was measured with built-in tools removed (`--tools Skill`), where
  tool search cannot defer. In Codex, loadout's tool cost is not measured.
- **Compared with B1.** B1 listed generated names on an older Claude Code: +477
  tokens at 50 skills, rising to +12,283 at 1,232. With real names and
  descriptions the cost arrives far earlier (+8,049 at 50). The two figures
  come from different tool configurations (skill arms `--tools Skill`, MCP
  pair default tools), so a matched default-tools comparison of loadout's tools
  against 50 native skills is not shown.

Not shown:
- what loadout's hook adds per routed prompt in these hosts. The
  [C14 rerun](#c14-rerun-2026-10-26-codex-luna-with-the-fixes) saw 1,006 to
  3,211 characters on the prompts where it fired;
- the cost of a whole multi-turn session;
- other models, whose context windows set different budgets;
- whether hiding skills from the native listing keeps task quality.

Spend:
- 12 Haiku and 8 Luna calls with committed rows;
- 7 Luna calls in a first Codex run, stopped when the harness rejected Codex's
  budget notice, and one diagnostic Luna call;
- the uncommitted sandbox pilot: 12 Haiku and 10 Luna calls.

All on the subscriptions. No Jev.

## B1 method (preregistered)

Revised 2026-10-07 after PR #6 round 4, before any paid call. Results: [B1 results](#b1-results-2026-10-07-what-installed-skills-cost-per-request).

- Prompt: `Reply with exactly OK. Do not use tools, skills, commands, agents, or external services.`
- Named arms: baseline, obra/superpowers, anthropics/skills, skills.sh snapshot, pbakaus/impeccable, whole library, loadout MCP.
  “top50” means the first 50 saved rows by rank, including gaps, each matched to local provenance.
- Cap arms: Codex prefixes of one sorted, validated corpus at 16, 64, 256, 1024,
  omit sizes >= corpus size; full library is the final superset. Named packs supply deltas, not cap evidence.
- Two fresh Claude sessions per named arm, haiku: **14 paid CLI calls**. Codex paid
  runs are deferred on codex-cli 0.160.1 until unified_exec can be disabled.
  If all Codex gates pass, up to 22 additional gpt-5.6-luna calls (36 total); no default confirmations.
- `node --import tsx bench/overhead.ts --plan --library <dir>` prints argv/cwd, free/paid counts without running processes; retains temp files.
- Codex 0.160.1 measures **offline rendered-prompt characters and visible skill counts**, not tokens while paid runs are deferred.
  Characters are joined input_text blocks (UTF-16 length).
  Each arm saves copied/rejected, discovered/visible counts, context SHA-256 and AGENTS flag.
  Never retain context text/errors. Save offline rows despite refusal; disabled features must all read false for paid Codex. Claude runs independently.
  Shared model/sandbox/MCP/features apply to exec, prompt-input and model-free skills/list.
- Loadout MCP is required=true; Codex must expose find_skills/load_skill. Failed startup/discovery
  prevents a valid row. Free app-server queries create no threads/turns.
- Claude baseline is the **isolated CLI configuration**: `-p --output-format stream-json --verbose --no-session-persistence --restricted --setting-sources '' --settings '{"disableAllHooks":true}' --strict-mcp-config --mcp-config '{"mcpServers":{}}' --tools Skill --model haiku`.
  Record actual plugins, skills, slash commands and MCP names/statuses from init, including anything still loaded (such as synced plugins).
  Treatments add the b1 text plugin or loadout MCP; all remaining inventory must match baseline. Count pack skills by b1: prefix.
  Codex's ambient baseline with the explicit overrides above is separate from this Claude baseline.
  Baseline pair then smallest copied pack pair: both need discovered b1: skills and positive paired input deltas before other Claude arms.
  Reject zero-discovery treatments. No init-only offline CLI is documented; safe-mode pack compatibility is unverified.
  Claude missing entries are **omitted, cause unverified**; init does not prove visibility.
- Codex caps require nested discovery success and fewer visible than discovered; a character/token
  plateau alone proves nothing. Reported 2% context / 8,000-character fallback budget:
  https://developers.openai.com/codex/skills (not reverified offline).
- Codex superpowers must increase visible count, and input if paid. Claude input sums uncached/cache creation/cache read; retain numeric modelUsage
  per model. Codex total includes cached input. Preserve first/second counters. Costs in analysis; no population claim/intervals from pairs.
- Confined manifests need name/description; reject invalid files, escape/frame text, strip hooks.
  Exclude links, scripts, references, commands/agents and pack MCP/LSP servers: starting those executes downloaded code (AGENTS rule 5).
  Loadout uses repo code, a temp text library, lexical routing, no embeddings or Jev calls.
- Store sanitized rows/preflights under bench/results/<timestamp>-overhead, never transcripts/env.
  No config edits or credential copying. Host-owned state: Claude adds temp-cwd entries to
  ~/.claude.json; Codex writes logs. Outcome quality is not measured.

## B7 method (not run yet): what configured MCP servers cost per request

No measurement exists for this study; this section holds the method only, and
the harness is `bench/mcp-overhead.ts` (plan, estimate and decisions in the
backlog, B7).

- Fixture stdio MCP servers (issue tracker, database, browser, docs shapes) in
  three configurations: 1 server (10 tools), 5 (110), 20 (485).
- Claude Code, haiku, isolated configuration as in B1 but without `--tools`, so
  the built-in tool search tool is not removed. Arms: no MCP; native with
  `ENABLE_TOOL_SEARCH` default, `false` and `auto`; the servers behind
  loadout's gateway (default and `false`). Codex: no MCP, native, gateway.
- No ambient Claude plugins: every run gets a fresh empty `CLAUDE_CONFIG_DIR`
  under the work root and requires `CLAUDE_CODE_OAUTH_TOKEN` for Erik's personal
  subscription. Init must report `plugins: []`; missing, malformed or non-empty
  plugins refuse the measurement, regardless of where plugin files live.
- Two fresh sessions per arm, strictly one command at a time, every command of
  every arm in one working directory that is emptied before it (both hosts put
  the working directory in the prompt). Claude sends two requests in one process
  (`--input-format stream-json`, `--no-session-persistence`); the counters of
  each request are those of its assistant message: uncached, cache creation and
  cache read input tokens. Codex sends one `--ephemeral` request with
  `--ignore-user-config --ignore-rules`: a second turn would need a persisted
  session.
- Deferral is inferred, not reported by the host. A row is invalid, and not
  recorded, unless it passes its controls:
  - every MCP arm has a positive input delta over the same host's baseline;
  - Claude: every declared server is connected and no others (from the init
    list);
  - Claude with tool search off lists every fixture tool;
  - Claude with the default or `auto` lists every tool, or lists ToolSearch and
    answers a canary: a third message, not measured and bounded by
    `--max-turns 4`, asks for the last tool of the last server. Its lookup must
    be a non-error ToolSearch result with a `tool_reference` block whose
    `tool_name` is exactly the qualified tool; text that mentions the tool does
    not count;
  - the gateway lists loadout's four tools, or lists ToolSearch (tool search
    defers loadout's own tools too), and a non-error `server_tools` result for
    the canary's server has the tool's own line; `find_tools` may be tried
    first;
  - Codex's `app-server`, on an empty temporary `CODEX_HOME` like every free
    command, lists exactly the declared servers and tools. That checks the
    declaration, not what the paid exec loads (backlog, B7, "Isolation").
- Reading column: Claude rows read "all loaded" with tool search off, "all
  loaded (ToolSearch present)" or "(no ToolSearch)" where the default or `auto`
  listed every tool, "deferred (canary found)" where fewer were listed, and
  "gateway" for the gateway arms (the listed-tool columns show whether loadout's
  own tools were deferred). Codex rows read "not shown": `exec` reports no tool
  list. No model-free tool inventory was found for Claude (`init.tools` lists
  what is loaded; whether `/context` runs under `-p` is unverified); Codex's
  `mcpServerStatus/list` is one.
- What each CLI can load, and what the harness does about it
  (refuse, neutralise with a flag, or record as identical across arms), is one
  table: backlog, B7, "Isolation". The plan prints it, and a `--run` saves the
  names of the identical items present in `host-state.json`. A live Codex cloud
  bundle, live server-managed Claude settings and the Windows
  registry policy are not seen; the plan prints them as preconditions.
- The host version is stored on each row and may not change during the study;
  Claude's skill, command and agent inventory and Codex's version may not
  drift.
- Host writes are printed by the plan. Claude settings, history and plugins
  move to its temporary home ([env-vars, `CLAUDE_CONFIG_DIR`](https://code.claude.com/docs/en/env-vars));
  relocation of `~/.claude.json` bookkeeping and the MCP log cache is unverified,
  so both remain listed conservatively. Codex's database writes and API-key
  alternative remain Erik's decision (backlog, B7).

## C18 method (preregistered, not run)

Written 2026-12-24. No model ran, nothing from SkillsBench was executed, and
nothing was spent. **Recommendation: do not run it now.**

**Question.** How much better is the work when the agent is handed the task's own skills (D)
than when it picks from a large native library (B)? D − B is the room for a router
that hands over those same skills in the same way.

**Amended 2026-12-26, before any run:** this section said that a small D − B means no router can matter. The study
compares only skills given directly with the native listing. It cannot speak for other skills in the library, other ways of
handing them over, or a router's effect on tokens, cost or time.

### C18: decision for Erik

| Option | Cost | What it gives |
|---|---|---|
| **1. Do not run it (recommended)** | $0 | The shadow trial ([D26](../docs/loop/BACKLOG.md)) shows whether fitting skills go unopened on your own prompts. Reopen C18 if such misses turn out to matter |
| 2. Opening rate only | $25–32 of Sonnet quota: 166 runs at the $0.15–0.19 of [C8 and D13](#do-agents-use-what-they-are-given) | Whether current Claude Code opens the task's skill with 1,235 others installed, against with only the task's skills. Prompts and rebuilt skill text only, no shell and no exception to rule 5. It cannot show better work |
| 3. The full study below | $76–379 on Haiku 5.5, $758–1,516 on Sonnet 5.6, plus a rented VM; needs an exception to rule 5 and a runner | D − B on tasks that were each given a fitting skill |

Why not now:
- It would probably not settle the question: with no gap at all, it would show that
  at best about half the time ([power](#c18-power)).
- Every SkillsBench task comes with skills written for it. Of C1's requests, 43%
  needed a skill, so a gap here would overstate the gap in ordinary use.
- The shadow trial is nearly free and asks about the prompts that matter.

### C18: what is already published

Read in the papers' text on 2026-12-24. All use
[SkillsBench](https://arxiv.org/abs/2602.12670): 87 tasks, each with skills
written for it and a test script.

| Source | Agent | Only the task's skills | Large library, agent chooses | Large library, a router chooses |
|---|---|---:|---:|---:|
| [2610.18522](https://arxiv.org/abs/2610.18522), 1,000 skills added, 82 tasks | three open-weight models in a terminal agent, not Claude Code | 51.6% | 38.6% | 51.6% (LLM), 52.8% (retrieval, then LLM) |
| Same, 37 tasks | Claude Opus 4.6 | 64.9% | 62.2% | not run |
| Same, 37 tasks | GPT-5.4 | 54.1% | 43.2% | not run |
| Same, 37 tasks | Gemini 3.1 Pro | 59.5% | 51.4% | not run |
| [2612.33864](https://arxiv.org/abs/2612.33864), 10,000 skills, one skill per task | Qwen3.6-35B, OpenHands, reasoning off | not reported | 0.232 | 0.275 with Jev |

The first four rows are Pass@3, which at three runs counts a task as solved if
any run passes (my reading of the paper's estimator). The last is mean reward.

- **The gap is large for open-weight models and small for Claude in the only
  Claude figure:** 24 against 23 tasks of 37, although Opus 4.6 opened 30.9% of
  the skills instead of 81.3%. That is too few tasks to rule out a real gap.
- **Jev has been tested as the router**, with a gain of 18% over the agent's own
  search. On the 61 tasks not used to set its thresholds, the gain is 8% (0.242 to
  0.261), and two embedding retrievers did slightly better there (0.270 and 0.266).
  When methods could hand over several skills, embedding retrieval also led (0.325
  against 0.303 on all 87). The paper gives no intervals.
- **Not shown anywhere I found:** the gap in stock Claude Code, which now
  [lists every skill name but drops descriptions](https://code.claude.com/docs/en/skills)
  past 1% of the context window. The first paper's agent saw every description.

### C18: design

- **Arms.** One pinned stock `claude -p`, model, effort and sandbox for all, with
  WebSearch and WebFetch off: both can reach the published solutions.
  - **A, none:** no skills beyond the built-in ones.
  - **B, native:** the task's skills plus the 1,235-skill library in
    `.claude/skills`. A library skill with the same name as a task's skill is
    left out. Library skills are rebuilt as in
    [C15](#c15-method-preregistered) (name, description and escaped body only).
  - **D, direct:** only the task's skills installed, and their `SKILL.md` text
    added to the prompt.
  - **L, loadout:** only if the gap passes the rule below, and only after its own
    preregistration.
- **Tasks, fixed now.** The 87 in `tasks/` at
  [`c4fd665`](https://github.com/benchflow-ai/skillsbench/tree/c4fd665ad7221c9071263668fd77adf6ad3703d7/tasks),
  minus four: `fix-visual-stability`, `multilingual-video-dubbing` and
  `python-scala-translation`, which 2610.18522 could not run reliably, and
  `radar-vital-signs`, whose image already contains its skills
  ([Dockerfile:24](https://github.com/benchflow-ai/skillsbench/blob/c4fd665ad7221c9071263668fd77adf6ad3703d7/tasks/radar-vital-signs/environment/Dockerfile#L24)),
  so it has no clean arm A or B. That leaves 83. Before any model run, each task's
  reference solution must pass its own test 3 times out of 3 under the network rule
  the agent gets ([feasibility](#c18-feasibility)); tasks that fail are dropped and
  listed. By reading, at least 10 reference solutions download something, so about 70
  tasks may remain. No task is dropped later.
- **Outcome.** A run passes if the task's test script gives full reward. A
  timeout is a failure. A run that dies before the agent's first request, or on an
  API error, is repeated, at most twice, in every arm alike. Also recorded, but not
  decisive: whether the agent opened a task skill, tokens, cost and time.
- **Runs.** B and D three times per task, A once: 581 runs for 83 tasks. Arm order
  rotates by task. CPU and memory are the task's own values in every arm: Anthropic found
  [6 points](https://www.anthropic.com/engineering/infrastructure-noise) between
  its most and least resourced setups on Terminal-Bench 2.0.
- **Analysis.** Per task, the pass rate in D minus that in B; the estimate is the
  mean over tasks with a paired 95% t interval. The task is the unit: repeats are
  not independent samples. The Tango interval in [c2-score.ts](c2-score.ts) does
  not fit, because it needs one win, tie or loss per task.

Read top down; the first match applies.

| Result | Meaning for loadout |
|---|---|
| D − A interval not wholly above 0 | These skills do not measurably help this model, so the study says nothing about routers |
| D − B interval below 5 points | On tasks like these, giving the agent the task's skills directly gains less than 5 points over the native listing, so a router that hands over the same skills has little to gain in task success: work on which skills are in the library |
| D − B interval above 0 | Room for a router: preregister arm L, and run it if it could detect loadout's share of the gap |
| Anything else | Inconclusive. Arm L is not run |

5 points is my choice. loadout loaded a useful skill in 73% of the requests that
needed one ([C1](#c1-2026-10-08-new-held-out-requests)), so of a 5-point gap it
might recover 3 to 4, which this benchmark cannot detect.

- **Stop rules.** Stop when the approved budget is spent, when the sandbox
  self-check fails, or when more than 5% of runs need repeating. A stopped study
  reports what it measured and does not use the table. There is no early look at
  D − B: stopping on a small early estimate would remove much of the already modest
  chance of the second result.

### C18: power

`npx tsx bench/c18-power.ts` prints these for 83 tasks. The spread between tasks
comes from public runs of Claude Code with and without skills, three per task and
arm: Opus 4.7 (73 tasks) and Haiku 4.5 (87), in
[skillsbench-passes.jsonl](data/skillsbench-passes.jsonl).

| True D − B | 1 run per arm | 3 runs | 5 runs |
|---|---:|---:|---:|
| 5 points, interval above 0 | 17–22% | 28–51% | 34–69% |
| 10 points, interval above 0 | 43–61% | **63–92%** | 68–97% |
| 15 points, interval above 0 | 69–86% | 85–99% | 89–100% |
| 0 points, interval below 5 | 22–23% | **53–57%** | 75–78% |
| 2 points, interval below 5 | 10–11% | 17–24% | 22–36% |

- **Assumptions.** Each range covers the two models and two extremes: B loses all
  of a task's skill gain on some tasks, or the same share on every task. Normal
  approximation; run-to-run noise as in the public runs, which had open network;
  tasks treated as a sample of similar tasks. No public run has both B and D, so the
  true spread is unknown.
- **Consequence.** Even with no gap at all, the study would show a D − B below 5
  points at best about half the time. With the 2.7-point difference seen for Opus 4.6,
  it would most likely end inconclusive.
- D − A is detectable in 82–95% of cases with one run per arm.
- If the reference check leaves 60 tasks, power at 10 points falls to 49–81%, and the
  chance of the "below 5" result with no gap to 41–44%.

### C18: feasibility

By reading only, at `c4fd665` (2026-12-09).

- **Licence:** [Apache-2.0](https://github.com/benchflow-ai/skillsbench/blob/c4fd665ad7221c9071263668fd77adf6ad3703d7/LICENSE).
  The pass counts above are derived from its
  [results archive](https://huggingface.co/datasets/benchflow/skillsbench-leaderboard)
  (`f104580`, also Apache-2.0): the `claude-code-{no,with}-skills` submissions
  `anthropic-claude-opus-4-7` and `anthropic-claude-haiku-4-5-20251001-src-paper-v1`.
  Only full reward counts as a pass, and a missing reward counts as a failure.
- **Stock `claude`: yes, with a small runner of our own.** A task is a prompt, a
  Dockerfile and a test script that writes `reward.txt`
  ([example](https://github.com/benchflow-ai/skillsbench/blob/c4fd665ad7221c9071263668fd77adf6ad3703d7/tasks/3d-scan-calc/verifier/test.sh)).
  SkillsBench's own runner drives Claude through an adapter, `claude-agent-acp`
  ([AGENTS.md:13](https://github.com/benchflow-ai/skillsbench/blob/c4fd665ad7221c9071263668fd77adf6ad3703d7/AGENTS.md#L13)),
  and is not needed.
- **Platform:** Linux containers, no GPU; 6 tasks need amd64. 64 of 87 ask for
  4 GB or more, and `fix-druid-loophole-cve` for
  [16 GB](https://github.com/benchflow-ai/skillsbench/blob/c4fd665ad7221c9071263668fd77adf6ad3703d7/tasks/fix-druid-loophole-cve/task.md?plain=1#L44),
  more than the laptop has. Runpod does not fit:
  [a pod cannot start its own Docker containers](https://docs.runpod.io/pods/overview).
  A rented Linux VM does.
- **Network:** 79 of 87 test scripts download packages when they run. The
  solutions and tests are public on GitHub, so an agent with open network could
  fetch them.
- **`claude plugin eval` cannot replace a runner.** It does run
  [three times with and three times without the plugin](https://code.claude.com/docs/en/plugin-evals)
  by default, which compares loadout with nothing, not D with B.

**What the exception to AGENTS.md rule 5 would have to cover.** On a rented VM used
only for this and then destroyed, the study would execute:
1. 83 Dockerfiles, which install packages and run installers from the internet as
   root;
2. each task's reference solution, before any model run, under the agent's rule;
3. commands the agent writes, as root in the 80 images that set no other
   user, and the scripts bundled with the tasks' skills (42 of the 87 tasks have some);
4. each task's test scripts, on files the agent wrote.

The VM is the boundary, because the tasks expect root and C2's non-root container
would break them. From [C2's protocol](fixtures/c2/PROTOCOL.md#isolation) the rest
holds: one fresh container per run, no host mounts or container socket, nothing of
Erik's on the machine, and egress and name resolution enforced outside the container.
While the agent runs, only the Anthropic API is reachable; images are built before
that. The test phase may reach package hosts, in a container without the key. The key
is a dedicated one with a spend limit and an expiry date. Nothing would run on the
laptop, and the library's own skills never run code, since they are rebuilt as text.

### C18: cost

Measured in the paper for Claude Code with Opus 4.7 (Table 15): $5.21 per run
without skills and $6.74 with them. Current models are scaled by
[list price](https://platform.claude.com/docs/en/about-claude/pricing) (read
2026-12-24), assuming the same tokens; the range is the lowest and highest price ratio
over token classes, and for Haiku also over prompt length. B is priced as D, so its
larger listing (+15,030 input tokens per request in
[B12](#b12-results-2026-10-28-on-claude-code-21308-and-codex-01630), mostly cached)
comes on top.

| Model | Per run, A | Per run, B or D | 581 runs |
|---|---:|---:|---:|
| Haiku 5.5 | $0.10–0.52 | $0.13–0.67 | **$76–379** |
| Sonnet 5.6 | $1.04–2.08 | $1.35–2.70 | **$758–1,516** |
| Opus 5.6 | $2.08–4.17 | $2.70–5.39 | **$1,516–3,031** |

- **Time:** the public Opus 4.7 runs averaged 10.8 minutes, so 581 runs take about
  105 hours one at a time, or 26 hours four at a time. The VM's price is not included.
- **On the subscription** the money is $0, but the runs use quota worth the amounts
  above; what share of the plan that is, I do not know. It would also put Erik's login
  token in containers that run third-party code, so I advise against it.
- A result for Haiku would not carry over to Sonnet or Opus: in 2610.18522 the gap
  differed by model.

Before any run, a model from another provider must check this section's premises
(owed: Codex is out until 2026-12-28).

## C15 method (preregistered)

Preregistered 2026-10-30, before any C15 run. Results:
[C15 results](#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex).
C14 adds loadout to bare; C15 instead replaces a native library, the state
that [A6](../docs/loop/BACKLOG.md) helps users adopt. B12 measures listing
cost but cannot establish retained quality on real tasks.

```mermaid
flowchart LR
  Source[Confined source SKILL.md reads] --> Manifest[Sanitized name-hash ordered manifest]
  Manifest --> Native[Temporary repo .agents/skills]
  Manifest --> Library[Temporary LOADOUT_HOME/library/skills]
  Native --> Preflight[Free exact discovery and isolation checks]
  Library --> Preflight
  Preflight --> Rows[Native rows with manifest hash]
  Library --> Loadout[Loadout hook and MCP, no native copies]
  Loadout --> Preflight
  Preflight --> Rows2[Loadout rows with the same manifest hash]
  Rows --> Judge[Blind both-order Opus judge]
  Rows2 --> Judge
```

- **Primary:** 250 skills, Codex `gpt-6-luna`, medium effort, ten C1 test
  prompts, two repeats, arms `native,loadout`: 40 measured runs plus one
  warm-up per arm. Claude Opus judges each pair blind in both orders:
  40 judge calls, sequential. Claude-host execution remains blocked on E12.
- **Prompt rule (review correction, before any C15 run):** freeze eligibility
  for the nine hash-selected rows using only request text, without reading
  Jev selections or usefulness judgments. Take the first nine eligible
  TEST rows in ascending SHA-256(request id) hexadecimal order, then include
  `c1-debug-13` as the tenth, and order all ten by the same hash. Eligibility
  is the self-contained writing, productivity, everyday and questions
  categories plus the explicit self-contained task IDs in `bench/ab.ts`.
  These tasks need no private source material or fixture repository; only
  `c1-debug-13` uses the existing fixture. The plan prints the IDs and refuses
  dev rows. Never tune routing, prompts, eligibility or this rule on these
  test rows. The tenth, `c1-debug-13`, was selected earlier for C14 using
  stable Jev rerun selections and a C1 judge's useful-skill rating. It is
  not part of the unbiased hash-selected nine: it contributes **2 of 20
  pairs and the only hidden-test gate**. The nine-row sample plus this
  previously selected fixture is not a random ten-row population sample.
  Report alongside the unchanged primary screen a sensitivity paired
  effective-input median/range and win/loss/tie/split counts excluding
  `c1-debug-13` (18 primary pairs). Do not change the primary rule.
  Frozen IDs in run order: `c1-questions-06`, `c1-business-26`,
  `c1-documents-22`, `c1-integrations-06`, `c1-business-27`,
  `c1-questions-07`, `c1-business-23`, `c1-business-20`,
  `c1-productivity-09`, `c1-debug-13`.
- **Library:** B12's deterministic normalized-name hash prefixes; read only
  confined SKILL.md files. Keep only name/description frontmatter and escaped,
  third-party-framed bodies; discard hooks and all other metadata and files.
  Both arms get identical SKILL.md bytes and skill sets. Record library size,
  sanitized full-corpus hash and selected-manifest hash on every row.
  Reject rebuilt manifests exceeding loadout's UTF-8 byte limit before
  selection or hashing; the metadata-only B12 corpus is unchanged.
  Native installs under the temporary repo's `.agents/skills`, with a `.git`
  directory marker; loadout has no native copies and sees only a temporary
  library made from the same manifest. This measures SKILL.md-only libraries,
  not execution of downloaded scripts or access to references.
  Before any paid turn, free Codex `skills/list` uses the measured cwd and
  HOME/CODEX_HOME. It must discover exactly the native manifest names and
  paths, and no non-builtin skill in loadout. System-scoped skills under
  CODEX_HOME's `skills/.system` must match by name, file list and per-file
  content hash (every file in each builtin's directory, links refused) the
  builtins initialized in fresh HOME/CODEX_HOME by the same Codex executable.
  CODEX_HOME's `config.toml` must be absent: preflight cannot ignore it as exec
  does. Discovery errors, extra or modified builtins, disabled native
  copies, unexpected skills or a `scanLibrary` name-set mismatch stop the
  study with fixed diagnostics. No thread or turn is created for this probe.
- **Primary token metric:** per-run effective input, native minus loadout,
  paired by prompt and repeat. Report each prompt's pairs and the paired median
  and range over all 20 pairs. Effective input weights uncached input 1 and
  cached input 0.1; this is a price-sheet assumption informed by the
  [OpenAI price sheet](https://developers.openai.com/api/docs/pricing), not
  measured subscription billing or a verified Luna price. Cache writes, if
  reported separately, are included at weight 1 in this fixed assumption.
  Output tokens stay separate. Report raw buckets, tool calls, skills opened,
  hook context characters, Codex's nonfatal skills-budget notice and
  `codexRetries` reconnect-notice counts per arm (including warm-ups).
- **Quality rule, fixed now:** among pairs with a both-orders verdict,
  loadout losses (native wins) minus loadout wins must be at most 2 of the
  20 planned pairs, and the `c1-debug-13` hidden test must not pass less often
  for loadout. Report wins, ties, splits and missing pairs, plus the Wilson
  95% interval of the loadout-loses rate (native wins / pairs with both orders,
  including splits). Do not declare the screen passed with missing pairs or
  hidden tests. Rows and verdicts must uniquely match the 20 planned
  prompt/repeat keys, the study must share one corpus/manifest/size, and both
  hidden-test repeats must report tests > 0 in each arm. Duplicate keys and
  mixed manifests invalidate the screen. Missing pairs and missing judgments
  are reported separately. At n=20 this is a screening rule, **not proof of
  non-inferiority**; repeats of ten prompts are not independent population
  samples. Both orders use saved final responses and symmetric skill-name
  redaction; C15 additionally removes `.agents/skills` paths, `SKILL.md`, bare
  and `mcp__loadout__`-qualified `find_tools`/`load_skill`, and the standalone
  word `loadout` (including `loadout.find_tools`). Word redaction preserves
  compound identifiers containing letters, digits, underscores or hyphens.
  A skill's own template can still reveal the arm.
- **Secondary:** whole valid library, one repeat, same ten prompts and two
  arms: 20 measured runs plus two warm-ups; tokens only, unjudged.
- **Against loadout:** zero or negative paired input savings, losses beyond
  the screen, or fewer passing hidden tests. Report these outcomes unchanged.
  Token savings with quality loss do not establish the product goal.
- **Limits:** ten prompts, one host, Luna only, sanitized bodies and an
  assumed cached-input price. General quality retention, other models/hosts,
  actual bills and whole-library quality are not shown. Jev routing/search
  costs are reported separately from host tokens and judge quota. Harness
  implementation and plans cost $0; the coordinator authorizes and runs the
  paid study separately. C14 warm-ups, alternating order, cache-risk flags and
  credential redaction apply unchanged. C15 tolerates documented Codex reconnect
  notices when the run completes successfully, recording their count; other
  batch-stop rules remain unchanged.

## C15 results (2026-11-04): the same library natively and through loadout on Codex

**Headline (ship-bar item 3): on Codex with `gpt-6-luna`, serving the same
250-skill library through loadout instead of natively lowered paired
effective input in 16 of 20 pairs; the median over all 20 pairs is 6,225
tokens per run (range −55,897.8 to +33,997), under the preregistered assumption that cached input
costs 0.1 of uncached. The preregistered quality screen passed: loadout won
7 pairs, lost 4, tied 4 and split 5 (loadout-loses rate 4/20, Wilson 95%
8–42%), and the hidden test passed in 2 of 2 runs in each arm. This is a
screen on ten prompts, one model and one host, not proof that quality is
retained.**

The method above was applied as written, except that Jev cost is not recorded
(the rows count hook invocations) and the bucket sums below exclude the
warm-ups, whose buckets are in each report. WSL, Codex CLI 0.163.0, requested
model `gpt-6-luna`, medium effort, from a checkout at `ecb8fe3` (#83). Library:
corpus `8af233e3…b09a2`; primary manifest `c265c28c…78318` (250 skills);
secondary manifest equal to the corpus (all 1,235 valid skills). Every row of
each study shares one size, corpus and manifest; no key is duplicated and no
row is invalid. Claude Opus judged the Codex outputs blind in both orders
(cross-family). The secondary ran first (13:35Z), the primary second
(14:46Z). Two earlier launches stopped at their warm-ups: the first found a
different Codex binary on a non-login `PATH`, the second hit the hook-trust
startup notice that #83 now tolerates. Their folders are not committed and
hold no measurement.

Raw files, without raw streams: primary
[rows](results/2026-11-04T14-46-50Z-c15-primary/rows.jsonl),
[verdicts](results/2026-11-04T14-46-50Z-c15-primary/verdicts.jsonl),
[outputs](results/2026-11-04T14-46-50Z-c15-primary/outputs/) and
[report](results/2026-11-04T14-46-50Z-c15-primary/report.md) (per-run buckets);
secondary [rows](results/2026-11-04T13-35-58Z-c15-secondary/rows.jsonl),
[outputs](results/2026-11-04T13-35-58Z-c15-secondary/outputs/) and
[report](results/2026-11-04T13-35-58Z-c15-secondary/report.md).

### Primary: 250 skills, two repeats

Effective input, native minus loadout (positive: loadout used less), and the
both-orders verdict of each pair. Codex reports thread totals, not individual
requests.

| Prompt | Repeat 1 | Repeat 2 | Median | Verdicts (1, 2) |
|---|---:|---:|---:|---|
| c1-questions-06 | +6,225 | −1,032.6 | +2,596.2 | split, loadout |
| c1-business-26 | +9,367.4 | −1,787.8 | +3,789.8 | native, split |
| c1-documents-22 | +10,257 | +7,837.8 | +9,047.4 | loadout, native |
| c1-integrations-06 | +6,225 | +4,550.2 | +5,387.6 | tie, tie |
| c1-business-27 | −17,363.6 | −55,897.8 | −36,630.7 | loadout, loadout |
| c1-questions-07 | +6,225 | +6,225 | +6,225 | split, loadout |
| c1-business-23 | +11,084 | +6,225 | +8,654.5 | native, split |
| c1-business-20 | +4,819.6 | +8,508.4 | +6,664 | split, loadout |
| c1-productivity-09 | +6,938.2 | +1,617 | +4,277.6 | tie, tie |
| c1-debug-13 | +33,997 | +11,777.2 | +22,887.1 | loadout, native |

All 20 pairs: median +6,225, range −55,897.8 to +33,997; 16 positive, 4
negative.

- **Quality screen: passes.** 20 of 20 pairs have both orders; no pair or
  judgment is missing. Loadout wins 7, native wins (loadout loses) 4, ties 4,
  splits 5. Losses minus wins is −3, within the limit of 2. Loadout-loses rate
  4/20 (20%, Wilson 95% 8–42%). Hidden test (`c1-debug-13`, 8 tests): passed
  in both repeats in both arms. One verdict (`c1-business-27` repeat 2)
  redacted one loadout term.
- **Where the median comes from.** Both warm-ups used 11,392 cached tokens;
  native used 8,054 uncached and loadout 1,829, a difference of 6,225. Five
  measured pairs (no tool calls, equal cache reads) differ by exactly that
  amount. It matches B12's Codex listing cost at 250 skills
  ([+6,226](#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts)).
  In the other pairs the agent's own work varied, and two repeats cannot
  separate a loadout effect from run-to-run variation.
- **Against loadout.** `c1-business-27` (a spreadsheet task) used more input
  through loadout in both repeats (−17,363.6 and −55,897.8); in repeat 2
  loadout made 10 tool calls to native's 2. Loadout won both of those pairs.
  Output tokens: native 31,895, loadout 42,925 in total; `c1-business-27`'s
  two pairs account for 11,567 more through loadout, and the other 18 pairs
  for 537 fewer.
- **Raw buckets, 20 measured runs per arm (sums).** Native: uncached 241,193,
  cache write 0, cached 1,084,032, output 31,895. Loadout: uncached 189,284,
  cache write 0, cached 945,152, output 42,925.
- **Tool use.** Native: 30 tool calls in 11 runs (10 failed). Loadout: 32 in
  8 runs (8 failed); loadout's MCP tools (`find_tools`, `load_skill`) were
  called in 0 runs. Skills opened: native `process-doc` (`c1-business-26`
  repeat 1) and `xlsx` (`c1-business-27` repeat 1); loadout `xlsx`
  (`c1-business-27` repeat 2), by reading its SKILL.md.
- **Hook context.** The hook ran once per loadout run and added context in 6
  of 20: `c1-business-26` (3,519 characters, `process-doc` injected),
  `c1-business-27` (716, `xlsx` listed) and `c1-business-20` (1,056,
  `product-brainstorming` and `interview-me` listed), the same in both
  repeats.
- **Notices.** Codex's skills-budget notice: none in either arm at 250 skills.
  `codexRetries`: 0 in both arms. `hookTrustNotices`: 42 for loadout (2 per
  run, warm-up included, the tolerated `--dangerously-bypass-hook-trust`
  warning from #83), 0 for native.
- **Warm-ups and cache risk.** One valid warm-up per arm, excluded from the
  pairs. One measured run carries `coldCacheRisk`: native
  `c1-questions-07` repeat 2, which started more than five minutes after the
  native arm's previous request (loadout's 313-second `c1-business-27` run
  came between them). Its tokens equal repeat 1's (8,177 uncached, 11,392
  cached).

**Exploratory cross-check, 2026-12-22.** Join the ten
[frozen IDs](data/ab-c15-prompts.jsonl) to the
[blind C1 judgments](results/2026-10-08T13-13-52-sweep/judge-blind.jsonl)
by `id`, then to the [primary rows](results/2026-11-04T14-46-50Z-c15-primary/rows.jsonl)
by `prompt`. Keep both repeats of each prompt, excluding warm-ups.
All nine hash-selected requests had `need: none`. The remaining request,
`c1-debug-13`, had `need: helpful` and zero recorded hook context characters
in both repeats. Both arms passed its hidden tests. The earlier judge saw
the original requests and a different catalog. C15 [added task instructions](ab.ts#L140)
and [rebuilt frontmatter](listing.ts#L55) with just name and description.
This leaves little evidence about replacing useful skills and none about
manual-only flags. Zero context alone cannot distinguish abstention from a
failed hook. The preregistered screen above is unchanged.

To reproduce from the repository root with Node, run the following as a module.

```js
import { readFileSync } from 'node:fs'
const read = path => readFileSync('bench/' + path + '.jsonl', 'utf8').trim().split('\n').map(s => JSON.parse(s))
const labels = read('results/2026-10-08T13-13-52-sweep/judge-blind')
const rows = read('results/2026-11-04T14-46-50Z-c15-primary/rows').filter(r => !r.warmup)
const one = xs => {
  if (xs.length !== 1) throw Error('unexpected join count')
  return xs[0]
}
for (const { id } of read('data/ab-c15-prompts')) {
  const need = one(labels.filter(r => r.id === id)).need
  const runs = rows.filter(r => r.prompt === id && r.arm === 'loadout')
  console.log(id, need, [1, 2].map(n => one(runs.filter(r => r.repeat === n)).hook.contextChars))
}
```

**Sensitivity without `c1-debug-13`** (18 pairs; the fixture was selected
earlier using Jev and judge results): median +6,225, range −55,897.8 to
+11,084; loadout wins 6, native wins 3, ties 4, splits 5. The primary screen
is unchanged.

### Secondary: all 1,235 valid skills, one repeat, tokens only

| Prompt | Native minus loadout |
|---|---:|
| c1-questions-06 | +6,745 |
| c1-business-26 | +3,965.2 |
| c1-documents-22 | +6,745 |
| c1-integrations-06 | +63.4 |
| c1-business-27 | −9,319.4 |
| c1-questions-07 | +6,745 |
| c1-business-23 | +8,261.8 |
| c1-business-20 | −2,536.8 |
| c1-productivity-09 | +8,242.6 |
| c1-debug-13 | +9,517.2 |

- 10 pairs: median +6,745, range −9,319.4 to +9,517.2; 8 positive, 2
  negative. Unjudged: quality is not shown. The hidden test passed in the one
  run of each arm.
- Every native run, warm-up included, carried Codex's skills-budget notice:
  descriptions removed, 888 skills left out of the model-visible list. The
  warm-ups differ by 6,745 uncached tokens (native 8,566, loadout 1,821; both
  11,392 cached), next to B12's +6,744 at 1,235 skills.
- Raw sums, 10 measured runs per arm. Native: uncached 101,906, cache write 0,
  cached 564,864, output 17,173. Loadout: uncached 57,909, cache write 0,
  cached 620,544, output 21,382. Tool calls: native 16 in 5 runs, loadout 21
  in 5 runs; loadout's MCP tools called in 0 runs; one skill opened, by
  loadout (`idea-refine`, `c1-business-20`). The hook added context in 4 of
  10 loadout runs. `codexRetries` 0; `hookTrustNotices` 22 for loadout (2 per
  run), 0 for native. No `coldCacheRisk` flags.

**Limits.** The [preregistered limits](#c15-method-preregistered) apply. In
addition, the repeats of ten prompts are not independent population samples,
and nine hash-selected prompts plus one earlier-selected fixture are not a
random sample.

**Not shown:** quality on Claude or with other models; whole-library quality;
actual subscription cost; per-request Codex usage; savings over a population
of tasks; Jev dollars (the rows record hook invocations, 21 in the primary
and 11 in the secondary, not Jev cost).

Spend: 64 Codex `gpt-6-luna` runs (42 primary, 22 secondary, warm-ups
included) on subscription quota; 40 Opus judge calls on the subscription;
Jev not recorded in the rows. The two discarded launches added three warm-up
attempts: one failed before any usage, and two completed (9,832 uncached and
22,784 cached tokens together).

## C14 method: three prompts with and without loadout

The first clean Codex pilot is recorded [below](#c14-results-2026-10-26-codex-luna-pilot-inconclusive).
Its quality readings are invalidated by two measurement defects; the
[rerun with the fixes](#c14-rerun-2026-10-26-codex-luna-with-the-fixes) follows it. An earlier Codex pilot (2026-10-20,
at e9d7239) is confounded: Codex loaded the global `$CODEX_HOME/AGENTS.md` into
every run of both arms, and the loadout agent's search query repeated its text
(see the backlog, C14). It is not a result; the harness now refuses a study
while that file, or `AGENTS.override.md`, exists. The harness is `bench/ab.ts` (backlog,
C14); `npx tsx bench/ab.ts` prints the plan and the estimate and spends
nothing.

The Codex pilot command is in [bench/README.md](README.md#ab-pilot-c14).

- **Prompts.** `c1-web-14` (404-page copy), `c1-apps-08` (a questionnaire),
  `c1-debug-13` (a mobile menu that will not close, with a small fixture
  project and a hidden test). The selection rule: held-out C1 **test** rows
  where all three 2026-10-16 Jev reruns loaded the same set and the C1 judge
  rated a loaded skill useful, one per kind (copy, document, code). These are
  cases where loadout should help. They are not a random sample, so no general
  claim follows from them.
- **Hosts and arms.** The stock `claude` (2.1.281, `sonnet`) and `codex`
  (0.160.1, `gpt-6.1-sol`), each **bare** and with **loadout** as the documented
  install gives it: for Claude the shipped plugin (its prompt hook) and the
  `loadout` MCP server; for Codex the MCP server and the prompt hook. B7's
  isolation applies to both arms: allowlisted environment, a fresh Claude home
  with the subscription token, `--ignore-user-config` for Codex, so no ambient
  plugin or MCP tool reaches the numbers. The arms share every other flag, the
  model, the turn cap and the timeout. One difference from the Linux plugin
  install: the Codex MCP server is `required = true`, as `loadout setup codex`
  writes it, so a failed start stops the run; the plugin leaves it out on
  purpose (comment in `src/launch.ts`).
- **Tokens.** Per model request from the host's own report, with uncached input,
  cache writes, cache reads and output always apart. Claude: each assistant
  message's usage, deduplicated by message id. Codex: `codex exec --json` gives
  the thread total once per run (`turn.completed` carries the running total, in
  codex-rs `exec/src/event_processor_with_jsonl_output.rs` at rust-v0.160.1), so
  Codex has no per-request split. Effective input weights Claude's cache writes
  1.25 (5 minutes) or 2 (1 hour) and reads 0.1 (Anthropic's published
  multipliers); Codex's is not shown.
- **Cold-cache skew.** The arms have different prefixes (loadout adds MCP tool
  definitions and, per prompt, the hook's context), so each has its own cache
  entry, and a cold first run would charge cache writes to whichever arm ran
  first. So each host and arm gets one **warm-up run** on a neutral prompt,
  recorded and excluded from every comparison, and the measured runs alternate
  bare and loadout, the arm that goes first alternating by prompt and repeat.
  Each request's gap since the same arm's previous request is stored, and a gap
  over 5 minutes flags the run `coldCacheRisk`. Request 1 of each run is
  reported apart from requests 2+: the per-prompt hook context cannot be cached
  the first time, and later requests should read it from cache. The warm-up
  (cold) and measured (warm) runs are shown side by side.
- **Quality.** The `c1-debug-13` hidden test (outside tap closes, Escape
  closes, an inside tap does not, the menu reopens, listeners are removed) is
  run on a copy of each run's folder and never put in the agent's. The
  deliverables are then compared blind in both orders (only a preference that
  holds in both counts), cross-family: Claude-host outputs by Codex (Sol),
  Codex-host outputs by Claude Opus. Skill names are removed from both arms'
  files first; a skill's own template can still show the arm. After the
  2026-10-26 pilot, the saved judge view also includes one synthetic
  `agent-final-message.txt` per measured run (prefixed with `_` until it cannot
  collide with an agent file or directory): the last completed Codex `agent_message`
  or Claude's `result` text, when present. It has the same 200,000-byte and
  binary exclusion, local-path scrubbing, shared 60,000-character judge budget
  and skill-name redaction as file outputs. Final messages can narrate skill
  use, leaving a `[skill]` placeholder only on the loadout side and revealing
  the arm; each verdict's `redactions` counts record when names were replaced.
  Intermediate messages and reasoning are excluded. The hidden-test fake elements
  now record `focus()` through `doc.activeElement`; focus return remains optional
  and all behavioral assertions are unchanged.
- **Sample.** Two repeats per cell: ranges, not intervals, and "not shown" where
  the sample does not support a claim.
- **What stops the batch.** A loadout arm that routed by keyword (the hook's
  no-key warning or Jev-fallback note, or a `find_tools` result tagged as a
  keyword match), a held TypeSafe key or Claude subscription token in any work-tree
  file (binary included), relative path, stdout, stderr, hook capture or hook-capture
  stderr, and token shapes in deliverable paths or text about to be copied.
  Deliverable checks skip token shapes glued after a letter or digit to avoid
  stopping on CSS or code identifiers, so an unheld credential with that prefix
  can be copied into `outputs/`; held secrets still match everywhere. These
  checks cover warm-ups too, except that their work-folder deliverables and final
  responses are not copied or shape-checked. Final responses are screened for held
  secrets even when excluded by size, and for token shapes when eligible for
  persistence on measured runs. A hit copies nothing, saves no stream, skips the
  hidden test and records an invalid row without matched text; a credential-bearing path is
  recorded as `<credential-bearing path>`. A shared sink gate replaces held secrets
  and token shapes with `<credential>` in rows, verdicts, reports, printed text and
  public errors. Token shapes elsewhere in stdout only withhold
  that run's stream (`streamWithheld: "token shape"`); usage and tools are still
  parsed in memory and the run can count. Token shapes in excluded files,
  binaries, stderr and hook captures are not checked. Codex's login token is
  never read. A loadout hook that exited non-zero or never finished also stops
  the batch (the shim records each exit status; the Claude stream's hook response
  is checked too), as do the plugin, hook, server or model checks. Since
  [E23](#e23-2026-12-24-runs-where-a-failed-hook-would-have-gone-unnoticed)
  the hook's failure and deadline notes stop it as well.
  Preflight also refuses libraries with token-shaped capability names, and judging
  refuses a pair whose saved skill names contain `<credential>`: in both cases the
  judge could not be blinded to the original names.
  Before any agent runs, each judge the hosts need is checked (`codex features
  list` must show `shell_tool` and `unified_exec` off): on the codex-cli
  versions seen so far (0.154.0, 0.160.1; E12) it does not, so a study with the
  Claude host is refused up front rather than after its quota is spent, and only
  `--hosts codex` (judged by Claude) runs. Claude runs need the key in a key file named by the loadout config,
  because the variable alone may not reach the MCP server or the hook. An
  `--out` folder is one study: it is not resumed with other settings or past
  such a row, nor after the code or a skill's text or description changed (a
  commit and a library fingerprint are stored), and a resume works in the same temporary folder, which keeps the
  working directory in the cached prefix unchanged.
- **Rows.** `bench/results/<timestamp>-ab-pilot/`: `rows.jsonl` (names only, no
  paths, no skill text), `outputs/` (the deliverables, this machine's folders
  written as variables, plus captured final responses), `verdicts.jsonl`,
  `report.md`. Each new row's `wroteFile` records whether a deliverable was new
  or changed relative to the seeded fixture; synthetic responses and unchanged
  fixture files do not count. The report shows "Wrote a file" counts;
  historical rows without this flag read "not shown". No study-setting keys
  changed: the existing commit/dirty-diff fingerprint prevents resuming an old
  study across these harness changes. Judge-only still uses the saved view and
  does not retrofit historical rows or verdicts. The raw streams are
  kept in `streams/`, which is gitignored: they hold file contents, local paths
  and the hook's skill text.
- **Not verified offline** (the first paid runs check them): `--max-turns` is
  absent from `claude --help` 2.1.281; whether `Bash(node --test *)` matches the
  agent's test command; whether the Codex hook registers through `-c
  hooks.UserPromptSubmit` with `--dangerously-bypass-hook-trust` (the source
  says it should; the shim's count decides); whether the key file and a
  non-default `LOADOUT_HOME` reach `loadout mcp` and the hook under Claude's MCP
  environment allowlist and subprocess scrub (a keyword-routed loadout run
  stops the batch).

## C14 results (2026-10-26): Codex Luna pilot, inconclusive

**This pilot does not establish a quality difference or cost saving: two measurement
defects invalidate its hidden-test and copy-prompt quality readings.**

At main `a887d3d`, from WSL, Codex CLI 0.163.0, requested model
`gpt-6-luna`, explicit medium effort, with a dedicated, freshly logged-in
`CODEX_HOME`. Command: `npx tsx bench/ab.ts --run --hosts codex --codex-model
gpt-6-luna --codex-effort medium`. Fourteen runs: two warm-ups, twelve measured,
zero excluded; six pairs judged by Claude Opus in both orders. Cost: Jev under
$0.05 (operator-reported); agent and judge subscription quota otherwise.
No paid call was made to record or repair this result.

Raw [rows](results/2026-10-26T16-04-19Z-ab-pilot-luna/rows.jsonl),
[outputs](results/2026-10-26T16-04-19Z-ab-pilot-luna/outputs/),
[verdicts](results/2026-10-26T16-04-19Z-ab-pilot-luna/verdicts.jsonl) and
[report](results/2026-10-26T16-04-19Z-ab-pilot-luna/report.md) are preserved
exactly as produced, with no raw streams. The report contains the original,
defective hidden-test scores and file-only judge view; the fixes above apply
to future runs. This is a negative/inconclusive result, not router tuning.

Mean tokens per measured run (min–max), two repeats per cell; warm-ups
excluded. Counters remain separate. Codex reports turn totals, not individual
model requests. All cache-write counters were zero.

| Prompt | Arm | Uncached input | Cache write | Cache read | Output |
|---|---|---:|---:|---:|---:|
| c1-web-14 | bare | 3,299 (1,959–4,638) | 0 | 23,680 (11,392–35,968) | 262 (118–406) |
| c1-web-14 | loadout | 8,007 (6,642–9,371) | 0 | 42,496 (37,248–47,744) | 462 (358–565) |
| c1-apps-08 | bare | 1,954 | 0 | 11,392 | 463 (434–491) |
| c1-apps-08 | loadout | 10,291 (9,014–11,568) | 0 | 41,152 (34,176–48,128) | 903 (722–1,083) |
| c1-debug-13 | bare | 13,850 (7,755–19,944) | 0 | 135,232 (99,200–171,264) | 2,188 (2,088–2,287) |
| c1-debug-13 | loadout | 17,170 (13,282–21,057) | 0 | 95,232 (82,816–107,648) | 1,850 (1,645–2,054) |

Loadout − bare, difference of unrounded means, rounded for display:

| Prompt | Uncached input | Cache write | Cache read | Output |
|---|---:|---:|---:|---:|
| c1-web-14 | +4,708 | 0 | +18,816 | +200 |
| c1-apps-08 | +8,337 | 0 | +29,760 | +440 |
| c1-debug-13 | +3,320 | 0 | −40,000 | −338 |

Cold-start warm-ups versus measured mean totals across the three prompts:

| Arm | Warm-up uncached / write / read / output | Measured uncached / write / read / output |
|---|---|---|
| bare | 1,820 / 0 / 11,392 / 5 | 6,367 / 0 / 56,768 / 971 |
| loadout | 1,820 / 0 / 11,392 / 5 | 11,822 / 0 / 59,627 / 1,071 |

Original judge outcomes, descriptive counts only; file-writing counts come
from the committed `outputs/` folders because these rows lack `wroteFile`:

| Prompt | Loadout | Bare | Tie | Split | Wrote a file, bare / loadout |
|---|---:|---:|---:|---:|---|
| c1-web-14 | 1 | 0 | 0 | 1 | 1 of 2 / 2 of 2 |
| c1-apps-08 | 2 | 0 | 0 | 0 | 0 of 2 / 2 of 2 |
| c1-debug-13 | 0 | 2 | 0 | 0 | 2 of 2 / 2 of 2 |

Across the six pairs: loadout 3 (50%, Wilson 95% 19–81%), bare 2
(33%, 10–70%), split 1 (17%, 3–56%). These intervals are descriptive only:
repeats on three selected prompts are not independent population samples,
and the measurement defects prevent a quality interpretation.

1. **Hidden-test defect.** The saved report says loadout passes 2 of 2 and
   bare 0 of 2. Both bare outputs pass the behavioral assertions but fail the
   Node process because the hidden test's fake button has no `focus()`.
   Escape correctly returns focus to the toggle, raising an uncaught
   `TypeError: button.focus is not a function`. Reproduced by copying each
   bare output and the hidden test into a temporary directory and running
   `node --test`. The prompt asks for focus handling where relevant; the
   judge prefers bare in both orders of both code pairs, citing focus return.
   The apparent hidden-test advantage is invalid. The hook added no context
   on either code run, so that loadout arm is close to bare plus idle MCP tools.
2. **Missing-deliverable measurement defect.** Three of four bare copy and
   document runs wrote no file: `c1-web-14/bare-1`, `c1-apps-08/bare-1` and `bare-2`.
   All four loadout copy and document runs wrote one. The file-only judge saw
   empty sides; its reasons explicitly cite missing files. The copy and document
   outcomes (loadout 3, split 1) largely measure file production, not content
   quality. Final responses were absent from the committable view, so their
   content cannot be recovered here. A rerun must expose both final responses and files.
3. **Cost and use.** `loadoutTools` is empty on every row. Only one skill
   was opened: `ux-copy`, on `c1-web-14/loadout-1`. Hook-injected skills are
   distinct from opened skills. Uncached input increased for every prompt;
   cache reads increased for the copy and document prompts and fell for the code
   prompt. These counters do not establish a monetary saving.

**Not shown:** any quality difference; any cost saving; a causal benefit from
skill use; generalization beyond these selected prompts; results for Claude,
other models or effort levels; per-request Codex caching behavior; Codex's
actual resolved model name, monetary cost or effective-input price.
The [rerun with the fixes](#c14-rerun-2026-10-26-codex-luna-with-the-fixes) is recorded next.

## C14 rerun (2026-10-26): Codex Luna with the fixes

**With both measurement fixes, loadout used more uncached input tokens than
bare on all three prompts; cache reads rose on two and fell on `c1-debug-13`.
It won both pairs of the one prompt where it changed the work (`c1-apps-08`).
This design adds loadout to a setup with no skills, so it cannot show the saving
loadout is meant to make; a saving is not shown.**

At main `781090a` (#64), with the first pilot's setup: WSL, Codex CLI 0.163.0,
requested model `gpt-6-luna`, explicit medium effort, a dedicated logged-in
`CODEX_HOME` without global instructions, and a fresh output folder. Same
command. Fourteen runs: two warm-ups, twelve measured, zero excluded; six pairs
judged by Claude Opus in both orders. Cost: Jev under $0.05 (operator-reported);
agent and judge subscription quota otherwise.

Raw [rows](results/2026-10-26T21-04-28Z-ab-pilot-luna-rerun/rows.jsonl), [outputs](results/2026-10-26T21-04-28Z-ab-pilot-luna-rerun/outputs/),
[verdicts](results/2026-10-26T21-04-28Z-ab-pilot-luna-rerun/verdicts.jsonl) and [report](results/2026-10-26T21-04-28Z-ab-pilot-luna-rerun/report.md), with no raw
streams.

Mean tokens per measured run (min–max), two repeats per cell; warm-ups
excluded. Codex reports thread totals, not individual requests. All
cache-write counters were zero.

| Prompt | Arm | Uncached input | Cache write | Cache read | Output |
|---|---|---:|---:|---:|---:|
| c1-web-14 | bare | 2,349 (1,972–2,726) | 0 | 24,640 (11,392–37,888) | 262 (126–397) |
| c1-web-14 | loadout | 6,827 (3,780–9,873) | 0 | 35,008 (30,720–39,296) | 394 (374–413) |
| c1-apps-08 | bare | 1,967 | 0 | 11,392 | 544 (473–615) |
| c1-apps-08 | loadout | 8,398 (4,534–12,262) | 0 | 47,616 (39,552–55,680) | 1,319 (1,275–1,363) |
| c1-debug-13 | bare | 8,834 (8,174–9,493) | 0 | 166,976 (164,736–169,216) | 2,446 (2,221–2,671) |
| c1-debug-13 | loadout | 15,759 (12,984–18,533) | 0 | 102,208 (95,872–108,544) | 2,131 (1,849–2,412) |

Loadout − bare, difference of means:

| Prompt | Uncached input | Cache write | Cache read | Output | Loadout runs with hook context | Skills opened |
|---|---:|---:|---:|---:|---|---|
| c1-web-14 | +4,478 | 0 | +10,368 | +132 | 1 of 2 | none |
| c1-apps-08 | +6,431 | 0 | +36,224 | +775 | 2 of 2 | 3, in one run |
| c1-debug-13 | +6,925 | 0 | −64,768 | −315 | 0 of 2 | none |

Judge outcomes, descriptive counts only:

| Prompt | Loadout | Bare | Tie | Split | Wrote a file, bare / loadout | Hidden test, bare / loadout |
|---|---:|---:|---:|---:|---|---|
| c1-web-14 | 1 | 1 | 0 | 0 | 1 of 2 / 2 of 2 | — |
| c1-apps-08 | 2 | 0 | 0 | 0 | 0 of 2 / 2 of 2 | — |
| c1-debug-13 | 0 | 1 | 0 | 1 | 2 of 2 / 2 of 2 | 2 of 2 / 2 of 2 |

Across the six pairs: loadout 3 (50%, Wilson 95% 19–81%), bare 2 (33%,
10–70%), split 1 (17%, 3–56%). As before, these are repeats on three selected
prompts, not population samples.

1. **The fixes worked.** All four code runs pass the hidden test; focus
   return no longer crashes it. The judge now sees final responses:
   `c1-web-14/bare-1` wrote no file and won both orders on its chat answer,
   which kept the one-sentence-per-option format. Both `c1-apps-08` bare runs
   answered in chat only and lost mainly on content: the missing essential
   and nice-to-have split in one repeat, the missing technology-comfort
   question in the other. One order also credited loadout's ready-to-send
   file.
2. **Loadout changed the work on one prompt.** On `c1-apps-08` the hook
   added context in both runs, and in one the agent opened three skills
   through `load_skill` (`to-questionnaire`, `user-research`,
   `brainstorming`), the only skills opened in the study; in the other run
   the hook injected `user-research` itself. Loadout won both pairs. It cost +6,431 uncached input, +36,224 cache read and +775 output
   tokens per run.
3. **On the other two it mostly did not.** On `c1-debug-13` the hook added
   nothing in either run, and both arms found the same root cause. In repeat
   1 only bare returned focus on Escape, which the judge cited for preferring
   bare; in repeat 2 the fixes were identical and the pair split on the tests.
   With no loadout text in those requests, the token differences come from
   what the agent did; two repeats cannot separate that from run-to-run
   variation. On `c1-web-14` the hook
   added context in one run, and the pairs split one each on format
   adherence.
4. **In the one warm-up per arm, the configured MCP server added no tokens.**
   The server is `required = true`, so a run that completes had it connected;
   the two warm-ups (one neutral prompt, no hook context) used identical
   tokens in both arms: 1,833 uncached, 0 written, 11,392 cache read. On this Codex
   version, loadout's MCP tool definitions did not enlarge the request. That
   fits Codex deferring MCP tool definitions until the agent searches for
   them; the mechanism is not verified from source here.
5. **What this design cannot show.** Loadout adds context and tools to a
   setup that has none, so this design cannot show the saving loadout is
   meant to make: replacing a natively installed library. Differences here
   come from the added context or from the agent's own work. Measuring that
   saving needs a baseline
   with the same library installed natively (as in
   [B1](#b1-results-2026-10-07-what-installed-skills-cost-per-request) and
   B11's [heavy arms](#b11-replacement-pilot-2026-10-23-completed-2026-10-26)).

**Not shown:** a cost saving; a quality difference beyond these six pairs; a
causal benefit from skill use; generalization beyond these selected prompts;
results for Claude, other models or effort levels; per-request Codex caching;
Codex's resolved model name, monetary cost or effective-input price.

## B1 results (2026-10-07): what installed skills cost per request

Note (2026-10-28): for current hosts, real names and loadout's current tools,
use [B12](#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts). The figures below describe generated names on Claude Code as
of 2026-10-07.

Note (2026-10-14): B1 measured the earlier `find_skills` tool text. The tool is now `find_tools` with a changed description (skills-only: 336 and 492 characters for the server instructions and the tool description, instead of 337 and 473), so the figures below describe the earlier text and are not remeasured.

Raw rows: [bench/results/2026-10-07T21-04-16-645Z-overhead/](results/2026-10-07T21-04-16-645Z-overhead/).
Claude Code CLI, haiku, two fresh sessions per arm, deltas over the
baseline's 6,728 input tokens (call 1 / call 2). The baseline is not bare:
inside the isolated CLI configuration it still lists 19 ambient skills and 2
claude.ai-synced plugins.

| Arm | Skills copied (discovered) | Claude input delta |
|---|---:|---:|
| impeccable | 1 (1) | +216 / +212 |
| superpowers | 15 (15) | +312 / +308 |
| anthropics | 19 (19) | +330 / +333 |
| top50 | 50 (50) | +477 / +476 |
| whole library | 1,262 (1,232; 30 omitted, cause unverified) | +12,283 / +12,284 |
| loadout MCP | 0 | +546 / +546 |

- The listing grows with the library: about **10 tokens per added skill**
  between 50 and 1,232 discovered skills, ((12,283 − 477) / 1,182). The
  listing cap does not bound it. Pack skills were listed under generated
  names (`b1:b1-0000`, …); the library's real folder names average 18.2
  characters against 7, so the cost with real names is not shown.
- The earlier ~140k-token figure for 1,262 skills summed full descriptions
  (HANDOFF). The measured cost is 12.3k tokens, about 11 times less. That
  estimate is withdrawn.
- **At 50 skills, loadout's tool definitions cost more than the native
  listing** (+546 against +477). A straight line between the 50- and
  1,232-skill arms crosses +546 near 57 skills. That is an interpolation of
  listing overhead only. Router calls, the skills loadout returns, and where
  real libraries cross over are not measured.
- Nearly all input was cache creation (uncached: 10 tokens). Multi-turn
  sessions, where the listing is read from cache after the first turn, are
  not measured, so cost in money per session is not shown.

Codex (codex-cli 0.160.1, offline `debug prompt-input`, rendered characters;
paid runs deferred, see the method): the whole rendered prompt stops growing
at about 15.7k characters over baseline by 50–64 skills (top50 +15,669,
cap-64 +15,725, cap-256 +15,766). All 256 skills in cap-256 stay visible. At 1,024
and 1,262 skills only **424 are visible** (the library arm adds +15,126).
Codex bounds the rendered listing and drops skills instead. The loadout arm's MCP tool
definitions are not part of the rendered text, so its Codex cost is not
shown.

Validity: the first attempt
([2026-10-07T20-59-10-578Z-overhead](results/2026-10-07T20-59-10-578Z-overhead/))
stopped after 2 paid calls. The inventory guard fired when a claude.ai-synced
plugin disappeared between the two baseline calls. Four diagnostic probes,
each killed at its init event and not committed, then agreed. Whether a
model request had started is not verified, so they count as up to 4 more
calls. The rerun passed every guard. Spend: 16 haiku calls with rows (about
136k input tokens) plus up to 4 probes, on the subscription. No Jev or Codex
spend.

## C20 results (2026-12-24): Jev loads more useful skills than plain retrieval

By the [rule fixed beforehand](#c20-method-preregistered-2026-12-24-jev-against-plain-retrieval),
Jev is **better**. On the 84 C1 test requests that need a skill it loaded a useful one
37 points more often than embeddings, the retrieval arm chosen on dev, even with
every unrated skill counted against Jev (95% interval 21 to 51), and 55 points more
often with them counted for it (42 to 65). The low end is above the 10-point line.
Jev is not shown to be better or worse at staying quiet when nothing is needed.

**C1 test** (201 requests, 84 need a skill; 95% Wilson intervals):

| | Jev 1.13.0 | embeddings (contender) | fusion, cosine cutoff | BM25 | fusion, BM25 cutoff |
|---|---:|---:|---:|---:|---:|
| Useful skill loaded, unrated not useful | **71%** (61–80) | 19% (12–29) | 20% (13–30) | 21% (14–31) | 25% (17–35) |
| Same, unrated useful | **74%** (64–82) | 35% (25–45) | 33% (24–44) | 42% (32–52) | 45% (35–56) |
| Same, blind lists only | **69%** (59–78) | 19% (12–29) | 20% (13–30) | 20% (13–30) | 26% (18–36) |
| Nothing loaded when none is needed | 76% (68–83) | 83% (75–89) | 85% (78–91) | 84% (76–89) | 77% (69–84) |
| Loads | 115 | 113 | 99 | 114 | 132 |
| useful / neutral / misleading / unrated | 78 / 29 / 2 / 6 | 19 / 2 / 1 / 91 | 22 / 0 / 1 / 76 | 19 / 1 / 0 / 94 | 25 / 3 / 4 / 100 |

**Jev minus retrieval, paired per request** (points, 95% interval; requests won and lost):

| Against | Useful loads, unrated against Jev | Useful loads, unrated for Jev | Quiet when none is needed |
|---|---|---|---|
| **embeddings** | **+37** (21 to 51), 42 to 11, p < 0.001 | **+55** (42 to 65), 48 to 2, p < 0.001 | −7 (−16 to +3), 12 to 20, p = 0.215 |
| fusion, cosine cutoff | +38 (24 to 51), 39 to 7 | +54 (41 to 64), 46 to 1 | −9 (−18 to 0), 9 to 20, p = 0.061 |
| BM25 | +30 (15 to 43), 34 to 9 | +52 (39 to 63), 46 to 2 | −8 (−16 to +1), 9 to 18, p = 0.122 |
| fusion, BM25 cutoff | +26 (13 to 38), 28 to 6 | +49 (36 to 60), 43 to 2 | −1 (−11 to +9), 16 to 17, p = 1.000 |

Trying to make Jev lose:

- **Every retrieval arm loses**, not only the contender, with every unrated skill
  against Jev. Embeddings also lose to each of the four other stored 1.13.0 sweeps
  (by 36 to 38 points, counted the same way).
- **It is not the cutoffs.** With none at all, one of retrieval's three best skills is
  on the blind list for 36–40% of the 84 requests. What Jev loads is on it for
  69%. Its first choice is on the list for 79%, against 23–30%.
- **It is not only the ratings Jev's own sweep collected.** On the blind lists alone,
  written before the judge saw any choice, the gap to embeddings is 50 points
  (36 to 61).
- **What is left in Jev's favour:** the judge is also a model that reads names and
  descriptions, and Jev's thresholds were tuned earlier against the same judge on
  other requests (v4). Neither can be tested with stored data.

Trying to make Jev win everything:

- **Not shown to know better when to stay quiet, at these cutoffs.** The point
  estimates favour retrieval, and the intervals reach from 18 points worse to 9 better.
  Jev's need score may still be the better signal: it separates requests that need a
  skill from the rest with an AUC of 0.79, against 0.70–0.72 for retrieval's best score.
  The differences are 0.07 to 0.10, each with a 95% interval just above 0. On dev they
  are 0.02 to 0.04 and not shown
  ([auc.mjs](results/2026-12-24-c20-retrieval/auc.mjs); computed after the results were
  seen, uncorrected).
- **29 of Jev's 115 loads are neutral and 2 misleading.** Whether retrieval has more of
  them is not shown, because most of its loads are unrated.
- **Misleading loads: not shown.** 91 of the 113 embedding loads are unrated.

**What it costs** (recorded in the five stored 1.13.0 sweeps; each retrieval arm is $0):

| | Jev's calls | Everything local, retrieval included |
|---|---:|---:|
| Cost per decision | $0.0012 | $0 |
| Latency, p50 by sweep | 0.5–1.7 s | 0.03–0.3 s |
| Latency, p95 by sweep | 1.0–4.6 s | 0.05–1.5 s |

Local time bounds what retrieval alone would take, with the embedding model already
loaded. Jev also needs the prompt, redacted, and the 200 candidates sent to
TypeSafe; retrieval sends nothing. Over the 201 test requests, $0.24 of Jev bought a
useful load on 31 to 46 more requests than embeddings, net, which is $0.005 to $0.008
each. So the money is not the issue. Whether the gain is worth the wait and the
third party is Erik's call.

**A better choice is not yet a better result.** On the public benchmark in
[C18's reading](#c18-what-is-already-published), Jev also put a correct skill first more
often than the two embedding retrievers (72% against 61% and 53% of the 61 held-out
tasks), and they still earned slightly more reward, with one skill per task (0.270 and
0.266 against 0.261) and with several (0.330 and 0.300 against 0.280). With several,
the retrievers gave a task one of its own skills about as often as Jev did (79% and 80%
against 77%), with lower precision (48% and 47% against 70%)
([Table 5](https://arxiv.org/abs/2612.33864), read 2026-12-24; no intervals). So the gain
measured here may not become better work, and nothing here tests that.

**Limits.** This tests the retrieval loadout has: BM25 and a small embedding model
(`bge-small-en-v1.5`) on the whole prompt. A stronger embedding model, a local
reranker, or a query shortened to the request's core was not tried. C1's prompts are
detailed (median 100 words), much of it instructions on how to work, which may pull
retrieval off topic; short prompts are not tested. One judge, one library, and no evidence
that a useful load improves the agent's result.

**The judging that remains.** The verdict does not depend on it. Rating the 97
unrated pairs of Jev and embeddings (46 test requests) would show the
misleading rate: about 5 adjudication batches by the same judge family (Claude,
since GPT wrote the requests), or roughly $0.50 of Claude usage at C1's average of
$3.68 for 42 batches. Not run.

Setup: 1,262 skills, 1,231 without the manual-only ones. Sources, counts and revisions
match library.sh, no file is newer than 2026-10-08, and none of the 4,784 skills
Jev reread in two sweeps is missing from the recomputed candidates
([check](results/2026-12-24-c20-retrieval/library-check.txt)). The skills' embeddings
were cached; only the requests were embedded (31 s). `judge.ts --offline` gives the same
per-arm figures. Rankings, arms, full report and latency script:
[results/2026-12-24-c20-retrieval/](results/2026-12-24-c20-retrieval/). Cost: $0.

## C20 method (preregistered 2026-12-24): Jev against plain retrieval

Written before any retrieval arm was scored. The question: on realistic
requests, does Jev choose skills better than BM25, embeddings or their fusion,
which cost nothing per decision and send the prompt to nobody?

**Data.** C1's 300 requests (dev 99, of which 44 need a skill; test 201, of which 84
do), the judge's blind lists and its ratings, all committed on 2026-10-08. $0: no
Jev, Claude or Codex call. The library has to be the one C1 used: its sources and
revisions are compared with [library.sh](data/library.sh), and every skill Jev
reread in the stored sweeps has to be among the 200 candidates that retrieval
finds today. More than 1% missing stops the work.

**Arms.** Each may load at most three skills, and none that is manual-only.

| Arm | Order | Score its cutoffs use |
|---|---|---|
| Jev | the stored decisions of [C17's 1.13.0 control](results/2026-12-24T11-57-32-sweep/), the version and code loadout ships | its own policy |
| fusion-cosine | reciprocal rank fusion (`hybridRank()`) | cosine similarity |
| embeddings | cosine similarity | cosine similarity |
| bm25 | BM25 | BM25 |
| fusion-bm25 | reciprocal rank fusion | BM25 |

The fusion's own scores come from ranks, so they cannot say "nothing fits".

**Cutoffs, on dev only.** A retrieval arm loads its best skill when that skill's score
is above a first cutoff, and then the second and third when they are above
another. The first is the lowest that loads something on no more dev requests that need
none than Jev does. The second is the lowest that loads no more skills in total on dev
than Jev does. So every arm gets Jev's quiet rate and its number of loads.
Neither cutoff looks at which skills are useful.

**Contender.** The arm that loads a skill from the blind list on the most dev requests
that need one (ties go to the order above). It is the one comparison that
answers the question; the other three are reported.

**Unrated loads.** Beyond the blind lists, the judge rated only what 1.13.0 loaded in
C1's own sweep, which favours Jev. So the paired difference is given at both ends:
with every unrated skill resolved against Jev, and with every one resolved for
it. A skill both arms loaded counts the same for both. The blind lists alone are a
third reading, the same for every arm, because the judge wrote them without
seeing any arm's choice. It is reported and does not decide.

**Verdict, on test, reported once.** Paired per request, exact two-sided sign test:

- *Useful loads* (84 requests that need a skill). Jev is **better** if it wins with
  p < 0.05 even with unrated skills against it, **worse** if it loses with p < 0.05
  even with them for it, and otherwise it is **not shown**.
- *Quiet* (117 requests that need none). Better or worse at p < 0.05, otherwise not
  shown. The cutoffs match this rate on dev; on test it can drift.
- Jev is better overall if it is better on one and not worse on the other. If each
  wins one, it is a trade-off and is reported as such.
- "By enough" is a judgement. The line used here is 10 points of useful loads at
  the low end of the interval. That is an assumption, for Erik to move.

If the verdict is not shown, the judging that would settle it is priced, not run.

**Also reported, and deciding nothing:** the ranking alone, without cutoffs
(is the best skill, or one of the best three, on the blind list); how well the score
that opens each arm's gate separates requests that need a skill (AUC); the contender
against the four other stored 1.13.0 sweeps, with the same cutoffs; and cost
and latency from recorded runs.

**Limits set in advance.** With 84 requests, a true gap under about 15 points will
often come out as not shown. One judge, one library, and a judge that read the
first 220 characters of each description. Useful here means what the judge says,
not a better task result (C18). Jev also offers skills it does not load, which this
leaves out.

The arms and the comparison are computed by
[retrieval-arms.ts](retrieval-arms.ts), committed with this section.

## C21 (2026-12-24): `jev-1.16.0` with a need gate of 0.3, measured, not adopted yet

**Update, C23 (2026-12-26):** the confirmation on new requests has run and does not support the switch, without showing that
1.16.0 is worse ([C23](#c23-2026-12-26-new-requests-do-not-support-moving-to-jev-1160-in-a-study-weaker-than-planned)).

[E25 A](#e25-a-jev-1160-on-short-prompts) found this policy safe on short prompts by a rule fixed
beforehand. C21 replayed the same stored answers to try to refute that before changing the default.
E25's result for this policy holds, but **the default stays `jev-1.13.0` with the gate at 0.5**:

- **It is unconfirmed on fresh requests.** Gate 0.3 was one of two candidates out of four that passed on these
  same test and everyday requests.
- **Nothing measured improves.** None of the 38 comparisons shows a gain for 1.16.0 in either run.
- **On full-length requests that need a skill, less reaches the agent.** A skill is injected on 9 and 8
  of 84, against 18 (p = 0.004 and 0.002), and a useful one is loaded or offered on 61 and 60, against 67
  (p = 0.031 and 0.016; 0.180 and 0.109 when unrated skills count as useful; 0.016 and 0.008 by the blind labels
  alone). Both comparisons were picked after the fact, without correction, so the p-values are only a guide.
- **1.13 has no retirement date.** TypeSafe's [blog](https://typesafe.ai/blog/jev-1-16) of 2026-12-16 expects
  "to give deprecation notices for both 1.13 and 1.14 in the next month, unless there are some serious
  surprises". Its [changelog](https://docs.typesafe.ai/changelog) of the same day says they "remain available
  and are not being deprecated with this release" (both read 2026-12-25).

**Corrected 2026-12-26.** This said that gate 0.3 alone passed E25's rule; 1.16.0 with today's thresholds passes too, by the
[registered scoring](#e25-a-jev-1160-on-short-prompts). The p-values now test each run instead of asking both runs to agree
against one control run, and eight rows with the blind labels alone were added. The decision does not change.

**What would change this:** a dated retirement notice for 1.13, or a confirmation on new requests with
this policy fixed in advance. That is [C19's proposed run](#c19-results-2026-12-24-without-the-need-gate-1160-recovers-the-useful-loads-on-c1-dev),
about $8, with gate 0.3 in place of the policy C19 chose, which E25 shows should not ship.

1.13.0 with the gate at 0.5 (today's defaults) against 1.16.0 with the gate at 0.3. "Useful" here lets C1's later ratings
win over the blind labels. Wilson intervals and the rows by blind labels are in the
[full table](results/2026-12-24-c21-default/check.md):

| C1 test split and everyday requests | 1.13.0 | 1.16.0, two runs | Gained / lost, run 1; run 2 | Both runs agree |
|---|---:|---:|---|---:|
| Everyday, none needed: something loaded, of 90 | 26 | 26, 26 | 7 / 7, p = 1.000; 7 / 7, p = 1.000 | 6 / 6 |
| Everyday, none needed: something loaded or offered, of 90 | 32 | 37, 38 | 11 / 6, p = 0.332; 12 / 6, p = 0.238 | 10 / 5 |
| Short, skill needed: useful skill loaded, of 84 | 50 | 50, 49 | 3 / 3, p = 1.000; 4 / 5, p = 1.000 | 3 / 3 |
| Short, none needed: something loaded, of 117 | 25 | 32, 32 | 10 / 3, p = 0.092; 10 / 3, p = 0.092 | 10 / 3 |
| Full-length, skill needed: useful skill loaded, of 84 | 60 | 57, 56 | 2 / 5, p = 0.453; 2 / 6, p = 0.289 | 2 / 5 |
| Full-length, skill needed: useful skill loaded or offered, of 84 | 67 | 61, 60 | 0 / 6, p = 0.031; 0 / 7, p = 0.016 | 0 / 6 |
| Full-length, skill needed: a skill injected, of 84 | 18 | 9, 8 | 0 / 9, p = 0.004; 0 / 10, p = 0.002 | 0 / 9 |
| Full-length, none needed: something loaded, of 117 | 28 | 24, 26 | 6 / 10, p = 0.454; 6 / 8, p = 0.791 | 6 / 8 |

- **The replay is sound.** A second implementation of the rule gives the stored loads for all 2,070
  decisions.
- **That 1.16.0 loses no useful loads is not shown.** The full-length count leans against it, and 84
  requests cannot exclude a real loss of a few.
- **The version and the gate go together.** 1.13.0 with the gate at 0.3 loads something on 40 of 90
  everyday requests, and 1.16.0 with the gate at 0.5 loads a useful skill on only 40 and 38 of 84 short
  requests.
- **Not measured:** `find_tools` with the new gate, whether agents still get a useful skill as often as in
  [E25 C](#e25-c-which-skills-reach-the-agent), and whether the finished work changes.

**If TypeSafe retires 1.13.0 while it is pinned** (traced in the code): the client marks an HTTP 400 whose
message starts with "Unknown model:" and does not retry it ([jev.ts](../src/jev.ts)), and routing falls
back to keywords ([route.ts](../src/route.ts)). The hook does not pass keyword picks on, so automatic
suggestions stop; only skills the user names are still added ([hook.ts](../src/hook.ts)). The user gets
one warning per session, and `loadout doctor` names `jev.model`. That a retired version is rejected this way is an
assumption: the error is [recorded](results/2026-12-24-c17-jev-version/probe.txt) only for versions that
never existed. Another error would give the same fallback without that warning.

The table comes from [check.ts](results/2026-12-24-c21-default/check.ts): stored answers, $0.

## C19 results (2026-12-24): without the need gate, 1.16.0 recovers the useful loads on C1 dev

**Update, E25 (2026-12-24):** the policy chosen here loads something on more than half of short everyday
requests, so it should not ship. A need gate of 0.3 passes on short prompts and on C1 test
([E25 A](#e25-a-jev-1160-on-short-prompts)). It is the policy to preregister if the confirmation below is run
([C21](#c21-2026-12-24-jev-1160-with-a-need-gate-of-03-measured-not-adopted-yet)).

By the [rule fixed beforehand](#c19-method-preregistered-2026-12-24-a-policy-for-jev-1160),
a policy recovers the loss: no need gate, and P(exact) ≥ 0.5 instead of 0.8. That
earns a confirmation on new requests, not a new default. **The policy is not safe to
ship on this evidence:** C1 has no short everyday requests, which are what the gate was
added for (below). $0, no model calls.

**C1 dev** (99 requests, 44 need a skill; 95% Wilson intervals; pairs are unrated
not useful / unrated useful; three of the nine changed policies, the rest in
[replay.md](results/2026-12-24-c19-retune/replay.md)):

| | 1.13.0 control | 1.16.0 today, run 1; run 2 | Gate 0.3, run 1; run 2 | No gate, run 1; run 2 | **Chosen**: no gate, P(exact) ≥ 0.5, run 1; run 2 |
|---|---:|---:|---:|---:|---:|
| A useful skill loaded, of 44 | 30 / 30 (68%, 53–80) | 20 / 22; 20 / 20 (45%, 32–60) | 29 / 31; 28 / 28 | 33 / 36; 32 / 33 | **34 / 37; 34 / 36** (77%, 63–87) |
| Something loaded when none is needed, of 55 | 12 (22%, 13–34) | 8; 7 | 10; 10 | 10; 10 | **11; 10** (20%, 12–32; 18%, 10–30) |
| Loaded skills that are useful | 71% / 74% | 65% / 78%; 66% / 77% | 66% / 81%; 66% / 80% | 67% / 83%; 67% / 82% | 67% / 84%; 66% / 83% |
| Unrated loads | 2 of 65 | 5 of 37; 4 of 35 | 8 of 53; 7 of 50 | 9 of 58; 8 of 55 | 12 of 73; 12 of 71 |

(Intervals in the useful-load row are for unrated loads counted as not useful.)

- **Against today's policy on 1.16.0**, the chosen one gains a useful load on 12
  requests and loses none (13 and 0 with unrated useful; p < 0.001 for both).
- **Against the control**, 5 requests gain and 1 loses (p = 0.219; 7 and 0, p = 0.016,
  with unrated useful). Loads where none is needed: 4 fewer, 3 more (p = 1.0). (Noted 2026-12-26: these ask two runs to
  agree against one, so the p-values are only a guide. The choice and the recovery rule do not use them.) So
  1.16.0 is no longer shown to be worse. Better than, or equal to, 1.13.0 is **not
  shown**; 44 requests are too few.
- **The gate does the work.** Removing it, with P(exact) still at 0.8, recovers 32–33
  of 44. The lower P(exact) adds 1–2 requests and 15–16 loads, so whether it helps is
  not shown.
- **How firm the choice is.** With one request left out, the same policy is chosen in 98
  of 99 cases. With 20 random requests left out it is chosen in 71% of 2,000 draws, and
  some policy without a gate in 97%. On the 20 left out, the policy chosen without them loads a
  useful skill on 75% of needed requests (today's 45%, control 68%) and something on 19%
  of the others (14%, 22%). The draws reuse the same 99 requests, so this is no
  substitute for new ones.

**Why no gate may fail outside C1.** The gate was added for tasks that need no skill.
On the [gold tasks](#the-need-gate-is-the-main-lever-test-pooled), under an earlier
policy and earlier questions, needless loads were 5% with the gate at 0.5,
68% at 0.4 and 72% without, so a lower gate may fail the same way. C1's requests run
65–218 words. No stored 1.16.0 answers cover short, everyday requests, so what this
policy does there is unknown. It is also at the edge of the values tried, so these
data show no best threshold inside the range.

**Looked at after the choice** (descriptive):
- 1.13.0 gains from removing the gate too: 32 of 44 with the gate alone removed, against
  1.16.0's 33 and 32. [C12](#c12-2026-10-19-the-need-gate-on-c1-dev) saw the same and could not
  show a gain. Part of the recovery is thus the gate's removal, not a fit to 1.16.0.
- With P(exact) ≥ 0.5 as well, 1.13.0 loads a useful skill on 35 of 44, and something
  on 21 of the 55 no-need requests, up from 12; 1.16.0 stays at 11 and 10. On these
  requests the lower cutoff adds many needless loads for 1.13.0 and hardly any for 1.16.0.
- The chosen policy loads or offers something on 13 and 14 of the 55 (9 and 9 under
  today's; 24 for the control), and loads 0.72–0.74 skills per request (0.35–0.37;
  0.66).

**Not shown:** misleading loads; the quality of the 13 distinct unrated loads (12 per
run); C1 test, which no changed policy was run on; any other library; agents' results.

**What a confirmation would cost** (an estimate; nothing spent, Erik decides). New
requests are needed: C1 dev chose this policy and C1 test has been reported in C1, C13 and C17.
Proposed: 300 requests written as C1's were, plus 60 short everyday ones that need no
skill, by a model that never saw the library. The policy above is fixed in advance; the
stored answers also score "no gate alone" and "gate 0.3" at no extra Jev cost.

| Step | Until 2026-12-31 UTC | After |
|---|---:|---:|
| Writing 360 requests with Codex, on the ChatGPT plan (quota, not measured) | $0 | $0 |
| 1.16.0 twice (C17: $0.18 per 300 at half price) | $0.43 | $0.86 |
| 1.13.0 once, the control ($0.35 per 300) | $0.42 | $0.42 |
| Judging with Opus: blind once, then the loads of one run of each version | about $7 | about $7 |
| **Total** | **about $8** | **about $8.30** |

Judging is the uncertain part. C1's 300 cost $3.68 for a blind pass and one
adjudication, and the 315-request control, which reused its blind answers, $2.08.
That puts a blind pass near $1.70 and an adjudication near $2.00 per 300, so 360 requests
with two adjudications come to about $6.80, at October's prices and usage. Adjudicating the second
1.16.0 run adds up to $2.50; its loads that repeat the first run's need no rating.
Suggested caps: $1.50 of Jev and $10 of judging. The half price saves about $0.40, which
is no reason to hurry: with about 130 of 300 requests needing a skill, as in C1, and
versions disagreeing on 14% of them, as here, the paired 95% interval is about ±6 points.
If the versions are equal, that usually rules out a loss of 10 points; it cannot show equality.

Rows: C17's sweeps; labels and ratings from the 2026-10-08 sweep. From the
repository root: `npx tsx bench/results/2026-12-24-c19-retune/replay.ts --changed`.
The "after the choice" table was added to the script once the result was known; the
rest of the output did not change. The method's "297 stored loads" are 297 decisions,
99 per sweep.

## C19 method (preregistered 2026-12-24): a policy for `jev-1.16.0`

Written before any replay with changed thresholds. The question: with thresholds
chosen for it, does `jev-1.16.0` recover the useful loads it loses under
thresholds tuned on 1.13.0? Offline: `decide()` runs again on the answers C17
stored, at $0. The default model and thresholds do not change here, whatever the
result.

**Already seen, so this is not a blind choice.** On the same 99 C1 dev requests,
[C17's diagnosis](#c17-results-2026-12-24-1160-loads-fewer-useful-skills-so-loadout-pins-1130)
showed that the need gate was closed on 10 and 9 of the 11 lost loads, that a
useful skill passed the P(exact) cutoff in only 6 and 5 of those, that 1.16.0's
need scores have a median of 0.39–0.40 where no skill is needed, and that a useful
skill's median P(exact) fell from 0.85 to 0.66–0.67. A reviewer had also seen
that a gate at 0.3 changes 11 rows per sweep, not whether for better. The
policies below are aimed at those facts. C12 tried other gates on 1.13.0's answers.

**Requests.** C1 dev only (99; 44 need a skill). The script drops C1 test by
`splitOf()` before it replays or prints anything. The control is C17's 1.13.0
sweep with today's thresholds, and both 1.16.0 sweeps are replayed.

**Policies.** Today's (need 0.5, P(exact) 0.8) and nine others, in this order:

| P(exact) at least | Need at least |
|---|---|
| 0.8, as today: the gate alone | 0.4, 0.3, 0 (no gate) |
| 0.65, about a useful skill's median on 1.16.0 | 0.4, 0.3, 0 |
| 0.5, more likely than not | 0.4, 0.3, 0 |

The winner rule, the share cutoff and the limits stay as they are. A lower
P(exact) with the gate at 0.5 is left out: the gate is what closed most of the
lost requests.

**Unrated loads** are counted twice, as not useful and as useful, as in C17. The
choice uses "not useful"; the policy the other counting would choose is reported.

**Choice.** Among policies that load something on no more of the requests that
need nothing than the control does (12 of 55), in each 1.16.0 run: the one with
the most requests with a useful load, summed over both runs. A tie goes to the
earlier one in the order above. Today's policy is always available.

**Recovery.** The chosen policy recovers the loss if all four hold in both runs:

1. Useful loads on at least the control's count less 2 (28 of 44). The margin of
   2 requests is a judgement, not a measured noise level.
2. More requests gain a useful load over today's policy on 1.16.0 than lose one,
   exact sign test p < 0.05. A request counts when both runs agree.
3. Loads on no more of the no-need requests than the control.
4. Loaded skills that are useful at or above C17's floor (55.8% with unrated not
   useful, 62.0% with unrated useful).

Passing under both countings is *recovered*; under one, *unresolved*; under
neither, **"no policy recovers it"**, whatever a policy that was not chosen
shows. All ten are reported either way.

**How firm the choice is.** The choice is repeated with each request left out, and
2,000 times with 20 random requests left out. The policy chosen without those 20
is scored on them, because the best of ten scored on the requests that chose it
looks better than it is.

**Limits set in advance.** 44 requests cannot show that 1.16.0 equals 1.13.0.
"Recovered" would only justify asking Erik to pay for a confirmation on new
requests; it would not change the default. The ratings cover what 1.13.0 loaded in
C1, so a policy that loads other skills has more unrated loads. Misleading loads
cannot be shown.

Computed by [replay.ts](results/2026-12-24-c19-retune/replay.ts), committed with
this section. Before this commit it ran with today's thresholds only: it
reproduces the 297 stored loads (99 in each of the three sweeps) and C17's counts.

## C17 results (2026-12-24): 1.16.0 loads fewer useful skills, so loadout pins 1.13.0

By the [rule fixed beforehand](#c17-method-preregistered-2026-12-24-which-jev-version-loadout-runs),
`jev-1.16.0` is worse on C1 dev under both countings of unrated loads: useful
loads fall below the earlier range in both runs, and it loses to the control on
the same requests. The default is `jev-1.13.0`. The
thresholds are unchanged, so this is 1.16.0 under a policy tuned on 1.13.0, not
a verdict on the model.

**C1 dev, which chose** (99 requests, 44 need a skill; 95% Wilson intervals;
load precision as unrated not useful / unrated useful):

| | 1.13.0 control | 1.16.0 run 1 | 1.16.0 run 2 | 1.14.0, for information |
|---|---:|---:|---:|---:|
| A useful skill loaded | 68% (53–80) | **45%** (32–60) | **45%** (32–60) | 68% (53–80) |
| Useful loaded or offered | 80% (65–89) | 52% (38–66) | 55% (40–68) | 75% (61–85) |
| Nothing loaded when none is needed | 78% (66–87) | 85% (74–92) | 87% (76–94) | 71% (58–81) |
| Loaded skills that are useful | 71% / 74% | 65% / 78% | 66% / 77% | 66% / 76% |
| Unrated loads | 2 of 65 | 5 of 37 | 4 of 35 | 7 of 70 |

Paired with the control, each 1.16.0 run alone lost a useful load on 11 requests and gained one on 1
(p = 0.006); with unrated loads counted useful, 10 and 2 (p = 0.039), and 11 and 1 (p = 0.006). Both
runs agree on 9 lost and 1 gained (8 and 1 with unrated loads counted useful), and on 6 more quiet
requests and 2 fewer.

**Corrected 2026-12-26.** This gave p-values for the requests on which both runs agree. Two runs against one control run
do not gain and lose equally often by chance, so those counts are now description only. The registered check used them and the script
still applies it; the tests of each run alone show the same loss. On C1 test, 17 and 2 (p = 0.00073), and 18 and 2 (p = 0.00040;
[short.md](results/2026-12-24-e25-evaluation/short.md)). Quieter is still not shown on dev (p = 0.289 and 0.180). The choice does
not rest on this test: useful loads also fell below the earlier range.

**C1 test, which reports** (201 requests, 84 need a skill):

| | C13, 1.13.0, three runs | 1.13.0 control | 1.16.0 run 1 | 1.16.0 run 2 |
|---|---:|---:|---:|---:|
| A useful skill loaded | 70% (60–79) | 71% (61–80) | 54% (43–64) | 52% (42–63) |
| Useful loaded or offered | 80% (70–87) | 80% (70–87) | 57% (46–67) | 56% (45–66) |
| Nothing loaded when none is needed | 75% (67–82) | 76% (68–83) | 88% (81–93) | 85% (77–90) |
| Loaded skills that are useful | 65–67% / 70–71% | 68% / 73% | 71% / 81% | 68% / 77% |
| Unrated loads | 7, 3, 4 of ~115 | 6 of 115 | 7 of 70 | 7 of 71 |

- **1.13.0 still holds on main.** The control is within C13's intervals on every
  measure, so the changes since C13 did not move routing on these requests.
- **1.16.0's useful loads are below C13's test interval** (60–79%). That is the
  condition to settle before a live trial uses 1.16.0.
- **Where the loads are lost, on dev** ([diagnosis](results/2026-12-24-c17-jev-version/diagnosis.md);
  descriptive, no other threshold tried): mostly at the need gate. Each 1.16.0 run
  lost 11 of the control's 30 useful loads, and the gate was closed on 10 and
  9 of them. In 6 and 5 of those a useful skill still passed the 0.8 cutoff on
  P(exact), so that cutoff alone does not explain them. Need scores fell most where
  no skill is needed (median 0.39–0.40 against 0.51), which fits the quieter runs.
- **Shifted scores or weaker answers: not shown.** Both versions shortlist a useful
  skill about equally often (42 and 41 of 44), and P(exact) separates
  useful from other shortlisted skills about equally well (AUC 0.86–0.88 against
  0.89), though a useful skill's median falls from 0.85 to 0.66–0.67. The
  need score separates requests that need a skill slightly less well (AUC
  0.66–0.67 against 0.71); on 99 requests that difference is not tested.
  Whether retuning would recover the loss is not shown either.
- **Label bias.** Beyond the judge's blind lists, the ratings cover what 1.13.0
  loaded in C1, which favours it. Counting 1.16.0's unrated loads as useful bounds
  that for loads, and the result stands.
- **Misleading loads: not shown**, as in C13.
- **1.14.0**, which `jev-latest` means today, matched the control's useful loads
  on dev. One dev run could not choose it and does not show it equal.
- **Stability:** 1.16.0's two runs loaded the same set on 97% of test requests
  (195 of 201). C13's 1.13.0 figure, 91%, is over three runs, so the two are
  not comparable.
- **Latency:** test p50 0.6 s for the control and 0.7 and 0.6 s for 1.16.0; p95
  1.2, 1.8 and 0.9 s. The runs were minutes apart, so no difference is shown.
- **Cost per decision:** $0.0012 for each version at the list price; half for
  1.16.0 until 2026-12-31 UTC.

**What this leaves open.** TypeSafe expects to give 1.13 a deprecation notice
within about a month and has published no retirement date (read 2026-12-24). Moving
to 1.16.0 means retuning on C1 dev or new requests, the need gate first, then a
report on requests not used for tuning. It may turn out that no threshold
recovers the loss.

An unknown model name gets HTTP 400 with `Unknown model: <name>`
([probe](results/2026-12-24-c17-jev-version/probe.txt)). That a retired version
gets the same answer is assumed; TypeSafe does not document it.

Setup: commit 811018b; 1,262 skills, 31 of them manual-only and no longer ranked
(counted with `scanLibrary()` after the sweeps; the rows do not store it); no keyword fallbacks in 999 decisions. Rows:
[1.16.0 run 1](results/2026-12-24T11-54-52-sweep/),
[1.13.0](results/2026-12-24T11-57-32-sweep/),
[1.14.0](results/2026-12-24T11-59-35-sweep/),
[1.16.0 run 2](results/2026-12-24T12-00-10-sweep/). Choice, diagnosis, stability and
scripts: [results/2026-12-24-c17-jev-version/](results/2026-12-24-c17-jev-version/).
Cost: Jev $0.83, from the tokens the API reported at the published prices
(1.16.0 $0.18 twice, 1.13.0 $0.35, 1.14.0 $0.12); the invoice was not checked.
Scoring $0.

## C17 method (preregistered 2026-12-24): which Jev version loadout runs

Written before the first sweep. `jev-latest`, loadout's default, answered as
`jev-1.13.0` in every committed run and now means `jev-1.14.0`
([models](https://docs.typesafe.ai/models), read 2026-12-24). TypeSafe
guarantees `jev-1.16.0` until at least 2028-12-16 and
[expects](https://typesafe.ai/blog/jev-1-16) to give deprecation notices for
1.13 and 1.14 within about a month. The default will name one version; this
decides which.

**Runs.** C1's 300 requests, on one commit, with the library, embeddings and
policy of C13, at concurrency 2, in this order:

| | Version | Requests | Expected cost |
|---|---|---|---:|
| 1 | `jev-1.16.0` | all 300 | $0.18 |
| 2 | `jev-1.13.0`, the control | all 300 | $0.35 |
| 3 | `jev-1.14.0`, for information; it cannot be chosen | dev, 99 | $0.12 |
| 4 | `jev-1.16.0` again | all 300 | $0.18 |

1.13.0 runs again because main has changed since C13. Costs are C13's tokens at
$0.042 per million, and $0.021 for 1.16.0 (its price until 2026-12-31 UTC). The
cap is $1 of Jev, and no sweep starts that could pass it. A sweep with more than 15
keyword fallbacks (5%) cannot be used for the choice. It is repeated only if the
cap allows.

**Scoring.** Offline against C1's judgements, as in C13. A load the judge
never rated is scored twice, as not useful and as useful.

**Choice, on C1 dev only** (99 requests, 44 of which need a skill).
`jev-1.16.0` becomes the default unless it is shown to be worse; then the default
is `jev-1.13.0`. The burden is on showing 1.16.0 worse because it is the only
version with a guaranteed lifetime. It is worse if either holds:

1. *Below the earlier range.* In either 1.16.0 run, one of these is under the
   lowest 95% Wilson bound of C13's three C1 dev runs:

   | | Unrated not useful | Unrated useful |
   |---|---:|---:|
   | A useful skill loaded, when one is needed | 53.4% | 53.4% |
   | Nothing loaded, when none is needed | 61.7% | 61.7% |
   | Loaded skills that are useful | 55.8% | 62.0% |

2. *Loses to the control on the same requests.* For the first two rows above, a
   request counts against 1.16.0 when both its runs fail and the control
   succeeds, and for it in the opposite case. An exact two-sided sign test with
   p < 0.05 against it is a loss.

Each check runs under both countings of unrated loads. Failing under both makes
1.16.0 worse. Failing under one is *unresolved*: it does not block 1.16.0, but
the result says so and Erik decides before a live trial whether to pay for
judging those loads.

**Limits set in advance.** With 44 and 55 requests per row, check 1 only
catches a fall of about 15 points, so passing means "not shown to be worse", not
"as good". Dev was used to diagnose the router (C4, C12), but no threshold was
tuned on it.

**Reported, not used to choose:** C1 test on the same measures, stability,
latency, cost, and 1.14.0. If 1.16.0's test scores fall under C13's test
intervals, that is reported and settled before a live trial. No threshold is
retuned, whatever the result.

The checks are computed by
[choose.ts](results/2026-12-24-c17-jev-version/choose.ts), committed with this
section.

## C13 (2026-10-16): pure-Jev baseline on main

Before more Claude Code and Codex spend, the router on main (155d7ec, after
D15 and B7) was measured with Jev alone: three identical sweeps of v4's 315
requests and of C1's 300, and the gold-label route bench. No retuning, no new
judging: the sweeps are scored offline against the earlier judgements
(`judge.ts --offline`, backlog C13). Library and embeddings as in v4 and C1.

**Quality, test split** (95% Wilson intervals). Offline scoring reuses the
judge's earlier ratings; a load it never rated is "unrated", and load
precision is given as a pair: unrated counted not useful / counted useful.

Usefulness rows are lower bounds: they count only skills the judge already rated helpful.

| | v4 runs 1 / 2 / 3 (121 need) | v4 control, post-E9 | C1 runs 1 / 2 / 3 (84 need) | C1 at 7d90442 |
|---|---|---:|---|---:|
| A useful skill loaded | 74% / 74% / 74% (65–81) | 72% | 70% / 70% / 70% (60–79) | 73% |
| Useful loaded or offered | 85% / 86% / 87% | 85% | 80% / 80% / 80% | 80% |
| Nothing loaded when none is needed | 82% / 82% / 82% | 82% | 75% / 75% / 75% | 74% |
| Loaded skills that are useful | 78–82% / 80–82% / 79–82% | 80% | 65–71% / 67–70% / 67–70% | 64% |
| Unrated loads | 7 / 4 / 5 of ~155 | — | 7 / 3 / 4 of ~115 | — |

- Quality on main is within the intervals of the earlier runs on both
  request sets. C1's precision gap against v4 is still there.
- Misleading loads: **not shown.** Offline scoring counts only loads the
  judge already rated misleading (1–2%), and the unrated loads could be
  misleading too. C1's 7% at 7d90442 is not comparable until they are judged.
- v4 is scored against the post-E9 control's ratings only. Pooling all four
  earlier v4 judgings fails: the judge rated the same request and skill
  differently in two of them (`integrations-04`, `cli-creator`).
- "Missed a clearly better skill" is not shown offline.

**Gold tasks** (route bench, 199 tasks × 1,000 / 5,000 / 20,000 skills,
policy tuned on dev, reported on test): recall 93% / 92% / 90% with 5%
needless loads at the default budget; v3 had 94% / 95% / 93% with 5%. A second
complete run of the same bench, started 10 minutes earlier on the same
checkout (its origin was not recorded), gave 93% / 93% / 92%, 5% needless.
Both are within v3's pooled interval (90–96%).

**Stability** (`bench/stability.ts`, test split):

| | v4 (213) | C1 (201) |
|---|---:|---:|
| Same loaded set in all three runs | 89% (190) | 91% (183) |
| Mean pairwise Jaccard, loaded | 0.95 | 0.95 |
| Same loaded-or-offered set in all three runs | 83% (177) | 84% (168) |

- About one request in ten gets a different loaded set on an identical rerun.
  Single-run differences smaller than that are noise.
- Keyword fallbacks: 1 in 1,815 decisions.
- Latency per decision fell within the hour (test split): p50 from 2.8 s
  (v4) and 2.0 s (C1) in the first runs to 1.0 s and 0.9 s in the last, p95
  from 6.6 s and 5.2 s to 1.3 s and 1.1 s. Both parts fell: the Jev calls'
  wall time (p50 2.1 → 0.9 s, v4, all rows) and the local remainder (0.57 →
  0.10 s).
  The machine ran other work during the first runs, and a Jev call's wall time
  includes client-side delay, so the cause is not shown.
- Cost per decision: $0.00122 (v4) and $0.00117 (C1).

Rows: `results/2026-10-16T17-39-02-sweep/`, `18-07-05`, `18-19-29` (v4);
`17-54-45`, `18-15-07`, `18-22-14` (C1); `18-24-39-…` and `18-14-42-…` (gold);
`results/2026-10-16-jev-baseline/` (stability and the scripts that ran the
burn and the scoring); the gold numbers are in each gold run's `summary.md`. Cost: Jev $2.21 for the sweeps and about
$0.57 per gold run; scoring $0.

## C4 (2026-12-23): where irrelevant loads come from, C1 dev

C12 showed that the need gate's verdict is not the final load. This audit
replays `decide()` on the same stored answers (C1's 99 dev requests, four
sweeps) and splits the loads themselves. [selection-audit.ts](selection-audit.ts);
no model calls, $0. The replay reproduces the loads, their order, the offers
and the injection flags in 396 of 396 rows. C1 test was not scored.

Ratings are the 2026-10-08 judge's. A rating it gave with run 1's loads in
view overrides its blind list, as in `judge.ts --offline`, so the share of
useful loads here (70%) is higher than C12's blind-list figure (54%,
142/263). A load is "unrated" when it is neither on the blind list nor rated
afterwards; that does not make it harmful. This describes those stored
decisions, not the router's current quality.

**Loads by the rule they passed** (four runs pooled, which repeats each
request, so pooled intervals are optimistic; the last two columns count each
request and skill once per rule):

| Rule passed | Loads | Helpful / neutral / misleading / unrated | On none requests | Injected | Distinct pairs | Rated neutral or misleading |
|---|---:|---|---:|---:|---:|---|
| P(exact) only | 104 | 78 / 19 / 0 / 7 | 14 | 0 | 33 | 5 (15%, 7–31%) |
| Close winner only | 70 | 36 / 28 / 4 / 2 | 32 | 0 | 22 | 9 (41%, 23–61%) |
| Both | 89 | 69 / 20 / 0 / 0 | 20 | 26 | 26 | 5 (19%, 9–38%) |

- **None requests:** 53 of 220 rows load something (24%, 19–30%), mostly the
  same requests: 12 of 55 in every run, 3 in some. Two of the 55 load a skill
  the judge later rated helpful (`c1-integrations-04`, `c1-devops-14`).
- **Close-winner-only loads** are the largest share of known irrelevant loads,
  but the intervals overlap, and the comparison was made after seeing the data.
- **Injected:** 26 loads, 22 helpful and 4 neutral.
- **Misleading:** one pair, in every run (`collect-user-input` on
  `c1-web-22`). Dev cannot show a change in misleading loads.
- **Business:** 7 requests, 1 needing a skill. None of the 11 loads is known
  to be useful (10 neutral, 1 unrated), and 11 of 24 none rows load something.
  **Web:** 8 requests, 7 needing a skill; of 41 loads, 28 are helpful,
  8 neutral, 4 misleading (that one pair) and 1 unrated.
- **Misses:** 58 of 176 needed rows load no known-useful skill; 14 of 44
  requests in every run, 2 in some. In 30 rows the gate was quiet, in 21 the
  useful skill was offered but not loaded, in 7 it was shortlisted below both
  rules. One of the 8 essential requests misses in every run; its skill is
  offered.
- **Stability:** the loaded set is the same in all four runs for 84 of 99
  requests (85%, 76–91%).

**One specificity rule: no gain.** Jev already answers, per candidate, whether
the skill is specifically about something the request names (`specific`). The
rule: a selected skill also needs `specific` ≥ 0.5, the midpoint of a yes/no
answer. Rule and conditions were written down and committed before the first
run on real rows; this audit tried no other value.

| Four runs pooled | Current | With the rule |
|---|---|---|
| Needed requests with a useful load | 67% (118/176) | 67% (118/176) |
| None requests with a load | 24% (53/220) | 24% (53/220) |
| Useful loads, unrated not useful / useful | 183 / 192 of 263 | 182 / 191 of 262 |

- It removes 1 of 263 loads, and that one is helpful (`systematic-debugging`
  on `c1-debug-02`, one run). No request gains or loses, so it fails two of
  its four conditions: more requests helped than harmed (sign test p < 0.05),
  and higher load precision.
- **Why:** Jev calls nearly every skill it selects specific, irrelevant ones
  included. The median answer is 0.91 for helpful pairs and 0.88 for neutral
  or misleading ones; AUC 0.61 (49 against 19 pairs, no interval computed).
- **No-go:** this rule does not earn a fresh evaluation, and nothing in the
  policy, prompts or defaults changed.

Not shown:
- Another cutoff, or a rule on the winner alone. C1 dev has now been used
  for C12 and C4, so a new rule needs new requests, written by a model that
  never saw the library and judged blind.
- Whether a differently worded question would separate the loads. That needs
  new Jev answers.
- Anything on C1 test, another library, or agents' results.

Raw: [report-dev.md](results/2026-12-23T00-55-00-c4-selection-audit/report-dev.md),
which names every load not known to be useful. The stored answers are the four
sweeps' `decisions.jsonl`; labels and ratings are in the 2026-10-08 sweep.
From the repo root, judged sweep first:

```
npx tsx bench/selection-audit.ts --out bench/results/2026-12-23T00-55-00-c4-selection-audit/report-dev.md \
  bench/results/2026-10-08T13-13-52-sweep bench/results/2026-10-16T17-54-45-sweep \
  bench/results/2026-10-16T18-15-07-sweep bench/results/2026-10-16T18-22-14-sweep
```

## C12 (2026-10-19): the need gate on C1 dev

A local Codex run (2026-10-13) got no skill on a task where one plainly
applied. One case proves nothing, so the gate was audited on C1's 99 dev
requests against the Opus blind labels (8 essential, 36 helpful, 55 none),
by replaying `decide()` on the Jev answers stored in four C1 sweeps: the
2026-10-08 sweep (the one the labels were made for) and the three
2026-10-16 reruns. `bench/need-audit.ts`; no model calls, $0. The replay
reproduces the stored loaded set in 396 of 396 rows. C1 test was not scored:
no change was made.

The gate is `need < 0.5` selects nothing, where `need` is the mean of three
Jev answers (`needScore()`). The rule was set after the pooled sweep was
seen and before the paired table: change the threshold only if, per request,
more needed requests gain a useful load than lose one (exact sign test,
p < 0.05) without a significant rise in needless loads.

**The gate against the judge, dev, threshold 0.5** (95% Wilson; the four
runs repeat the same 99 requests, so pooled intervals are optimistic):

| Run | False "no skill": judge helpful or essential | Essential only | Gate says "skill": judge none |
|---|---|---|---|
| 1 / 2 / 3 / 4 | 20% / 16% / 16% / 16% (9 or 7 of 44) | 0 of 8 in each | 58% / 56% / 55% / 56% (of 55) |
| pooled | **17%** (30/176, 12–23%) | 0% (0/32, 0–11%) | 56% (124/220, 50–63%) |

- **The gate never silenced an essential request** (0 of 32 rows).
- It silenced 30 of 176 helpful-or-essential rows. Seven requests (16% of
  the 44) were quiet in all four runs, all labelled helpful, with mean `need`
  0.34 to 0.46. Their useful skills are mostly generic ones
  (`webapp-testing`, `frontend-ui-engineering`, `docx`/`pdf`), with some
  specific ones among them (`supabase`, `api-and-interface-design`,
  `property-based-testing`, `surgical-patch`, `lean-build`). Suppressing
  generic skills is what the gate is for; it gets these wrong when the judge
  counts a generic skill as helpful.
- "Skill" for a none request is not a load: the fit threshold then loads
  nothing for 76% of none rows (167/220, 70–81%). The gate passes more than
  it loads.
- `need` separates the judge's labels weakly: AUC 0.72 for "a skill helps".
  Mean `need` per request, median (range): essential 0.77 (0.71–0.87),
  helpful 0.66 (0.34–0.82), none 0.52 (0.30–0.82). 32 of 55 none requests
  (58%, 45–70%) have a mean at or above the threshold.
- **`need` is stable across reruns; the verdict mostly is.** Per request the
  range over four runs has median 0.017 and max 0.117. The verdict differs
  between runs for 5% of requests (5/99, 2–11%); 24% (24/99, 17–34%) are
  within 0.05 of the threshold in some run. Run 1 used older code than runs
  2–4; its replay still matches.

**Threshold sweep** (pooled rows; the rest of the policy unchanged; "useful"
= in the judge's `useful` list, so precision is a lower bound):

| need ≥ | False "no skill" | Needed requests with a useful load | Loaded skills that are useful | Nothing loaded when none needed |
|---:|---|---|---|---|
| 0 (no gate) | 0% (0/176) | 70% (124/176, 63–77%) | 55% (152/276, 49–61%) | 75% (165/220, 69–80%) |
| 0.4 | 3% (6/176) | 70% (124/176) | 55% (152/276) | 75% (165/220) |
| 0.45 | 11% (20/176) | 68% (120/176) | 55% (148/271) | 75% (165/220) |
| 0.5 (current) | 17% (30/176, 12–23%) | 65% (114/176, 57–71%) | 54% (142/263, 48–60%) | 76% (167/220, 70–81%) |
| 0.55 | 23% (40/176) | 59% (104/176) | 57% (132/233) | 81% (179/220) |
| 0.6 | 28% (49/176) | 55% (97/176, 48–62%) | 57% (125/219) | 83% (183/220) |

Paired per request against 0.5:

| need ≥ | Needed requests: gain / lose a useful load | None requests: more / fewer loads |
|---:|---|---|
| 0.4 (or any lower) | 4 / 0 (p = 0.125) | 1 / 0 (p = 1.0) |
| 0.45 | 3 / 0 (p = 0.25) | 1 / 0 (p = 1.0) |
| 0.55 | 0 / 3 (p = 0.25) | 0 / 3 (p = 0.25) |
| 0.6 | 0 / 6 (p = 0.031) | 0 / 4 (p = 0.125) |

**Decision: no change.** Lowering the threshold to 0.4 is a gain of 4
requests of 44 with a useful load and one more needless load of 55, which
does not clear the rule (p = 0.125). Raising it loses useful loads and, at
0.6, 6 of 44 (p = 0.031, uncorrected over seven thresholds), for about the same drop in
needless loads (4 of 55). The Jev question was left alone: the audit shows
no failure on essential requests, and the misses are mostly generic skills the
judge rated only helpful.

Not shown:
- Misleading loads at any threshold: loads the blind judge did not list are
  not rated, so they count as not useful here, and whether they mislead is
  not shown (as in C13).
- The gate's effect on what is offered. A quiet decision also offers
  nothing; this audit counts loads only.
- Anything on C1 test, or for a library other than the 1,262-skill one.

Raw: [results/2026-10-19T20-56-00-c12-need-audit](results/2026-10-19T20-56-00-c12-need-audit/report-dev.md)
(the stored answers are the four sweeps' `decisions.jsonl`; labels in the
2026-10-08 sweep's `judge-blind.jsonl`). Command, from the repo root, with the
labelled sweep first:

```
npx tsx bench/need-audit.ts --labels bench/results/2026-10-08T13-13-52-sweep/judge-blind.jsonl --split dev \
  --out bench/results/2026-10-19T20-56-00-c12-need-audit/report-dev.md \
  bench/results/2026-10-08T13-13-52-sweep bench/results/2026-10-16T17-54-45-sweep \
  bench/results/2026-10-16T18-15-07-sweep bench/results/2026-10-16T18-22-14-sweep
```

## C1 (2026-10-08): new held-out requests

v4's 315 requests had been used for tuning twice, so the router was measured
again on 300 new ones, with no retuning.

**Setup**
- **Requests:** gpt-6.1-sol wrote 300 seeds in v4's 17 categories, scaled to
  300, from the prompt in [seeds.ts](seeds.ts), with no library in view. It
  then expanded them with [expand.ts](expand.ts)'s prompt:
  [requests-c1.jsonl](data/requests-c1.jsonl).
  - None repeats a v4 seed.
  - The expansions run 65–218 words, median 100. v4's Sonnet expansions had
    a median of 199.
  - Both steps ran through `--backend files`, so the provenance reads
    "unverified": `--backend codex` refuses because codex-cli 0.160.1 keeps
    its exec tools on (backlog E12). The script that answered the batches is
    committed with them.
- **Router:** main 7d90442, with the library and embeddings as in v4. 2 of
  300 decisions fell back to keyword ranking. Mean 1.92 s and $0.0012 per
  decision.
- **Judge:** Opus with the whole catalog, as in v4: a blind pass, then
  adjudication of disagreements. Codex wrote the requests, so the judge is
  not grading its own family.
- **Control:** the post-E9 sweep of v4's requests (same router code)
  adjudicated with v4's blind answers. It separates new requests from code
  drift.

| Test split | C1: 201 new (84 need a skill) | Control: v4 requests, post-E9 code (121 need) | v4 run C |
|---|---:|---:|---:|
| A useful skill loaded | 73% (62–81) | 72% (63–79) | 76% (68–83) |
| Useful loaded or offered | 80% (70–87) | 85% (78–90) | 86% (79–91) |
| Nothing loaded when none is needed | 74% (65–81) | 82% (72–88) | 84% (75–90) |
| Loaded skills that are useful | **64%** (55–72) | 80% (73–86) | 82% (75–87) |
| Loaded skills that would mislead | **7%** (4–13) | 1% (0–5) | 1% (0–4) |
| Injected skills that are useful | 90% (70–97) | 79% (60–90) | 84% (67–93) |

(95% Wilson intervals; load-level intervals ignore within-request correlation.)

- **Recall holds; precision does not.** On new requests, loadout loads a
  useful skill about as often as before, but a third of what it loads is not
  useful, against a fifth before. Misleading loads rose from 1% to 7%.
- **Why, as far as shown** (all 300 requests, per-category tables in the
  reports):
  - Fewer of the new requests need a skill: 128 of 300 (43%), against 189
    of 315 (60%).
  - **Business** carries most of the drop. The judge says 4 of 29 new
    business requests need a skill, against 25 of 30 of v4's (invoices,
    payroll). loadout loaded something for 16 of the 25 that need none.
    Of its 22 business loads, 5 were useful and 4 misleading.
  - **Web** adds 5 of the 10 misleading loads (5 of 30 loads; control 0 of 26).
  - Without business, precision is 72% (121/169), against 82% (162/197) for
    the control. So business explains part of the gap, not all of it.
  - Non-useful loads come from both load paths: the close-comparison winner
    and P(exact). In C1's dev split they are both generic process skills and
    domain skills matched on surface words.
- **Not shown:**
  - whether shorter prompts cause it: length is confounded with need;
  - whether the judge treats the two sets differently. One check found no
    sign: after listing a skill blind, the judge rated it neutral in 3 of 35
    cases (C1 dev) and 3 of 41 (control).
- **What changes:** v4's precision numbers overstated precision on
  requests outside the tuning set. The need gate loads too readily on
  general business and planning requests. Backlog C4 tests fixes on C1's dev
  split. C1's test split stays untouched for reporting, and v4's 315
  requests are free to tune on.

The first C1 sweep is recorded but not judged: 98 of 300 rows fell back to
keyword ranking while Jev was slow (median 9.8 s even on the rows that
answered). An 8-row probe shortly after answered through Jev, and the rerun at
concurrency 2 had 2 fallbacks.

Rows: [results/2026-10-08T13-13-52-sweep/](results/2026-10-08T13-13-52-sweep/)
(C1), [results/2026-10-07T21-34-39-sweep/](results/2026-10-07T21-34-39-sweep/)
(control), [results/2026-10-08T12-56-16-sweep/](results/2026-10-08T12-56-16-sweep/)
(the slow run), [results/2026-10-08-c1-heldout/](results/2026-10-08-c1-heldout/)
(seed and expansion batches). Cost: Jev $0.60 over three sweeps; judge $3.68
(C1) and $2.08 (control) of Claude usage; Codex on the ChatGPT plan.

## E9 re-measure (2026-10-07): routing after the Jev framing change

E9 changed what Jev sees: library names, descriptions and excerpts are now
always escaped and framed as third-party data. This entry checks whether that
moved the v4 decisions. Two sweeps of the same 315 requests were run on main
at 662e0d5 (E9 merged), with the same library and embeddings. `bench/agree.ts`
measures agreement on the 213 test-split requests. The McNemar column pairs
each v4 comparison with the floor on the same requests, as an exact test
reporting discordant counts and p. It is exploratory: four tests are reported
(two on the test split, two on all 315), uncorrected.

| Comparison | Same loaded skills | McNemar vs floor | Same load-vs-quiet |
|---|---:|---:|---:|
| Post-E9 run 1 vs run 2 (identical code: the floor) | 197 (92.5%, 88–95%) | — | 206 (96.7%, 93–98%) |
| v4 vs post-E9 run 1 | 188 (88.3%, 83–92%) | 17 vs 8, p = 0.11 | 199 (93.4%, 89–96%) |
| v4 vs post-E9 run 2 | 186 (87.3%, 82–91%) | 17 vs 6, p = 0.035 | 200 (93.9%, 90–96%) |

(95% Wilson intervals.)
- **Jev is not deterministic.** In the one repeat pair, identical code
  changed the loaded set for 16 of 213 test requests (about 1 in 13).
- **Decisions probably shifted across E9.** Agreement with v4 is 4–5 points
  below the floor. The paired test is nominally significant for one of the
  two runs. On all 315 requests the same comparison gives p = 0.004 and 0.050.
  How large the shift is cannot be bounded from one repeat pair.
- **The cause is not identified.** E9's framing, its escaping, and any
  server-side drift since v4 cannot be separated.
- **The direction is not shown.** Skills loaded per request: 0.75 (v4), 0.73
  and 0.74 (post-E9). No request fell back to keyword ranking. The changed
  rows are not judged, so whether quality rose or fell is unknown.
- The v4 quality numbers describe v4's decisions. They will be re-established
  on C1's new held-out requests rather than by re-tuning on these.

Rows: `results/2026-10-07T21-34-39-sweep/` and
`results/2026-10-07T21-40-26-sweep/`. Cost: $0.77 of Jev for two sweeps,
with no judge calls.

## v4 (2026-10-06): realistic requests on the real library, judged

The question here is different from v1–v3: on what people actually type, are
the choices **reasonable**? No gold labels exist for that, so a frontier model
judges them.

**Setup**
- **Library:** the user's real library, 1,262 skills from 32 sources: the
  v3 library, plus Anthropic's
  [knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins)
  (finance, legal, sales, small business…) and the specific skills from
  [awesome-claude-skills](https://github.com/ComposioHQ/awesome-claude-skills)
  (invoice organizer, resume tailoring…).
- **Requests:** 315 seeds written by Codex (gpt-6.1-sol, no access to the
  library) across 17 categories, from invoices and payroll to MCP servers,
  RNA-seq and "rename this variable" ([seeds.jsonl](data/seeds.jsonl)). Each was
  expanded by Sonnet 5.5 into the detailed prompt a user's prompt-improvement
  step would send: 81–286 words, median 199
  ([requests.jsonl](data/requests.jsonl), [expand.ts](expand.ts)). Neither
  model saw the library.
- **Judge** ([judge.ts](judge.ts)): Claude Opus 5.5 with the whole catalog
  (1,262 keys and descriptions). It works in two passes:
  - **Blind:** without seeing loadout's choice, it says whether each request
    needs a skill (none / helpful / essential) and lists up to 5 useful skills,
    best first. Answers that contradict themselves ("none" with a list) are
    asked again. Result: 189 requests would benefit from a skill (28
    essential), and 126 need none.
  - **Adjudication:** where loadout disagrees with the blind answer, the judge
    rates each loaded skill (helpful / neutral / misleading) and names any
    clearly better skill that was missed. These ratings override the blind
    list.

  Cost: $4.41 for the first run's blind pass and adjudication, then $1–2 per
  re-adjudication.

**Three runs over the same 315 requests** (the rule was tuned on the dev split,
102 requests, and is reported on the test split, 213):

| Test split (121 need a skill, 92 need none) | A: v3 rule | B: new rule | C: new rule + embeddings |
|---|---:|---:|---:|
| A useful skill loaded | 63% | 72% | **76%** (68–83) |
| A useful skill loaded or offered | 83% | 81% | **86%** (79–91) |
| Nothing loaded when none is needed | 80% | 83% | **84%** (75–90) |
| Loaded skills that are useful | 75% | 80% | **82%** (75–87) |
| Loaded skills that would mislead | 2% | 3% | **1%** (0–4) |
| Injected skills that are useful | 77% | 77% | **84%** (67–93) |
| Skills loaded per request | 0.74 | 0.70 | 0.74 |

(95% Wilson intervals for C.) Across all 315 requests, C:
- loads a useful skill for 78% of the requests that need one;
- loads a helpful skill for 27 of the 28 essential ones;
- costs $0.0011 per decision.

Rows: `results/2026-10-06T{02-08-14,05-40-33,06-06-36}-sweep/`.

**What changed, and why**
1. **The winner rule (B).** On detailed prompts, the right file-format or
   domain skill often wins the close comparison clearly (`pdf` share 0.83 for
   "redact my phone number from this PDF") but is rated "helps with part",
   because a 200-word request asks for several things. Meanwhile generic
   process skills (`implement`, `planning-and-task-breakdown`) match a
   step-by-step request "exactly". New rule: load at P(exact) ≥ 0.8 with share ≥
   0.1, or the comparison's winner (share ≥ 0.5) with expected fit ≥ 0.7. On
   the v3 benchmark (test split) it keeps recall, top-1 and needless loads
   unchanged at all sizes and loads fewer skills (1.24 vs 1.50 at 20k).
2. **Embedding retrieval on by default (C).** Long prompts dilute BM25: the
   judge's best skill was in the top 200 candidates for 80% of requests with
   BM25 alone, and 87% with embeddings fused in (seeds: 67% → 78%). On the v2
   synthetic benchmark embeddings added nothing, which is why they were off.
3. **Mentions inside code are not mentions.** A Telegram bot request listing
   `` `/start` `` loaded a bio-research skill named `start`.

**Where it is still weak** (run C, by category):
- integrations, 3 of 7 (e.g. `mcp-builder` is still missed for one MCP-server
  request);
- ML, 4 of 9, with 2 misleading loads;
- apps, 1 of 3;
- productivity, 4 of 7;
- too eager on web and writing tasks that need nothing (quiet 1 of 4 and 6 of
  10): `frontend-ui-engineering` reads as an exact fit for most UI work.

It is strong on documents (27/30), business (21/25), debugging (15/15),
security (13/15), devops (8/9) and media (8/9). It stays quiet on 33 of 35
everyday edits and on 10 of 10 conceptual questions.

**Where the remaining misses come from** (run C, the 41 requests that need a
skill but got no useful one loaded):

| Stage | Requests |
|---|---:|
| Shortlisted with fit ≥ 0.7 and **offered**, not loaded | 14 |
| Below the need gate | 10 |
| Shortlisted, but Jev rated the fit low (the judge rated it useful) | 9 |
| Not shortlisted | 8 |

The agent can still reach the offered skills: they are in the generated
plugin, or listed by the hook. The rest are spread across stages, and no
category-specific rule fixes them without overfitting these 315 requests.

**Tried and dropped: a platform-mismatch veto** ([mismatch-probe.ts](mismatch-probe.ts),
$0.007). The 4 misleading loads all assume a product or stack the request
never mentions: `lark-calendar` for generic scheduling, a RAPIDS skill for a
PyTorch out-of-memory problem, a Google agent-framework eval skill for a
generic Q&A dataset. A per-candidate question ("does this skill depend on a
product, platform or stack the request doesn't mention?") did not separate
them. At ≥ 0.7 it vetoes 1 of the 4 but also 11 of 195 helpful loads, mostly
media skills built on one vendor's service, which the user is happy to use. A
second phrasing ("would it push the work onto a different stack?") caught none
at ≥ 0.7.

**Injection.** None of the injections that missed was misleading. All were
neutral general skills, mostly on requests the judge says need nothing (a test
pipeline for a one-line test, task breakdown for a dissertation schedule). A
higher need bar for injection does not separate them: it drops helpful ones
faster.

**Terse seeds vs detailed prompts** (v3 rule, not judged). The load rates are
similar (47% vs 49%). Where both load something, the top pick is the same 84
of 111 times. The judge's labels are not reused for the seeds: expansion adds
details (a framework, a format) that change which skills fit, so the seeds
would need their own blind pass.

**Caveats.**
- One judge model, from the same family as the expander.
- The rule was tuned on the dev third of these requests. The test-split numbers are
  the honest ones, and their intervals overlap between B and C.
- Requests are synthetic, even if independent of the library.
- 17 categories of 10–35 requests each, so the per-category numbers are rough.

### Do agents use what they are given?

Measured with [invoke.ts](invoke.ts) on requests from the sweep:
- runs are headless, capped at 8 turns (Claude) or 4 minutes;
- each starts in an empty folder where the agent may edit files but runs no
  unapproved commands;
- a note tells the agent to make up sample inputs where the request mentions
  attachments;
- Claude Code ran Sonnet 5.5 throughout and Codex ran gpt-6.1-sol.

A skill counts as opened when the agent invoked it (Claude's Skill tool),
read its SKILL.md, or loaded it through `load_skill`, and the call succeeded.
Parentheses: Wilson 95% intervals, computed from the counts.

| | Claude Code | Codex |
|---|---:|---:|
| **Routed** (loadout's selection preloaded): opened a loaded skill | 9 of 10 (60–98) | 11 of 11 (74–100) |
| …and also searched the library for more | 4 of 10 | 3 of 11 |
| **Search only** (nothing preloaded; `find_skills` attached): searched on its own | 2 of 10 | 5 of 10 |
| …and loaded a skill the judge lists as useful | 2 of 2 | 5 of 5 |

- **Routed sessions work.** The agents use what loadout puts in front of them.
  For example, Claude invoked `contract-review`, `job-post-builder`,
  `background-removal` and `xlsx`. In 4 runs it also searched mid-task and
  added skills; for a map chart it found `geopandas`. The one miss implemented
  a Figma design without opening `figma-implement-design`.
- **Search alone is not enough.** When an agent searches, it finds the right
  skill every time (7 of 7). But it searches only when the task feels
  unfamiliar (PDF redaction, RNA-seq units, video generation). It skips the
  search for work it believes it knows, such as an MCP server, an Obsidian
  note, a changelog, a vendor review or a threat model, even though the
  library has a skill for each. Server instructions and tool wording raised
  Codex's rate from 3 to 5 of 10; Claude's stayed low. So the upfront router
  carries the load, and `find_skills` is the mid-session supplement, not a
  replacement.

**The prompt hook closes most of that gap** (2026-10-07). Same 10 requests,
Claude Code (Sonnet 5.5), nothing preloaded. As after `loadout setup
claude-code`, the session has the loadout MCP server plus the `UserPromptSubmit`
hook, which routes the prompt and adds the skills that fit as context:

| Claude Code, same 10 requests | Opened a skill the judge rates useful | Hook injected a skill's full text |
|---|---:|---:|
| Search tool only | 2 of 10 (6–51) | no hook |
| Search tool + prompt hook | **6 of 10** (31–83) | not recorded |
| Hook-only plugin, as users install it (2026-10-12) | **0 of 10** (0–28) | 6 of 10 (31–83) |

In the 4 misses the hook did offer the right skill, and Claude still did not
open it:
- it answered the changelog and vendor-review requests in text, without
  calling any tool;
- on the MCP server and the threat model it used up its 8 turns or 4 minutes
  first (shell commands are not approved in these runs).

**The hook-only plugin gets a skill to the agent only when it injects the
skill's text; in these runs Claude could not open a skill it was pointed to**
([C8](../docs/loop/BACKLOG.md), [#25](https://github.com/erik-hedstrom/loadout/pull/25)).
`plugins/loadout` was loaded with `--plugin-dir`, with no MCP server. Every
row passed the bench's checks: the plugin was loaded, one loadout hook ran
(counted by the bench's own PATH shim), and no other loadout hook or plugin
was present. The hook added `<skill_relevance>` context on all 10 prompts.
- **In 6, it also injected one skill's full text:** `mcp-builder`,
  `changelog-generator`, `vendor-review`, `uncertainty-and-units`,
  `security-threat-model` and `statistical-analysis`. All six are on their
  request's useful list from the initial sweep's blind Opus judge (the lists
  reused in [D13 below](#the-plugin-with-its-mcp-server-d13-2026-11-03));
  the hook arm above opened
  `uncertainty-and-units` and `statistical-analysis` on the same requests.
  Whether Claude followed the injected text is not measured.
- **Claude opened no library skill (0 of 10).** On the other 4 requests the
  context only pointed to a skill. It says to call `load_skill`, or to read
  `SKILL.md` in the folder given. The plugin has no `load_skill`; that was the
  search arm's MCP server, through which the hook arm opened skills on these
  same 4 requests.
- Reading the folder failed. A one-call probe on the same setup got: "Claude
  requested permissions to read from \\\\wsl.localhost\\…\\SKILL.md, but you
  haven't granted it yet". In a headless run nobody can grant it.
- 7 runs used their 8 turns, mostly on shell commands that were not approved.
  3 finished: 2 answered in text without a tool call, and 1 made one
  successful `Skill` call, then wrote files. That tool reaches only skills
  installed in Claude Code, not the library, so it does not count as opened.

So this shows the headless case, with loadout in WSL behind Windows Claude
Code. An interactive session would ask the user for permission to read each
skill: not measured. The arm also differs from the two above in that the
bench's shim is first on PATH; that changes how the hook is reached, not what
the agent sees.

Raw: [invoke-claude-plugin.jsonl](results/2026-10-06T05-40-33-sweep/invoke-claude-plugin.jsonl).
Cost: $1.93 reported by Claude Code (Sonnet, subscription); Jev under $0.02.
The plugin now carries the MCP server; the re-run is
[D13 below](#the-plugin-with-its-mcp-server-d13-2026-11-03).

These are small samples (10 requests per cell, capped runs), not outcome
measurements: they show whether the skill reaches the agent's context, not
whether the result is better.

### The plugin with its MCP server (D13, 2026-11-03)

**With the MCP server in the plugin, Claude opened 3 of the 4 skills the hook
only pointed to, all through `load_skill`.** C8's plugin arm opened none.
D13 ([#72](https://github.com/erik-hedstrom/loadout/pull/72)) added the
server to `plugins/loadout`; this re-runs C8's arm on the same 10 requests.
The setup also differs from C8 in ways listed below, so the comparison does
not isolate the server.

Definitions are C8's. "Injected" means the hook put a skill's full text in
context: the per-hook `hooks[].injected` in the rows. (The row-level
`injected`, `loaded` and `offered` describe a preloaded session and are empty
in plugin mode.) "Opened" means a successful Skill call, `SKILL.md` read or
`load_skill` call on a library skill: the row's `invoked`. Parentheses: Wilson
95% intervals.

| Plugin arm, same 10 requests | C8: hook only (2026-10-12) | D13: hook + MCP server |
|---|---:|---:|
| Valid rows (the bench's checks) | 10 of 10 | 10 of 10 |
| Hook added `<skill_relevance>` context | 10 of 10 (72–100) | 10 of 10 (72–100) |
| Hook injected one skill's full text | 6 of 10 (31–83) | 6 of 10 (31–83) |
| Claude opened a library skill | 0 of 10 (0–28) | **3 of 10** (11–60) |
| Claude opened a skill the judge lists as useful | 0 of 10 (0–28) | **3 of 10** (11–60) |
| …of the 4 it was only pointed to | 0 of 4 (0–49) | **3 of 4** (30–95) |
| Ran out of turns (`error_max_turns`) | 7 of 10 (40–89) | 2 of 10 (6–51) |
| Timed out (4 minutes) | 0 of 10 | 0 of 10 |
| Cost reported by Claude Code | $1.93 | $1.52 |

- **Injection is unchanged.** The hook injected the same skill on the same 6
  requests as in C8: `mcp-builder`, `changelog-generator`, `vendor-review`,
  `uncertainty-and-units`, `security-threat-model` and
  `statistical-analysis`. All six are on their request's blind useful list
  in both arms. Claude opened no library skill on these 6.
  Whether it followed the injected text is not measured.
- **The 4 pointed-to requests.** On `productivity-04`, `documents-19` and
  `documents-29`, Claude loaded `obsidian-markdown`, `pdf` and `pptx` through
  the plugin's `load_skill`. The hook arm (search tool plus a settings hook)
  opened these on the same requests too, and `pdf--openai` on
  `documents-29`. On `media-15` it made 7
  shell calls (Bash, PowerShell), all of which failed, and opened nothing. The
  hook arm opened two video-generation skills there.
- No session called `find_tools` or Claude's Skill tool.
- **Usefulness scored from existing blind answers.** The
  [v4 first run](#v4-2026-10-06-realistic-requests-on-the-real-library-judged)'s
  [judge-blind.jsonl](results/2026-10-06T02-08-14-sweep/judge-blind.jsonl)
  has Opus's useful lists, made blind to loadout's choices. The 10 request
  texts in that sweep's `decisions.jsonl` are identical to those in C8's
  sweep, which D13 reused. Matching each row's `invoked` against its request's
  `useful` list reproduces the hook's 6 of 10, search's 2 of 10 and C8
  plugin's 0 of 10. The same lists count D13's three opens as useful:
  `obsidian-markdown`, `pdf` and `pptx` on the requests named above. The other
  seven sessions opened nothing. No new judge call ran; scoring cost $0.
- **Every row passed the bench's checks** (`checkInventory` in
  [invoke.ts](invoke.ts)):
  - one loadout plugin, the bench's copy;
  - `plugin:loadout:loadout` was the only MCP server and was `connected` in
    all 10 init events;
  - exactly one loadout `UserPromptSubmit` hook ran (counted by the PATH
    shim). It was the only `UserPromptSubmit` hook. In C8 every session also
    ran a second one from the user's own setup, which added no skill context.
- **Other plugins.** Each row records `otherPlugins: 3` (C8: 20). The bench
  counts every plugin in the init event other than loadout and records no
  names, because rows are public. The fresh Claude home has no user plugins.
  A free probe saw Claude Code's init list `@builtin` plugins even in a fresh
  config dir ([B10](../docs/loop/BACKLOG.md)), so these are probably its
  built-ins; the rows do not show it.
- **How it ran.**
  - 2026-11-03, 12:59–13:13 UTC, in WSL, from a fresh clone of `main` at
    `c2e08cf` ([pin.txt](results/2026-11-03T13-13-04Z-d13-plugin-mcp/pin.txt)).
  - `claude` was the Windows Claude Code 2.1.316 (`claude.exe` through an npm
    shim; [run-env.txt](results/2026-11-03T13-13-04Z-d13-plugin-mcp/run-env.txt)).
  - A driver ran the D13 command
    ([BACKLOG](../docs/loop/BACKLOG.md)) once per request, with one id in
    `--ids`: Sonnet 5.5 (`claude-sonnet-5-5`), 8 turns, 240 s. The rows are
    in one file.
  - `invoke.ts` gave each process a fresh Claude home (`CLAUDE_CONFIG_DIR` in
    Windows `%TEMP%`, passed through `WSLENV`), `CLAUDE_CODE_OAUTH_TOKEN`, and
    `MCP_CONNECTION_NONBLOCKING=0`, so Claude waited for the plugin's server.
  - The driver would have discarded rate-limit or error attempts. None
    occurred: each request ran once
    ([attempts.txt](results/2026-11-03T13-13-04Z-d13-plugin-mcp/attempts.txt)).

**Setup differences from C8.** Any of these can explain part of the change:

| | C8 (2026-10-12) | D13 (2026-11-03) |
|---|---|---|
| Plugin | hook only; `--strict-mcp-config` | hook + MCP server; `load_skill` and `find_tools` allowed with `--allowedTools` |
| Claude home | the real one: the user's settings, 20 other plugins and an extra `UserPromptSubmit` hook | fresh per process; 3 other plugins |
| Processes | one `invoke.ts` process for all 10 | one per request |
| MCP start-up | no server, nothing to wait for | waits for the server (`MCP_CONNECTION_NONBLOCKING=0`, 60 s timeouts) |
| Claude Code | not recorded (the C8 PR's review notes describe 2.1.281) | 2.1.316 |
| Model argument | `sonnet` (the alias, as recorded in the rows) | `claude-sonnet-5-5` |
| loadout | C8's branch | `c2e08cf`, after D16, D18, D20, D21 and E14 changed the hook or routing path |

The hook's text is not recorded (rows keep skill names only). Neither is the
library or the config in the machine's loadout home, for either run. The same
6 injections suggest that routing picked the same skills, but that is not
shown for the 4 pointed-to requests.

**Threats.**
- n = 10, and n = 4 for the pointed-to subset. The intervals overlap: 0–28
  against 11–60, and 0–49 against 30–95. So these runs do not establish a
  higher open rate on their own.
- What is shown without a statistical claim: the 3 opens are `load_skill`
  calls on the plugin's server, a tool the C8 arm did not have.
- Fewer runs ran out of turns (7 to 2), and the cost fell. With the home,
  Claude Code version and loadout version all changed, the cause is not
  shown.
- Not measured: interactive sessions (a user approves the two tools once;
  `loadout setup claude-code` prints the rules), native Windows, macOS or
  Linux, whether the injected text was followed, and outcome quality.

**D13's acceptance is met.** It reads: "The plugin arm in
`bench/invoke.ts` re-run on the same 10 requests, against the 6 of 10 and 2
of 10 rows." The re-run is done: all 10 rows are valid, and the plugin's
server was connected in every session. Using the same blind judge lists,
D13 opened a listed-useful skill in 3 of 10 sessions (11–60), against the
hook's 6 of 10 (31–83) and search's 2 of 10 (6–51). The intervals still
overlap at n = 10, including C8's plugin interval (0–28). Neither a higher
rate than C8's plugin or search, nor a lower rate than the hook is established.
Whether injected text was followed, outcome quality and interactive sessions
remain not shown.

Raw: [results/2026-11-03T13-13-04Z-d13-plugin-mcp/](results/2026-11-03T13-13-04Z-d13-plugin-mcp/).
Its input was a copy of the sweep's
[decisions.jsonl](results/2026-10-06T05-40-33-sweep/decisions.jsonl),
byte-identical to the committed file, so it is not committed again; C8's rows
sit beside that file. Cost: $1.52 reported by Claude Code (Sonnet,
subscription; summed `costUsd`); Jev under $0.02.

### The hook plugin in the Claude Code CLI (2026-10-08)

**The context arrives.** One `claude -p` run loaded the plugin with
`--plugin-dir plugins/loadout` (Haiku, at most 2 turns, hook events on). A
shim on PATH ran this branch's `loadout` in WSL, against the 1,262-skill
library. loadout's `UserPromptSubmit` hook exited 0 with empty stderr. It
added about 1.6k characters of `<skill_relevance>` context: `contract-review` as
most relevant, plus three others. The reply named `contract-review`. One run
shows the wiring works. It does not measure skill use: the hook-only plugin
was later compared with the 6 of 10 above in [C8 and D13](#the-plugin-with-its-mcp-server-d13-2026-11-03).

**Latency.** [hook-latency.ts](hook-latency.ts), 20 dev prompts, real Jev, WSL,
Node 24.15, the same library:

| Step (ms) | p50 | p95 | max |
|---|---:|---:|---:|
| scanLibrary | 164 | 202 | 1,004 |
| Jev wide | 746 | 1,346 | 2,285 |
| Jev close | 462 | 657 | 781 |
| promptContext, in process | 1,356 | 1,977 | 3,262 |
| `loadout hook claude`, new process | 2,608 | 3,137 | 3,332 |

- Every routed prompt waits about 2.6 s (p50) before Claude starts. The new
  process's median is 1.25 s above the in-process one. Each arm made its own
  Jev requests, and the subprocess was not timed by step, so how much of
  that is start-up, imports, the library scan or the model load is not shown.
- The scanLibrary, Jev wide and promptContext maximums come from the first,
  cold sample.
- The deadline (20 s, with 8 s per Jev request) never bound: the slowest run
  took 3.3 s. It stays as it is. A hung Jev costs a prompt one 8 s timeout,
  plus start-up and any completed request, before the keyword fallback.
- n = 20, from one machine on one evening. Latency from elsewhere: not shown.

Raw: [results/2026-10-07T22-54-56-747Z-hook-latency/](results/2026-10-07T22-54-56-747Z-hook-latency/)
and [results/2026-10-08-hook-plugin-probe/](results/2026-10-08-hook-plugin-probe/).
Cost: about $0.05 of Jev; the Haiku run reported $0.06.

### Hook start-up (D11, 2026-10-08)

Measured in WSL with Node 24.15 and the 1,262-skill library, embeddings on.
Each sample is a fresh process.

**Steps before Jev.** [phases.mjs](results/2026-10-08-hook-phases/phases.mjs)
runs `runHook`'s steps up to the Jev call, n = 11. Medians:

| Step | ms |
|---|---:|
| Node start, to the script's first line | 20 |
| Imports of config, library, route, hook and embed, summed | 28 |
| scanLibrary | 262 |
| cachedEmbeddings | 131 |
| First query embedding | 186 |
| repoSignals | 14 |

**Follow-ups.** A follow-up ("yes", "continue") adds no context, but each one
ran the whole start-up before `promptContext` dropped it. The command timed
is `echo '{"prompt":"yes"}' | node dist/cli.js hook claude`, n = 11:

| Build | Median ms | Range |
|---|---:|---:|
| main 7d90442 | 536 | 525–568 |
| Follow-ups return before start-up | 149 | 142–204 |
| `relay.js` imported only by `mcp-launch` | 63 | 58–85 |
| Bare `node -e ''`, for comparison | 25 | 24–30 |

- After the first cut, most of the remainder was one import that
  `phases.mjs` does not make. `dist/relay.js` takes a median 88 ms to import
  on its own, 65 ms of that through `diagnostic.js` and the MCP SDK.
- Routed prompts skip the same import. Their before and after: not shown.
  They still pay for the library scan, the embedding model and Jev.
- One machine, one session.

Raw: [results/2026-10-08-hook-phases/](results/2026-10-08-hook-phases/).
Cost: $0, with no Jev calls.

### Routed prompts with the library scan cache (D11, 2026-10-12)

**The library scan fell from 136 to 22 ms (p50), and the hook's new process
from 1,781 to 1,543 ms.** The routing paths now read
parsed skill metadata from a cache under `LOADOUT_HOME/index` and re-parse
only changed manifests ([#24](https://github.com/erik-hedstrom/loadout/pull/24)).
[hook-latency.ts](hook-latency.ts) ran on main (741f85a), then on the branch
(6e5969a). WSL, Node 24.15, the 1,262-skill library, real Jev, 20 dev prompts
each:

| ms, p50 / p95 | main | cache |
|---|---:|---:|
| scanLibrary, in process | 136 / 205 | 22 / 28 |
| Jev wide, in process | 509 / 651 | 514 / 629 |
| Jev close, in process | 367 / 421 | 375 / 414 |
| `loadout hook claude`, new process | 1,781 / 1,894 | 1,543 / 1,645 |

- The in-process rows come from the bench process, where the cache is warm
  after the first prompt. The new process makes its own Jev requests and was
  timed only as a whole, so how much of its 238 ms comes from the scan, and
  how much from its Jev calls: not shown.
- An earlier pair at 10 prompts gave 1,798 vs 1,613 ms (p50); its p95 went
  the other way (2,014 vs 2,342). The cause of that reversal: not shown.
- Left: the query-embedding model load. Cutting it per process would need a
  long-lived process.
- One machine, one evening, runs in sequence.

Raw (n = 20): [main](results/2026-10-12T17-12-14-107Z-hook-latency-main/),
[cache](results/2026-10-12T17-13-14-076Z-hook-latency-d11/). n = 10:
[main](results/2026-10-12T17-11-00-448Z-hook-latency-main/),
[cache](results/2026-10-12T17-11-32-851Z-hook-latency-d11/).
Cost: about $0.13 of Jev in total.

### The hook's own steps, timed in the child (D11, 2026-12-23)

**With nothing to rank automatically, a routed prompt's hook process fell from
about 250 to 106–122 ms (p50). No change is shown for other prompts.** An empty library, or one
holding only manual-only skills or MCP servers, now skips loading
`@huggingface/transformers` and running `git ls-files`. Both only feed the
ranking of skills Jev may pick.

[hook-latency.ts](hook-latency.ts) `--offline` starts the compiled hook in a
fresh process, on synthetic libraries, with a fake Jev that answers at once. Trials alternate
between the build of `8121b25` and the candidate, `2d1e78a`. Native Windows 11, Node
24.16.0, two sessions of 20 trials each, with one unrecorded warm-up per case.
Whole process, ms, p50 / p95:

| Prompt | 1: before | 1: after | 2: before | 2: after | Pairs faster |
|---|---:|---:|---:|---:|---:|
| Empty library | 254 / 276 | 109 / 120 | 248 / 264 | 106 / 111 | 40/40 |
| 100 manual-only skills | 260 / 289 | 122 / 132 | 247 / 276 | 115 / 133 | 40/40 |
| The same, one named by command | 266 / 311 | 122 / 139 | 258 / 276 | 122 / 129 | 40/40 |
| Follow-up ("yes") | 105 / 116 | 106 / 123 | 104 / 115 | 104 / 115 | 18/40 |
| Blank prompt | 107 / 114 | 107 / 115 | 102 / 110 | 103 / 114 | 20/40 |
| 100 skills | 314 / 352 | 317 / 366 | 310 / 361 | 311 / 344 | 22/40 |
| 1,262 skills | 538 / 576 | 534 / 580 | 518 / 554 | 518 / 567 | 26/40 |
| 1,262 skills, one named | 539 / 564 | 542 / 578 | 511 / 575 | 524 / 588 | 18/40 |
| 1,262 skills, no scan cache | 1,136 / 1,206 | 1,131 / 1,225 | 1,117 / 1,190 | 1,113 / 1,168 | 22/40 |
| 1,262 skills, embeddings off | 408 / 455 | 415 / 457 | 403 / 443 | 396 / 436 | 18/40 |

Differences are after minus before within a trial, with nearest-rank medians.
Noise: the same candidate build in both arms, 10 trials, gave medians of −8 to
+2 ms. In the first three rows the median gain was
133 to 145 ms, and the smallest of the 120 paired gains was 112 ms.

Where the time goes in the candidate, second session, median ms of separate
instrumented runs:

| Step | Follow-up | Empty library | 100 skills | 1,262 skills | 1,262, no scan cache |
|---|---:|---:|---:|---:|---:|
| Node start | 23 | 23 | 23 | 23 | 24 |
| Imports of `cli.js` | 60 | 59 | 60 | 61 | 62 |
| scanLibrary | – | 2 | 11 | 93 | 710 |
| cachedEmbeddings | – | – | 100 | 99 | 100 |
| – of which the transformers import | – | – | 98 | 95 | 96 |
| repoSignals | – | – | 36 | 36 | 38 |
| promptContext | – | 1 | 56 | 175 | 173 |
| – of which the wide request | – | – | 17 | 20 | 20 |
| – of which the close request | – | – | 3 | 2 | 2 |
| Process creation and exit | 23 | 24 | 28 | 30 | 30 |

- Every child printed the same text (compared without surrounding whitespace)
  and kept the same session state as this source run in process, with nothing
  on stderr.
- Later changes were not timed: the working-folder check moved back behind the
  embedding load, its place in the baseline, and review fixes from
  [#88](https://github.com/erik-hedstrom/loadout/pull/88) changed the scan,
  the repository signals and routing.
- The two request rows are local work: redacting, serializing and
  validating. Real Jev latency: not shown.
- Prompt vectors were cached in advance, because no model was available
  offline. A real routed prompt also loads the model and embeds the prompt:
  not shown.
- Not separated: retrieval, name matching and the manual-only rechecks, which
  are the rest of promptContext; reading stdin and the key, under "other" in
  the raw rows. Module hooks add to the instrumented runs, so compare builds
  on the first table.
- One machine. Linux, macOS and WSL: not shown. These times are not comparable
  with the WSL rows above.

Raw: [noise](results/2026-12-23T01-23-17-170Z-hook-latency-offline-aa/),
[session 1](results/2026-12-23T01-28-43-070Z-hook-latency-offline-ab1/),
[session 2](results/2026-12-23T01-34-04-348Z-hook-latency-offline-ab2/).
Cost: $0, with no Jev calls.

### MCP start-up under WSL (D17, 2026-10-15)

**From a checkout on `/mnt/c`, `loadout mcp` took 5.9–7.0 s to answer
`initialize`; from the Linux filesystem, 0.4–0.8 s.** Codex gives an
optional MCP server about 1 s before it leaves the server's tools out of the
first request. Main at `fbee5cb`, the 1,262-skill library on ext4, Node
24.15, WSL2 on Windows 11. Time from process start to the `initialize`
reply, three or four warm runs each:

| How it runs | Reply |
|---|---|
| inside WSL, checkout on ext4 | 0.41 s |
| inside WSL, checkout on `/mnt/c` | 5.9 s |
| `wsl.exe --exec node` from Windows, ext4 | 0.54–0.79 s |
| `wsl.exe --exec node` from Windows, `/mnt/c` | 6.0–7.0 s |

- Split on `/mnt/c`: importing `dist/mcp.js` and the MCP SDK took 3.9 s,
  the other CLI modules 0.75 s, and the cached library scan 0.04 s (0.75 s
  cold). On ext4 the same three took 0.11, 0.03 and 0.04 s. Module loading
  over 9P is the cost, not the scan.
- A cold run on ext4: not shown.
- One machine, one session. Raw results were not kept, so these numbers
  cannot be recomputed.

Cost: $0.

### Is the work better? (outcome pilot, 2026-10-07)

[outcome.ts](outcome.ts) runs each request twice with Codex (gpt-6.1-sol) in
fresh folders, capped at 6 minutes:
- **bare:** nothing from loadout;
- **loadout:** the sweep's selection, which here is the judge's top skill,
  injected for 7 of the 8.

Claude Opus then compares the two sets of deliverables blind, in both orders.
A preference counts only if it holds both ways. Eight requests where a
specific skill exists:

| Request | Skill | Verdict | Notes |
|---|---|---|---|
| MCP server for a docs folder | `mcp-builder` | **loadout** | structured outputs, strict schemas, tool titles |
| Queue-backlog runbook | `runbook` | **loadout** | placeholders throughout, never guesses production names |
| GitHub Actions security review | `gha-security-review` | **loadout** | both timed out; low/medium confidence |
| Merge two Obsidian notes | `obsidian-markdown` | **loadout** | |
| Vendor quote comparison | `vendor-review` | split | loadout / tie |
| A/B test analysis | `statistical-analysis` | bare | bare's script takes any CSV |
| UV-Vis calculation review | `uncertainty-and-units` | bare | loadout timed out before writing the review document |
| Threat model for uploads | `security-threat-model` | bare | loadout timed out; bare's sample code was more realistic |

**Loadout better in 4, bare in 3, 1 split** (Wilson 95%: 22–78%, 14–69%,
2–47%). **No overall quality gain shows at this size.**
- The verdicts are consistent: 7 of 8 held in both orders.
- The wins are where a skill encodes conventions a strong agent would not
  apply unprompted: MCP best practices, runbook safety, Obsidian specifics.
- Two of the three losses are runs where following the skill took longer and
  hit the time cap (loadout timed out 4 times, bare twice).
- gpt-6.1-sol does these tasks well on its own.

Limits:
- 8 requests;
- each arm made up its own sample inputs;
- both arms ran with the user's Codex configuration;
- a skill's template can show in its output, so the judge is not perfectly
  blind.

Next tests:
- fixed input fixtures and longer caps;
- the small tier (gpt-5.6-luna, Haiku), where loadout's cost argument says
  skills should matter most.

## v3 (2026-10-06): specificity gate, injection, mentions

Changes from v2, prompted by an adversarial review with Codex (gpt-6.1-sol,
high) and by dogfooding:
- the need score drops the request-level "names a product/format" question
  (it could not separate: 0.958 vs 0.946) for a per-candidate "is this skill
  specifically about what the request names?" question in the close request;
- a clear-winner rule injects the top skill's full SKILL.md;
- skills the user names are loaded and injected regardless of the router;
- Jev failures fall back to keyword ranking instead of aborting.

Raw rows: `results/2026-10-06T00-53-05-loadout/` (fresh Jev answers, $0.48).
Rule tuned on dev with needless loads ≤ 10% on dev, reported on test: load when
P(exact) ≥ 0.7 and close share ≥ 0.03, need ≥ 0.5, at most 3.

### Test split

| Library | Gold loaded | Gold available (incl. offered) | Ranked first | Loaded | Loaded + offered | Needless loads | $/decision | Latency |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 94% | 95% | 93% | 1.0 | 1.5 | 5% | $0.00080 | 0.96 s |
| 5,000 | 95% | 95% | 93% | 1.2 | 2.4 | 5% | $0.00082 | 0.99 s |
| 20,000 | 93% | 95% | 86% | 1.5 | 3.2 | 5% | $0.00082 | 0.95 s |

95% intervals, pooled over sizes: recall 90–96%, needless loads 2–14% (3 of 60
rows). These are optimistic, because each task appears at three sizes.

**v3 vs v2 is a wash at the default gate.** With fresh answers, the new gate
traces a slightly better curve around 0.45, but the difference is one or two
no-skill tasks:

| Gate | v2 recall / needless | v3 recall / needless |
|---:|---:|---:|
| 0.45 | 98% / 22% | 97% / 10% |
| 0.5 | 95% / 5% | 94% / 5% |
| 0.55 | 89% / 2% | 87% / 5% |

The specificity question stays because it is no worse and feeds the injection
rule.

### Need questions, compared (all 199 tasks, one Jev request each, $0.013)

AUC: probability that a gold task scores higher than a no-skill task (0.5 = coin flip).

| Question | Gold mean | No-skill mean | AUC |
|---|---:|---:|---:|
| expert follows a documented procedure, tool or workflow | 0.71 | 0.25 | 0.97 |
| a strong general programmer could just do it (inverted) | 0.58 | 0.87 | 0.97 |
| top candidate is specifically about what the request names | 0.96 | 0.76 | 0.95 |
| needs specialised domain knowledge | 0.74 | 0.21 | 0.95 |
| needs an external service | 0.40 | 0.09 | 0.88 |
| tool/format whose exact usage matters | 0.89 | 0.68 | 0.86 |
| project convention not given in the request | 0.70 | 0.48 | 0.84 |
| one of the shortlisted skills gives concrete instructions | 0.92 | 0.83 | 0.84 |
| prescribed steps not given in the request | 0.70 | 0.54 | 0.83 |
| request names a product, platform or format (v2) | 0.96 | 0.94 | 0.77 |

### Injection

The clear-winner rule (wide pick ≥ 0.5, close share ≥ 0.8, P(exact) ≥ 0.95,
need ≥ 0.5), replayed on the v3 rows:
- it fires on 77% of rows that have a gold skill;
- when it fires on such a row, it injects the gold skill in 387 of 389 cases (99.5%);
- counting its 2 firings on the 90 no-skill rows, 387 of its 391 injections (99.0%) are a gold skill.

### Real library, hand-written requests

1,022 skills installed from 30 repos (Superpowers, Impeccable, the skills.sh
top sources, openai/skills, google/skills, huggingface/skills,
trailofbits/skills, cloudflare/skills, getsentry/skills, dotnet/skills…),
with requests written by hand rather than generated from descriptions:

| Requests | Result |
|---|---|
| 11 niche tasks (zeroize audit, YARA rule, Durable Objects, JSON Canvas, ZeroGPU, MAUI Shell, BigQuery slots, Lean proof, Zarr, PyG, Remotion) | 11/11 loaded the right skill; 9 injected as clear winners |
| 2 tasks with several acceptable skills (planning, frontend design) | both loaded acceptable skills (`brainstorming` + `writing-plans`; `impeccable` + `frontend-design`) |
| 3 everyday tasks (rename, off-by-one question, dependency bump) | 3/3 loaded nothing (need 0.08–0.36) |
| 2 requests naming a skill (`/systematic-debugging`, `test-driven-development`) | 2/2 injected |

18/18 pass at the default settings ($0.018; reproduce with
`npx tsx bench/handwritten.ts`, cases in `bench/data/handwritten.jsonl`). One
everyday request ("bump lodash…") scored need 0.45, close to the 0.5 gate. A
small sample, not a benchmark, but free of the description-vocabulary bias.

### End to end in the agents

Headless (`claude -p`, `codex exec`, Codex CLI 0.160.1 with gpt-6.1-sol):

| Check | Claude Code | Codex |
|---|---|---|
| Selected skill reaches the agent and is read | ✓ (plugin) | ✓ (prompt listing; canary line reproduced) |
| Selected MCP server starts and its tool is called | ✓ (Windows claude.exe, WSL path translated) | ✓ (`-c mcp_servers.…`, with `autoApprove`) |
| Injected skill is followed | ✓ JSON Canvas on haiku | ✓ JSON Canvas on gpt-5.6-luna |

Claude declined to print the canary line from the test skill, calling it an
injected directive. That is reasonable behaviour, and it confirms the skill
was read.

### Caveats specific to the benchmark (from the review)

- The "top 50 most-installed" arm's 12% recall in v1/v2 is mostly a product of
  the sampling design (20 of 169 positive tasks target popular skills). It
  shows that a fixed popular set misses niche tasks; it is not a measured
  coverage rate.
- 4 of 169 tasks contain their gold skill's name written with spaces (e.g.
  "write behat scenarios"). The generator's leak check now catches that form.
- `jev-latest` is a moving target. The need probe was answered by
  `jev-1.13.0`. The v3 routing rows did not record the model (0 of 597); routing
  records now store it (`raw.model`).


## v2: two-stage Jev router (2026-10-05)

Router: BM25 retrieval to 200 candidates → wide Jev request (choice over all
200 + "no skill needed", three need questions, model tier) → close Jev request
on the top 8 (graded fit + choice) → selection rule in code. Details in
[DESIGN.md](../DESIGN.md#router).

**Tuned on dev, reported on test.** Tasks are split by hash: 69 dev tasks, 130
test tasks. The selection rule was grid-searched on the stored dev answers
(2,700 rules, no API calls) under the constraint "load something on at most 35%
of no-skill tasks". The test split was not looked at while choosing. Chosen:
load when P(made for exactly this) ≥ 0.6 and close share ≥ 0.03, only if need
≥ 0.5, at most 3; offer up to 4 more with fit ≥ 0.7. Raw rows and the
generated report: `results/2026-10-05T21-39-18-popular+bm25+hybrid+loadout/`.

### Headline: 20,000-skill library, test split

| Arm | Gold skill loaded | Gold ranked first | Skills loaded | Loads something when none is needed | Router cost / task | Latency |
|---|---:|---:|---:|---:|---:|---:|
| Top 50 most-installed | 12% | — | 50 | 100% | — | — |
| BM25 top 10 | 88% | 72% | 10 | 100% | ~$0 | 0.1 s |
| BM25 + embeddings top 10 | 90% | 75% | 10 | 100% | ~$0 | 0.2 s |
| Jev v1 (yes/no per skill) | 97% | 65% | 9.4 | 80% | $0.00086 | 0.8 s |
| **Jev v2 (loadout)** | **93%** | **90%** | **1.5** | **5%** | **$0.00077** | **1.0 s** |

With the optional extras, the gold skill is available to the agent in 95% of
tasks at 20k (3.2 skills loaded or offered). Pooled over 1k, 5k and 20k on
test: 95% loaded, 96% available, 92% ranked first, 1.3 loaded, 5% needless loads.

v2 trades 4 points of recall against v1 for an 84% cut in skills loaded, +25
points of top-1, and staying quiet on 95% of tasks that need no skill.

### The need gate is the main lever (test, pooled)

| Need ≥ | Gold loaded | Gold available | Loads something when none is needed |
|---:|---:|---:|---:|
| off | 98% | 99% | 72% |
| 0.4 | 98% | 99% | 68% |
| **0.5** | **95%** | **96%** | **5%** |
| 0.6 | 81% | 82% | 0% |
| 0.7 | 58% | 58% | 0% |

Without the gate, v2 loads the gold skill 98% of the time. The gate costs 3
points of recall and removes almost all needless loads.

### The fit number means something (dev, all reread candidates)

| Fit (expected level ÷ 3) | Candidates | Of which gold | Ranked first in close choice |
|---|---:|---:|---:|
| < 0.7 | 1,098 | 0% | 0–4% |
| 0.7–0.9 | 155 | 0–4% | 4–9% |
| 0.9–0.95 | 57 | 5% | 7% |
| 0.95–1 | 346 | 49% | 53% |

Below 0.7 a candidate is essentially never the gold skill, which is why 0.7 is
the threshold for offering extras. Within 0.95–1, roughly half are gold, and
most of the rest are near-duplicates that would serve the task as well. The
gold label is a lower bound on precision.

### Where the remaining misses are (test)

| Library | Gold among the 200 candidates | Gold in the close 8 | Gold loaded |
|---:|---:|---:|---:|
| 1,000 | 100% | 100% | 96% |
| 5,000 | 100% | 100% | 96% |
| 20,000 | 98% | 98% | 93% |

At 20k, 2 points are lost to retrieval and 5 to selection. Across all test
sizes, of 16 misses: 11 were the need gate silencing a real task, 2 never
reached the close shortlist, 2 were cut by the 3-skill cap, and 1 lost the
close choice to a lookalike. The need questions are the next thing to improve.

### Embeddings did not help retrieval (no API calls; all 169 gold tasks)

Recall@K: is the gold skill among the top K candidates?

| Library | Retriever | @10 | @50 | @150 | @200 |
|---:|---|---:|---:|---:|---:|
| 20,000 | BM25 | 86% | 93% | 96% | 98% |
| 20,000 | embeddings (bge-small-en) | 78% | 83% | 87% | 88% |
| 20,000 | BM25 + embeddings (RRF) | 87% | 93% | 96% | 97% |

Every combination tried (RRF; BM25 top N plus embedding top M) matched or
trailed plain BM25 with a larger cutoff. The skills BM25 misses, embeddings
miss too (e.g. `agent-browser` ranks 869th by BM25 and 7,769th by
embeddings for a "click through the staging checkout" task). Two caveats: the
tasks were written from the skill descriptions, which favours exact terms, and
bge-small is a small model. Embedding fusion stays in the code, opt-in, for
real-world queries.

### Caveats

- The dev split is small (69 tasks). The chosen rule is simple (3 thresholds,
  1 cap), and test results came out at or above dev.
- Tasks are synthetic (see v1 caveats below). A hand-written task set is still
  the most important missing check.
- No end-to-end runs yet: this measures what reaches the agent, not whether the
  agent then finishes the task.

## v1 results (superseded): one yes/no question per skill

199 generated tasks (169 with a gold skill, 30 needing none) against libraries
of 100 to 20,000 real skills from GitSkills. Method and caveats:
[README.md](README.md). Raw rows: `results/2026-10-05T20-59-50-popular+bm25+jev/`
and `results/2026-10-05T20-59-53-frontier/`.

### Headline: 20,000-skill library

| Arm | Recall | Skills in context | Description tokens / request | Router cost / task | Router latency |
|---|---:|---:|---:|---:|---:|
| Top 50 most-installed (today's default) | **12%** | 50 | 5,251 | — | — |
| Everything installed | — | 20,000 | ~1,507,000 (does not fit) | — | — |
| BM25 top 10 | 86% | 10 | 901 | ~$0 | 0.16 s |
| **loadout (Jev)** | **96%** | 9.4 | < 870 | **$0.00086** | **0.77 s** |
| Frontier model reads everything | — | — | — | infeasible at this size | — |

Jev at threshold 0.8 (now the default). The table at 0.5 is in the raw
summary; recall is the same, with 11.9 skills selected.

### Against a frontier model (same 20 tasks, 100-skill library)

| | Recall | Skills selected | Cost / task | Latency |
|---|---:|---:|---:|---:|
| Sonnet reads all 100 descriptions | 100% | 1.45 | $0.035 | 9.5 s |
| **Jev (threshold 0.8)** | **100%** | 2.1 | **$0.0004** (85× less) | **0.44 s** (22× faster) |

One frontier data point at 1,000 skills: $0.48 and 8.9 s for a single
routing decision (75k tokens of descriptions). Jev at 1,000: $0.0008, 0.68 s.

### Recall as the library grows

| Library | Top 50 installed | BM25 top 10 | Jev |
|---:|---:|---:|---:|
| 100 | 12% | 100% | 99% |
| 1,000 | 12% | 97% | 99% |
| 5,000 | 12% | 92% | 99% |
| 20,000 | 12% | 86% | 96% |

By bucket at 20,000: popular 85%, head 96%, torso 100%, tail 96%;
repo-specific skills 97%, general 93% (threshold 0.8).

### Ranking quality (recall@k: gold skill ranked within the top k)

| Library | Arm | @1 | @3 | @5 | @12 |
|---:|---|---:|---:|---:|---:|
| 1,000 | BM25 | 83% | 91% | 93% | 98% |
| 1,000 | Jev | 91% | 98% | 99% | 100% |
| 20,000 | BM25 | 69% | 79% | 84% | 87% |
| 20,000 | Jev | 63% | 88% | 92% | 96% |

### Findings

1. **The status quo misses almost everything.** The 50 most-installed skills
   cover 12% of tasks (only the ones written for popular skills) and cost
   5,251 tokens on every request.
2. **Jev holds recall as the library grows, for under a tenth of a cent.**
   It holds 96–99% recall from 100 to 20,000 skills, and puts fewer
   description tokens in context than the top-50 setup.
3. **Jev is a recall filter, not a precise ranker.** Its yes/no scores are
   compressed: the gold skill's median p is 0.95, while the top score on
   tasks that need no skill is 0.935. Consequences:
   - top-1 at 20k is worse than BM25 (63% vs 69%);
   - a threshold cannot detect "no skill needed": those tasks still get
     4.4 skills at 0.8;
   - the cutoff is a cliff: recall falls from 93% at 0.9 to 64% at 0.95.

   That fits the design (the agent makes the final call), but precision is
   the main thing left to improve.
4. **Prefilter misses account for most of the remaining misses.** 4 of 7
   misses at 20k never reached Jev: BM25 did not rank the gold skill in its
   top 200. These are paraphrases like "open the staging checkout and click
   through it" → `agent-browser`, and generic popular skills
   (`codebase-design`, `diagnosing-bugs`). An embedding prefilter is the
   obvious fix.

### Threats to validity

- **Tasks are written from skill descriptions**, so they share vocabulary with
  them. BM25 (and therefore the prefilter) is likely optimistic; real requests
  are terser and less aligned. A hand-written task set is needed to confirm.
- **The gold label is a lower bound.** Other selected skills may serve the
  task equally well; they count as noise here.
- **The frontier comparison is n = 20 at 100 skills**, plus one point at 1,000.
- **Model-tier choice is not evaluated yet** (Jev chose medium for 155/199
  tasks, small 31, large 13); that needs end-to-end runs.
- **Costs are API-equivalent** as reported by the Claude CLI (which includes
  cache-write premiums) and by TypeSafe's usage field.

### Next experiments

1. **Precision:** in the same Jev request, add one `choice` question over the
   candidates plus "none". Its probabilities are relative, which should fix
   top-1 and detect tasks that need no skill.
2. **Embedding prefilter** to remove the paraphrase misses.
3. **Hand-written tasks** (~30) as a check against the vocabulary bias.
4. **End-to-end pilot** (does the routed agent actually finish more tasks, for
   less?), possibly on `claude plugin eval`.

## B11 pilot (2026-10-22): cached OpenCode sessions

This is a harness pilot on nine synthetic fixture tasks, not held-out evidence
for routing quality. The 108 task/model/arm identities produced 132 recorded
attempts across an interrupted launch, resume and two final retries.
[Raw rows](results/2026-10-22-b11/rows.jsonl),
[protocol and limits](results/2026-10-22-b11/protocol.json), and
[the reproducible report](results/2026-10-22-b11/summary.md) are committed.
The report keeps test and dev rows separate, with Wilson 95% intervals for
valid check outcomes, first-request versus later-request cache ratios, and
dated official price snapshots. The fixtures deliberately name resources;
they do not measure routing on ordinary requests.

OpenCode was pinned to 1.19.3. The library copy accepted 1,237 manifests and
rejected 28; native MCP arms configured 20 B7 fixture servers and three
planted tools (488 tools total). Models saw only synthetic workspaces and
text-only skill manifests. Free providers receive these inputs and may
retain them. The agent's process namespace, home and workspace were isolated
with bubblewrap; preflight proved the real home, checkout and outside canary
unreadable. Fixture/gateway processes and the Jev credential stayed outside.

Sessions ran in model/arm blocks. This gives a static configuration an
opportunity to reuse its prefix across tasks; preselection can change its
listing by task. The full runner rotates arm order between batches and
repetitions. The nine-task pilot used one batch, so its arm order was fixed.
Concurrency was 2 initially, 4 after resume, and 2 for the final two retries;
the deadline was 90 seconds throughout. This operational pilot does not
support a causal arm comparison. Two in-flight sessions were terminated at
restart without final rows. Their usage is unavailable. Early timed-out
attempts also discarded partial usage, so invalid-attempt token totals are
lower bounds. Later attempts retain completed request counters on timeout.

There were 74 recorded invalid attempts: 73 timeouts and one malformed event
stream. Invalid attempts do not enter quality denominators. Both final
DeepSeek preselection retries passed. No explicit 429/rate-limit event was
recorded; free-tier throughput limits remain unestablished. The native
skill-heavy arms read cached tokens and reached the deadline. Their completed
session cost and quality are **not shown**. Quality retention and size-sweep
break-even are **not shown**; the full study was not run.

All 319 retained request-counter events passed the input/read/write/output/
reasoning total cross-check; cache writes were zero. Hypothetical paid costs
in the report use disjoint input/read/write buckets and separately priced
output plus reasoning, following the pinned host's normalization. They do
not predict another provider's tokenization, quality or billing.

Cost: free-model spend $0; 52 Jev calls, $0.029791062 calculated input cost,
within the $0.10 pilot cap. No frontier CLI or judge runs were made.

Reproduce the report offline:

```bash
npx tsx bench/b11-report.ts bench/results/2026-10-22-b11/rows.jsonl > report.md
```

The production dataset's skill-needle prompts name the product, and planted
skill names contain that product. Retrieving those needles is mostly lexical.
B11 measures cost at retained quality, not router difficulty. The dataset has
now been integrated; the real-task diagnostic and pilot below were stopped at
a persistent free usage cap.

The historical pilots used an ambient configured library intended to match
`bench/data/library.sh`: controlled logs record 1,234 accepted distractors and
28 rejections, plus the relevant plants. Exact accepted-name/content hashes
and installed source revisions were not recorded; public-corpus provenance
cannot be verified retrospectively. Their protocols retain those unknowns.
Historical model sessions also shared the host network. Their Node checks
used exit-code grading susceptible to early module exit before assertions;
recorded pass rows are retained as observations, not verified quality evidence.
New runs require explicit library provenance, isolated networking and expected
hidden-test completion, and cannot silently resume these legacy protocols.
Protocol v3 also records and checks the Node version. Hidden fixtures capture
assertion and filesystem functions before importing generated code, and check
children freeze shared JavaScript intrinsics. These guards do not retroactively
verify historical grades or authenticate Node's internal test protocol; see
the [checker limits](README.md#b11-opencode-sessions).

## B11 real-task capacity bracket (2026-10-22; quota-stopped)

The 72-task definitions and workspaces come from `186c781`; hidden checks now
capture grading dependencies before importing generated code. Workspace and
hidden-check paths are repository-relative; file-check paths are workspace-relative.
These references are confined to the corresponding task-set directory.
Hidden checks run with the workspace as cwd; the contract matched the harness.
The solver never receives
reference solutions, sibling checks or decoys. The lexical skill-needle
limitation above still applies.

The [long-deadline diagnostic](results/2026-10-22T10-37-00Z-diagnostic-b11/protocol.json)
fixed the first skill task before outcomes for both full-library arms and
both models. Both recorded GLM sessions reached the 1,200-second deadline;
these are invalid attempts, not quality failures. DeepSeek `skills-all` was
interrupted at the usage cap without a final row, and DeepSeek `all` never
started. Its unknown usage is not reconstructed. See the
[rows](results/2026-10-22T10-37-00Z-diagnostic-b11/rows.jsonl),
[report](results/2026-10-22T10-37-00Z-diagnostic-b11/summary.md) and
[scalar metadata samples](results/2026-10-22T10-37-00Z-diagnostic-b11/metadata-samples.jsonl).

Both full-library arms were not usable in these GLM diagnostics. DeepSeek
capacity is not shown because its diagnostic cells could not finish.

| GLM arm | Completed steps | Uncached input | Cache read | Output | Max sampled compactions | Startup s | Step mean / max s | Lifecycle wall s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| skills-all | 110 | 489,878 | 9,284,992 | 45,262 | 42 | 23.57 | 5.84 / 11.32 | 1,200.20 |
| all | 108 | 689,255 | 14,031,936 | 49,697 | 54 | 18.28 | 6.39 / 19.20 | 1,200.75 |

Compaction counts are maxima of cumulative snapshots, not sums or guaranteed
final totals. Startup runs from process launch to first `step_start`; step
durations use event arrival. They do not partition wall time: 534.74 s and
492.59 s respectively lie outside startup and completed-step intervals.
Gaps can include tools, MCP, request setup and network activity; this does
not measure discovery time. Lifecycle wall includes preselection, checks
and cleanup, and rows can exist without OpenCode launching.

[Offline model metadata](results/2026-10-22T10-37-00Z-diagnostic-b11/model-info.json)
declares 200,000 context and 32,000 output for both models, not independently
verified provider limits. The pinned host's
[overflow calculation](https://github.com/anomalyco/opencode/blob/v1.19.3/packages/opencode/src/session/overflow.ts)
and [output default](https://github.com/anomalyco/opencode/blob/v1.19.3/packages/opencode/src/provider/transform.ts#L1385-L1387)
yield a 168,000-token usable threshold. Maximum sampled GLM prompts were
176,373 without MCP and 271,164 with MCP. Repeated compaction was observed;
longer deadlines did not produce a valid completion in these two attempts.

A [capacity bracket](results/2026-10-22T11-02-00Z-bracket-b11/protocol.json)
fixed the first skill and first MCP task before outcomes, testing both models
and stopping growth at the first candidate that compacted.

| Requested distractor skills / base servers | Actual skills / servers / tools | Screen outcome |
|---|---|---|
| 250 / 5 | 274 / 20 / 509 | 4/4 completed without compaction, 15.12-43.22 s; 3 checks passed, 1 failed |
| 500 / 10 | 524 / 20 / 509 | First GLM request used 171,784 prompt tokens and triggered compaction; screen stopped at 12.49 s |

The selected `heavy-max` is **274 skills, 20 servers, 509 tools**. All 20
servers carry required targets. This was the largest passing candidate in
a discrete screen of completion without compaction; four observations do
not establish broad reliability or retained quality. The rejected candidate
was deliberately stopped: its raw `provider-error` classification is not
evidence of a remote API error. MCP-size sweeps retain only their fixed
subset's required servers so their actual sizes remain distinct.

## B11 real-task pilot (2026-10-22; quota-stopped)

The [pilot protocol](results/2026-10-22T11-13-00Z-pilot-b11/protocol.json)
selected the first three tasks of each kind before outcomes: nine tasks,
five arms and two models, or 90 planned sessions. It used OpenCode 1.19.3,
300-second deadlines and concurrency 2. The launch source was `e0eaefd`;
subsequent quota-stop fixes postdate the run. Actual arm order was `bare`,
`mcp-all`, `heavy-max`, `gateway`, `preselect` in its single batch.
Only 15 final rows were recorded; two more sessions were interrupted without
rows at the usage cap and 73 had not started. See
[raw rows](results/2026-10-22T11-13-00Z-pilot-b11/rows.jsonl),
[split-separated report](results/2026-10-22T11-13-00Z-pilot-b11/summary.md) and
[recomputable pooled accounting](results/2026-10-22T11-13-00Z-pilot-b11/pilot-totals.json).

| Model / arm | Steps | Uncached input | Cache read | Output | Pass / fail / invalid | Valid / recorded |
|---|---:|---:|---:|---:|---:|---:|
| GLM / bare | 57 | 132,816 | 345,948 | 4,614 | 3 / 6 / 0 | 9 / 9 |
| GLM / mcp-all | 1 | 101,439 | 0 | 21 | 0 / 0 / 6 | 0 / 6 |
| Other eight model/arm cells | not shown | not shown | not shown | not shown | not measured | not measured |

This table pools dev/test only for operational accounting. Timeouts are
invalid, never quality failures. `mcp-all` is **not usable in observed
attempts**; completion below 90% creates survivor bias in quality and cost.
The recorded-row completion fractions omit the interrupted sessions, whose
usage remains unknown. GLM bare lifecycle wall averaged 30.86 s (median
16.53 s, maximum 121.57 s). Five of the six recorded MCP timeouts had no
completed token step. The cause of these waits is not established. There
is no causal arm comparison, retained-quality result or size break-even.

The [controlled quota evidence](results/2026-10-22T11-13-00Z-pilot-b11/quota-evidence.json)
records a persistent free usage-limit marker, `AI_APICallError` and
`AI_RetryError`, with three internal attempts. No numeric HTTP 429, quota
amount or reset time was established. All model calls stopped; no polling
or replacement model runs followed. Maximum observed overlap across the
pilot and diagnostic was three sessions, which establishes no safety claim
for concurrency 3 or 4. The diagnostic and new pilot used $0 free-model
billing and no Jev calls. Combined B11 Jev usage remains **52 calls,
$0.029791062** from the earlier synthetic pilot.

The offline full plan schedules **792 sessions** across both models: 720 in
five full-task arms and 72 in four size arms. At concurrency 2 and a
300-second deadline, its 448 waves have an all-deadline schedule of
134,400 seconds (**37 h 20 min**), excluding setup, routing, checks, cleanup
and rate-limit waits. This is not expected wall time. A conditional scenario
of 31 seconds per wave gives 448 x 31 = 13,888 seconds (**3 h 51 min 28 s**),
but other arms are unmeasured and this is **not a prediction**. Expected
study time is not established; quota reset time is unknown. The full study
has not run and requires a completed usable pilot. Exact resume and full
commands are in the [handoff](../docs/loop/B11-HANDOFF.md).

## E14 matching-time regression (2026-10-22)

Local synthetic check on Node 24.15.0 in WSL2; [raw observations](results/2026-10-22-e14-redaction/timing.json).
The original JWT matcher took 107.77/392.08 ms for 16/32 KiB of repeated
`eyJ-`. The segment scan took 0.76/0.62/0.83/4.01 ms at 16/32/64/256 KiB.
The 256 KiB case matrix covers all eight shapes, boundary near misses and
dense dotted JWT input: 1.13 to 29.73 ms per case. A 288 KiB private-header
near miss took 10.44 ms. These are single observations, dependent on this
machine and process warmup. `test/jev-redaction.test.ts` compares normal and
adversarial strings with the frozen regexes and bounds each timing case below
100 ms. Cost: $0; no Jev or agent calls.

## B11 replacement pilot (2026-10-23; completed 2026-10-26)

A fresh protocol-v3 pilot at `25b9d7a` used the same fixed first three tasks
per kind: nine tasks, five arms and two models, or 90 planned sessions.
The same run resumed with `--resume` on 2026-10-26 at that pinned commit;
main's B11 code and dataset are identical. OpenCode 1.19.3, Node v24.15.0,
concurrency 2 and the 300-second deadline were fixed. The explicitly selected
public-source corpus accepted 1,234 distractors and rejected 28; its
fingerprints and installed source revisions are in the
[runtime protocol](results/2026-10-23T11-52-28Z-pilot-b11/protocol.json).
Source, selection, resume and timing methods are in the
[run notes](results/2026-10-23T11-52-28Z-pilot-b11/run-notes.json).
The [raw rows](results/2026-10-23T11-52-28Z-pilot-b11/rows.jsonl) reproduce the
[report](results/2026-10-23T11-52-28Z-pilot-b11/summary.md), which separates
dev/test and includes Wilson 95% intervals.

The completed pilot contains **91 attempts, 90 unique identities and 90 valid
sessions**, with no unattempted identities. GLM 5.3 Flash Free and DeepSeek
V4.1 Flash Free each completed 45 valid sessions (nine tasks x five arms).
The first 48 rows are preserved unchanged. The sole invalid is the historical
DeepSeek test/bare `usage-limit` attempt; it is not a quality failure. Numeric
HTTP status, quota amount and reset time were not established. Its identity
completed on resume. Pooled operational valid completion is 18/19 (94.74%)
for bare and 18/18 (100%) for each other arm. DeepSeek test/bare retains
6/7 (85.71%) valid completion, below the report's 90% caution threshold.

Task-check outcomes below keep the six test tasks and three dev tasks separate.
Each cell is passes/valid sessions, followed by its Wilson 95% interval.
Dev rows are not evaluation evidence; no tuning was performed for this update.

| Model | Arm | Test passes/valid (Wilson 95%) | Dev passes/valid (Wilson 95%) |
|---|---|---:|---:|
| GLM 5.3 Flash Free | bare | 1/6 (3–56%) | 2/3 (21–94%) |
| GLM 5.3 Flash Free | mcp-all | 3/6 (19–81%) | 3/3 (44–100%) |
| GLM 5.3 Flash Free | heavy-max | 6/6 (61–100%) | 3/3 (44–100%) |
| GLM 5.3 Flash Free | gateway | 5/6 (44–97%) | 3/3 (44–100%) |
| GLM 5.3 Flash Free | preselect | 5/6 (44–97%) | 2/3 (21–94%) |
| DeepSeek V4.1 Flash Free | bare | 1/6 (3–56%) | 2/3 (21–94%) |
| DeepSeek V4.1 Flash Free | mcp-all | 3/6 (19–81%) | 3/3 (44–100%) |
| DeepSeek V4.1 Flash Free | heavy-max | 6/6 (61–100%) | 3/3 (44–100%) |
| DeepSeek V4.1 Flash Free | gateway | 6/6 (61–100%) | 3/3 (44–100%) |
| DeepSeek V4.1 Flash Free | preselect | 5/6 (44–97%) | 2/3 (21–94%) |

**No attempt timed out.** Nearest-rank wall seconds over all recorded attempts,
including the historical invalid, were:

| Model | Attempts | p50 | p95 | Max |
|---|---:|---:|---:|---:|
| GLM 5.3 Flash Free | 45 | 21.813 | 82.316 | 158.247 |
| DeepSeek V4.1 Flash Free | 46 | 22.484 | 128.665 | 160.024 |

Wall includes routing, checks and cleanup; startup and completed-step intervals
do not partition it. Keep **300 seconds for both models provisionally**;
these nine tasks per arm and model do not establish full-study tails. The
same tasks recur across arms and models, so the observations are not independent
population-wide evidence. Retained quality, cost at retained quality and
break-even are **not shown**. The 792-session full study is **not completed**.

The resume made **38 Jev calls, $0.022266300**. Whole replacement-pilot
all-attempt spend was **66 calls, $0.038437728**, below the $0.065 cumulative
replacement cap. Combined with the earlier 52 calls/$0.029791062, B11 pilot
totals are **118 calls, $0.068228790**, within the original $0.10 pilot
allowance. Free-model billing was **$0**; provider quota was consumed.

Reproduce offline with
`npx tsx bench/b11-report.ts bench/results/2026-10-23T11-52-28Z-pilot-b11/rows.jsonl`.
