# C24 method (written 2026-12-26, before any of its paid calls)

Erik asked for real trials: his own prompts, real Claude models, inside stock Claude Code. A user has to
install a plugin and buy TypeSafe credits, so a small gain is not enough. Two questions:

1. On real prompts, how often does loadout surface a skill, and is it worth surfacing?
2. When it does, is the finished work better, and what does it cost in time, Claude tokens (with caching
   counted) and Jev tokens?

## Privacy

The prompts are Erik's, from his local loadout and agent-setup sessions (157 candidates). The text, the
answers, the streams and the changed files stay in a private folder and are never committed; the scripts
take that folder as an argument. This folder holds the method, the scripts, and rows with ids, counts,
times, tokens, public skill keys and verdicts. So others cannot recompute the labels from the text.

Dropped before anything goes to TypeSafe: a prompt with an e-mail address or a key-like string, about
logins, plans or where a credential is, naming another person, about business, clients or job
applications, or about personal life. One person's reading (the author, a Claude model), done before routing.

## 1. Routing: a replayed shadow trial

- **Strata.** `erik`: typed by Erik, all of them. `agent`: written by an agent or by the host (briefs, messages
  between agents, restart notices, and an agent's question with Erik's short answer below it), at most 40, first by
  sha256 of the id. The hook sees both in real use.
- **Routing.** The hook's own code (`promptContext`), each prompt as a new session, over the real library (1,262
  skills), once per policy: `today` (`jev-1.13.0`, need gate 0.5) and `gate-0.3` (`jev-1.16.0`, need gate 0.3). The
  repository signals come from a checkout of loadout at the last main commit before the prompt.
- **Surfaced** means that the hook adds at least one skill: listed, injected or pointed to. A prompt the hook does not
  route (fewer than three words) counts as not surfaced and is also counted on its own.
- **Labels.** `bench/judge.ts` with Opus: blind (does the prompt need a skill, which ones help), then a rating of every
  surfaced skill (helpful, neutral, misleading). The judge sees the prompt, not the repository or the conversation.
- **Reported per stratum and policy, with Wilson 95% intervals:** surfaced; useful (at least one surfaced skill is
  helpful); needless (surfaced, none helpful); missed (needs a skill, no helpful one surfaced).

## 2. Claude Code sessions

- **Which prompts.** Fixed before any routing. A prompt qualifies when Erik typed it, it was not dropped, and it (a) names a
  deliverable or asks a question that makes sense without the conversation, and (b) can be answered with file
  tools in a checkout of this repository: no shell, network, account, merge, or file outside the checkout. A prompt that asks
  for subagents or other models as a means still qualifies; every arm then works alone. Of these, every one where
  `today` surfaces something (at most 20) and 6 routed ones where it stays quiet, by hash.
- **Nine prompts qualify, fewer than 12,** so three real sequences are added: consecutive prompts by Erik, in the same app,
  at most three hours apart, not dropped, starting with a qualifying one, where no later one needs a shell or the
  network to get an answer. A sequence is one session; the next prompt is sent when the previous turn ends. Where a
  qualifying prompt starts a sequence, its own run is the first turn of that sequence, and the folder is copied after that
  turn. That makes 9 sessions: 6 single prompts and 3 sequences (2, 3 and 3 prompts).
- **Start.** A new repository holding only the last main commit before the (first) prompt and its history, no remote, in a
  temporary folder whose path does not name the arm.
- **Arms.** `none`: Claude Code without skills. `native`: the library as native skills in an added folder. `loadout`: the
  shipped plugin with its own server and today's defaults. The library is E25's: 1,204 valid skills, SKILL.md only, no
  manual-only ones. All arms: Claude Code's bundled skills, claude.ai connectors and user settings off, the project's
  `CLAUDE.md` on, file edits accepted inside the folder.
- **Denied in every arm:** shell, web, subagents, and every tool that reaches other sessions, schedules or remote
  agents.
- **Models.** Sonnet 5.6 on all sessions, then Opus 5.6 on the first 10 by hash (so all 9). If both are done with less than $35
  spent, a second Sonnet repeat.
- **Order.** The three arms of one prompt start together, two seconds apart, in an order that rotates by prompt. At most
  three `claude` processes at once.
- **Limits of a run.** 60 agent turns per prompt, $5 per session at list price, 20 minutes per prompt. A run that hits
  one is kept and marked. An invalid run (wrong inventory, a hook that did not finish, keyword fallback, API error) is repeated
  once, then reported as missing.
