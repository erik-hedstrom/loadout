# E25 method (written 2026-12-24, before any of its runs)

Erik asked for an evaluation of the recent changes and of the repository's general
quality, covering quality, speed, tokens, cache-aware tokens and total cost, and for
what to improve. Codex is out until 2026-12-28, so nothing here is judged by another
model family. Each part uses stored labels, labels fixed by construction, or counters.

Caps: $2 of Jev, $12 of Claude at list price (subscription quota). A part that would
pass its cap stops and reports what it has.

## A. Routing on short prompts (C19's open question)

People type short prompts; C1's requests have a median of 100 words. C19 found
that `jev-1.16.0` without the need gate recovers useful loads on C1 dev, but could not
say what that does on short, everyday prompts.

- **Requests.** (1) C1's 300 terse seeds (median 17 words), scored with the blind labels
  of the request each was expanded into. (2) *Everyday*: 60 new requests written for this
  study by Claude Sonnet, which got no library text and was told that no special
  procedure, format or product may be needed; plus the 30 tasks in `tasks.jsonl` that were
  written to need no skill (t170 to t199). Label for all 90: none needed, by construction.
- **Runs.** `jev-1.13.0` once, `jev-1.16.0` twice. The real library (1,262 skills).
- **Policies, fixed by C19, none added:** today's; gate 0.3; no gate; no gate with
  P(exact) >= 0.5 (C19's choice).
- **Reported:** C1 test seeds (201) and everyday (90). C1 dev seeds are not used.
- **Rule.** A 1.16.0 policy is *safe on short prompts* if, in both runs, it loads
  something on at most 5 points more of the 90 everyday requests than 1.13.0 does today,
  and on the test seeds that need a skill it does not lose useful loads to 1.13.0
  (paired, both runs agreeing, exact sign test p < 0.05 against it).
- **Limits.** A seed can leave out what made its expansion need a skill. The everyday
  labels are the writer's instruction, not a judgement.

## B. Prompt caching over a session on Claude Code (F1)

- **Sessions.** One `claude -p` process, stream-json input, 6 user turns, Haiku 5.5. Turns are
  C1 test seeds in hash order: the first three that need a skill and the first three that do
  not, alternating. Each asks for at most 40 words and no tools, so a turn is one request.
- **Arms.** `none`; `native` (every valid library skill in `.claude/skills`); `loadout`
  (the plugin: hook and MCP server, the same skills in its library, nothing native).
  One discarded warm-up and three measured sessions per arm, arm order rotating.
- **Continuity.** From turn 2 on, cache reads must cover everything the previous request read
  or wrote. Any shortfall is reported in tokens, per arm.
- **Also reported:** first-request tokens, growth per turn, cost of the session at list price
  for Haiku 5.5, Sonnet 5.6 and Opus 5.6 from the same buckets, time to first token.

## C. Finding the right skill, native listing against loadout (Claude Code)

- **Prompts.** C1 test requests in hash order: the first 20 that need a skill and the first 8
  that need none, with `NOTE` from pairwise.ts. Fixed before any run.
- **Arms.** `native` and `loadout`, as in B. Skills are rebuilt SKILL.md files only (C15's
  method), and there is no shell and no web tool, so no downloaded code can run.
- **Runs.** Haiku 5.5: all 28, once per arm. Sonnet 5.6: the first 10 that need a skill
  and the first 2 that need none. At most 15 turns.
- **Quality.** A useful skill is *in context* if its instructions were opened (Skill,
  load_skill, or a read of SKILL.md) or injected, and it is on the blind list for the
  request. Paired per prompt, exact sign test. On prompts that need none: any skill text in
  context. Whether the finished work is better is not measured: outputs are kept for a judge.
- **Speed, tokens, cost.** Wall time, time to first token, the four token buckets, Claude's
  list-price cost and Jev's cost per run. Paired medians with a bootstrap 95% interval.
- An invalid run (wrong inventory, hook failed or fell back to keywords, API error) is
  repeated once, then reported as missing.

## D. What the hook costs in time, and what a running server would save (D27)

- `hook-latency.ts` with real Jev, 20 dev prompts: a new process per prompt against the same
  steps in a warm process. WSL as in the earlier rows, and native Windows, where the trial runs.
- A scratch plugin whose `UserPromptSubmit` hook is an `mcp_tool` hook on a running server:
  does the context arrive, is the first prompt served, does the tool stay out of the model's
  tool list, and how long does the hook take. Feasibility only.

Nothing is tuned here. No default changes in this pull request.

## Changes after the smoke runs, before any measured run (2026-12-24)

- Parts B and C deny the shell, web and subagent tools instead of listing the allowed ones. A
  short `--tools` list left nothing else to defer, so Claude Code's own tool-search definition
  (about 700 tokens) counted as loadout's. [prefix-probe.ts](prefix-probe.ts) measures the difference.
- The 31 manual-only skills are left out of both arms: rebuilding a SKILL.md drops the flag, and
  they would have turned automatic. That leaves 1,204 skills.
- Part C's native skills sit in a folder given with `--add-dir`, outside the working folder. Inside
  it, the agent's own `Glob` and `Grep` walked the 1,204 skill folders. Writing in the working
  folder is allowed explicitly. Four smoke rows made before this were discarded.
- Part C runs the two arms side by side, one process each, in the same prompt order, instead of alternating.

## Correction after publication (2026-12-26, F8)

- Part A registers the blind labels. `short.ts` let C1's later ratings, which cover only what 1.13.0 loaded, win
  over them. The blind labels now decide and the other scoring is a sensitivity check in `short.md`. The stored rows and
  the rule above are unchanged. The rule's pairing (two runs agreeing against one control run) makes gains and losses
  unequally likely when nothing differs, so `short.md` also tests each run alone.

## Correction during the runs (2026-12-24)

- Five of the twelve native Sonnet runs ended on the subscription's 5-hour limit (HTTP 429), and the
  first version of `session.ts` did not count an API error as invalid. They are marked in the rows
  and were repeated once, as the method says, about two hours after the loadout runs they pair with.
- Added a positive control: whether the native arm can open a skill at all in this setup
  ([native-control.ts](native-control.ts)).
- Added an **exploratory** arm, `nudge`, after seeing that the native arm opened no skill in any run
  while it opens one when told to: the native listing plus one appended instruction ("check whether
  an installed skill fits it. If one does, open it ... first"), Haiku, the same 28 prompts, three lanes
  at once. loadout's hook context carries a similar instruction, so without this arm the wording and
  the routing cannot be told apart. It was not preregistered and ran two hours after the others.
- The check added for the 429 runs also caught a run that ended at the 15-turn limit (`nudge`,
  c1-web-13), which is a finished run. The check and that row's label were corrected; no other arm
  had one.
- Part D ran only inside Claude Code ([warm-hook.ts](warm-hook.ts), four sessions per arm on Windows, on
  mains power). `hook-latency.ts` on WSL and Windows was not run.
