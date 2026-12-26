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