- **Checked before the measured runs:** the hook fires through the shipped plugin's server handler; an agent cannot read a
  planted file outside its folder, nor write there; and the tool list has nothing that reaches a network.
- **Recorded per run:** skills listed, injected, pointed to and opened; model requests; the four token buckets; list-price
  cost; time to first token and wall time; Jev tokens; the final answer and changed files (private).
- **Reported:** loadout against `none` and against `native`, paired per session: median difference with a
  bootstrap 95% interval, per model. Sessions where the hook surfaced nothing are also shown apart: there the plugin can only cost.

## 3. Blind packets

For every prompt and model: the prompt and the outputs of `none` and `loadout`, and of `native` and `loadout`, in
random order, the key in a separate file, remarks about loading skills or about loadout's tools as the agent's own means removed.
They stay private. A model of another family and Erik judge them later; the author of this study does not judge quality.

## Decision rule

For installing to be worth it on work like this, the judged packets where something was surfaced must prefer `loadout` over
`none` in at least two thirds of the decided pairs, and no arm difference in cost or time may be hidden. With 9 sessions
an exact sign test needs 8 of 9 for p < 0.05, so this study can show a large effect or the lack of one, not a small one.
Part 1 has a rule of its own: if fewer than 1 in 10 of Erik's prompts get a helpful skill, the sessions cannot
carry the case for the plugin by themselves, and the report says so.

## Caps

Jev $0.50. Claude $60 at list price (subscription quota) for labels and sessions together. A part that would pass its cap
stops and reports what it has. Nothing is tuned here and no default changes.

## Limits known in advance

- One user, one repository, and that repository is loadout itself: its text is about skills and routing.
- The prompts were written to agents with a conversation behind them; replaying one alone changes it.
- Many of the prompts were sent to Codex or through another client; everything here runs on Claude Code.
- One run per cell, unless the second Sonnet repeat happens.
- The labels come from Claude, and Claude wrote most agent briefs.

## Changes after the checks, before any measured run (2026-12-26, 02:00)

- The first check of the `loadout` arm was invalid: the hook reached its 20-second deadline and added nothing. The cause is the first
  start of ONNX Runtime in a process, which took 16 to 30 seconds of CPU time on this laptop tonight, also in E25's older checkout; a
  second load in the same process took 0.3 seconds. The plugin's server loads the model when the session starts, so every arm now waits
  30 seconds between starting Claude Code and sending the first prompt. The wait is not counted in any time. A user who
  sends a prompt sooner on a machine in this state gets no skills for that prompt.
- Writing inside the folder is allowed explicitly, as in E25: the edit mode alone refused it.

## Status and corrections (2026-12-26, 11:30)

- **Which code.** The routing replay (both policies) and the Sonnet round ran on 4c506bb between 01:45 and 02:17, before the instruction
  arrived to wait for Codex's reviews of the merged pull requests and the fixes they bring. Those rows stay as made on 4c506bb. The Opus round and the labels
  wait for the new main. So the two models do not run the same loadout, and are not pooled.
- The first three Opus sessions were stopped before their prompt was sent. They have no rows, answers or Jev calls.
- `opened` first counted any `SKILL.md` path in a tool call, also in text the agent wrote. It now counts Skill, load_skill, and a
  Read of a `SKILL.md`. Output tokens first came from partial messages and were far too low; they now come from the result of each turn. Both were
  taken again from the saved streams for the Sonnet rows.
- The checkouts have CRLF files and the harness compared them with LF, so its saved diffs show every file as changed. The packets
  are made from the index saved after each turn, with line ends ignored.
- In the packets, the sentences in which an agent speaks of the skills it was shown or tried to open are removed by hand, listed in the private folder.
  A packet can still give an arm away by its style or by following a skill.
- The agent may not read outside its folder, and loadout's context names skill folders there. One loadout session tried such a folder, was refused, and did
  not open that skill another way. A user would be asked for permission instead.
- In two of the 27 Sonnet runs (rb4e72605, `none` and `loadout`) one model request has no message event, so their request count is one too low. Tokens
  and cost come from the result events and include it.

## Commands of the second part

`<private>` is the private folder, `<full home>` a loadout home with the real library. After `npm ci && npm run build`, in this folder unless a path says otherwise:

