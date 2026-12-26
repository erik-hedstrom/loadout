# F3 method (written 2026-12-24, before any of its runs)

Claude Code defers MCP tools: the model sees their names and calls `ToolSearch` to get a definition before it can use
one. In [E25](https://github.com/erik-hedstrom/loadout/pull/106) 20 of the 28 runs that called `load_skill` had called
`ToolSearch` first (corrected 2026-12-26: this said 26, which counted six runs that called it after a failed `load_skill`). A tool can opt out with `_meta: {"anthropic/alwaysLoad": true}`
([docs](https://code.claude.com/docs/en/mcp), read 2026-12-24). Its definition is then in the prefix of every session.
Question: does that lower cost or time, with skill opening intact?

Caps: $3 of Claude at list price, $0.30 of Jev, for everything below.

## Arms

The same build of `main` at `9200812`; only the built `mcp.js` of the MCP server differs, by the `_meta` line.

- `today`: both tools deferred.
- `load`: `load_skill` upfront, `find_tools` deferred.
- `both`: both upfront. A candidate because 10 of the 18 Haiku runs in E25 that opened a skill called `find_tools` first,
  and `load` cannot save those a `ToolSearch`.

The hook, the library (E25's 1,204 skills), the prompts and every flag are E25's (`session.ts` part C, loadout arm).

## 1. Prefix cost

`prefix-probe.ts`: first-request input tokens of one Haiku request, no hook, no skills: no server, `today`, `load`, `both`.
The same for `today` and `load` with the server started by the plugin itself instead of `--mcp-config`, because the plugin
is what users install and there the tool has another name and the server connects while the session starts.

## 2. Dev: choose

Haiku 5.5, C1 **dev** requests in hash order: the first 18 that need a skill and the first 6 that need none, once per arm.
The three arms of a prompt run at the same moment, so they share load and API conditions. At most 15 turns.

Measures, paired by prompt, median difference with a 95% bootstrap interval:

- *requests to skill*: model requests up to and including the one whose `load_skill` call succeeds first;
- *time to skill*: from the hook's answer to the arrival of that skill's text (the hook's own time is the same code in every arm);
- `ToolSearch` calls, model requests, wall time, cache-weighted input, Claude and Jev cost, over the whole run;
- *useful skill in context*, as in E25: opened or injected, and on the prompt's blind list. On the 6 others: any skill in context;
- *continuity*: cached tokens lost between the requests of a run.

The two "to skill" measures use the prompts where both compared arms opened a skill. Whole-run time and cost are reported but
decide only as a guard: they depend mostly on how much the agent writes, which varies far more between runs than one request.

**Rule.** A candidate passes if all of these hold:

1. Skill opening intact: over the 18 prompts it loses at most one net useful skill against `today`, and over the 6 it opens a
   skill on at most one more.
2. *Time to skill* is lower and its interval excludes 0, or Claude and Jev cost per run is lower and its interval excludes 0.
3. Neither whole-run wall time nor cost is higher with an interval that excludes 0.
4. No cached token is lost between requests that `today` does not also lose.

If both pass, `load` is chosen unless `both` has a lower *time to skill* than `load` with an interval that excludes 0.
If none passes, nothing changes in `src/` and the result is recorded as negative.

## 3. Sonnet, opening phase only

`today` and the chosen arm on the first 8 dev prompts that need a skill, Sonnet 5.6. A full Sonnet run costs about $0.19, so the run
is stopped when a skill's text arrives or the agent makes its first `Write` or `Edit`. Only the "to skill" measures exist. Reported, not part of the rule.

## 4. Test: report once

`today` and the chosen arm, Haiku, C1 **test** requests that E25 did not use: numbers 21 to 38 of those that need a skill and
9 to 14 of those that need none. The change stays if rules 1, 3 and 4 hold there too and the median *time to skill* is lower.

## 5. Break-even

Constant cost of a session of R requests: the added tokens, written once at the 1-hour price and read R − 1 times. Saving in a
session that opens a skill: the measured difference in requests to skill, each priced as a read of the prompt so far, its output, and
the write of its output and result. From Haiku's token counts at Haiku, Sonnet and Opus prices, for a cold prefix. Reported as
the share of sessions that must open a skill, and as dollars for a user who never opens one.

## Validity

A run is invalid with a wrong inventory, a failed or keyword-fallback hook, or an API error or `is_error` other than
`error_max_turns` (E25's trap: runs that hit the subscription limit look like runs that opened nothing). It is repeated once,
then missing. Whether the finished work is as good is **not measured**: that needs a judge of another model family. Outputs are kept.
Codex as a host is not run (no quota until 2026-12-28); whether it accepts the field is checked without a model call.

## Added after the runs began (2026-12-24)

- After the first dev prompt: rows also store the run's output total, because the stream's per-request counts are partial.
  The three rows that existed were completed from their streams. No other field changed.
- The plugin rows of `prefix-probe.ts` had no hook, and the plugin's server was still connecting at the first request, so
  the opt-out had no effect there. `plugin-probe.ts` repeats that probe with the hook on, as in a user's install.
- After all runs: the split by whether the hook offered both arms the same skills. It is exploratory and decides nothing.
- `analyse.ts` was written during the dev runs. It gives the break-even as a range, because the median detour also holds a
  parallel `Glob` that the other arm makes too.
- Personal names in stored outputs were replaced: the Windows user in a path (`dev-haiku-both-c1-apps-02`) with `USER`, and
  the owner's first name, which the agent had put in invented meeting notes (`test-haiku-load-c1-data-02`), with `Robin`.
- `codex-probe.ts` records the Codex check, first made by hand during the dev runs.
- After the review: `session.ts` no longer computes `toolSearchMs`, an unused field that the stored rows still have, and `arms.ts`
  no longer strips an existing opt-out, which no build had. The arms are the same.
- `session.ts --setup` copies the home that E25's `session.ts --setup` builds. That script is on
  [#106](https://github.com/erik-hedstrom/loadout/pull/106) until it is merged.
- Stopped Sonnet runs report no cost. Their input is priced from the token counts; their output is unknown.
- 2026-12-25, after review: `analyse.ts` also counts *useful skill in context* without injected skills in a hook context over
  Claude Code's 10,000-character cap ([D29](https://github.com/erik-hedstrom/loadout/pull/108)), which the model sees only as a
  preview. It is a sensitivity count. The rule above is unchanged.