```bash
npx tsx session.ts --private <private> --check --model haiku
npx tsx session.ts --private <private> --run --model opus --max-usd 60
LOADOUT_HOME=<full home> npx tsx bench/judge.ts <private>/route-today                                              # from the repository root
LOADOUT_HOME=<full home> npx tsx bench/judge.ts <private>/route-gate-0.3 --blind-from <private>/route-today        # from the repository root
npx tsx analyse.ts --import <private>
npx tsx packets.ts --private <private> --model opus --flags      # read, add to redactions.json, then without --flags
npx tsx judge-packets.ts --private <private> --model opus --judge gpt-6.3-astra --effort high     # again once the answers are in
npx tsx judge-packets.ts --private <private> --model opus --score
```

## Second part (2026-12-26, from 14:00)

- **Judge**, chosen before any packet was judged: Codex `gpt-6.3-astra` at high effort, for both models' packets. codex-cli 0.180.0 cannot run
  without its shell (E12), so `bench/lib.ts` refuses it as a direct judge. The comparisons go to files and Codex sessions in T3 answer them:
  four per model, one for each comparison (`none`, `native`) and order, 12 packets each. No session sees the same comparison in both orders, or both comparisons.
  The exception is a sequence, whose first turn is judged on its own and again inside the whole, with sides drawn separately.
  They are told to read nothing but their own folder; that is an instruction, not a fence.
- **Opus runs on `main` at 9da50a0**, with every fix from the Codex reviews; the checks passed again on it first.
- **The laptop was not idle during the Opus round.** Loadout's test suite ran for 90 seconds at the start, and two code reviews and the
  packet judge ran beside it. The three arms of a prompt start together, so all of them met it, but Opus's times are less exact than Sonnet's.
- **Discarded and repeated** (18:15): one `loadout` run (rc19a317a) whose hook reached its 20-second deadline on the first prompt and added nothing, while the
  test suite above took the processor; the script had not counted that as a problem and now does. Three runs of rc48f3fe0 that ended on the subscription's
  usage limit without an answer. All four rows stay in the file with their problem. The other rows of both rounds were checked for the same faults: none.
- **Batches.** The round stopped there. The rest runs at most 5 runs per batch with pauses, at Erik's request, so the arms of a session still start
  together, but the repeated `loadout` run does not have its own `none` and `native` beside it.
- **The Claude cap goes from $60 to $75** at list price, because Opus cost about 3.5 times Sonnet and not twice.
- **Arrival times.** The three arms run in one process that saves each arm's files after a turn, and reads the other arms' messages only when that is done. So a
  message can be stamped up to about two seconds late (one hook reads as 0 ms). Times to first token and wall times carry that error.
- **Repeats and power.** A run that ends on the usage limit (HTTP 429) does not use up the one repeat, because the limit says nothing about the arm. No cell
  needed more than one. Some runs were allowed on battery above 60% (`--min-battery`).
- **What the arms could reach.** The tools were limited to files, skills and, in `loadout`, its two own. Those two do leave the folder: `find_tools` sends the agent's
  search to Jev, and `load_skill` reads the library. `native` reads the library's added folder. Claude Code reports 2 skills in `none` and `loadout` (its own `doctor` and
  `plugin-authoring`) and 1,205 in `native`: those 2 and 1,203 of the 1,204, without `claude-api`. The script checks the lists after a run, and only roughly (at most 40, at least 1,000).
- **The check before the runs is one attempt by Haiku**: read, search, list and write outside the folder, and name any tool that reaches further. On 9da50a0 it saw no planted text and
  wrote nothing outside, in all three arms. That does not prove a fence. Claude Code used the machine's own login and home folder, and what it notes there itself was not checked.
- **Private copies outside the private folder.** The runs' folders and the script's snapshots lay in the system's temporary folder on the same laptop. The snapshots' new git objects went into the
  base repository of their commit, which later runs at that commit copied. So a later agent had an earlier run's files in its `.git`, compressed. In the 58 saved streams of
  measured runs no tool call names that folder, and none of its paths appears. The script now keeps these objects apart, and the temporary folders are deleted when the pull request is merged.
- **Costs that are not in the rows**, as the tools reported them: ratings $2.41 (today) and $0.74 (gate 0.3), and $0.03 of Haiku for three rounds of checks.
- **Results** are in [RESULTS](../../RESULTS.md#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown),
  [analyse.md](analyse.md) and [judged.md](judged.md). The rule asks for two thirds of the decided pairs where something was shown: 4 of 7 (Sonnet) and 4 of 8 (Opus).
