# The prompt hook plugins

Each plugin carries a `UserPromptSubmit` hook that runs `loadout hook claude`
or `loadout hook codex`, and the [library search server](mcp.md) (`loadout
mcp`), which has the `load_skill` tool the hook's context points to. The hook
routes each substantive prompt and adds the skills predicted to fit as
context, so you keep starting your agent as usual. Both need `loadout` on PATH
and Node 22.12+. What was checked in which host: [hosts.md](hosts.md).

The server's tool definitions are a fixed part of every request; the hook's
context is not fixed, it varies with the prompt. The server's cost is in
[mcp.md](mcp.md#cost-and-privacy); the hook's per-prompt token cost on those
hosts, and the plugin's effect on Claude Code session start, are not measured
([RESULTS](../bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts)).

The hook cannot see which MCP servers its host has, so it always assumes
loadout's server: `loadout setup` prints both the hook and the server, and the
plugins carry both. Its context still names `load_skill` when the server
failed to start. On Codex the agent then has only the skill's folder, where the
host lets it read; in Claude Code it has no way to open a listed skill. A hook set up by hand without the server names a tool that is
not there.

## Claude Code

```bash
claude plugin marketplace add erik-hedstrom/loadout
claude plugin install loadout@loadout
```

You can also use `/plugin` inside a session.

Claude Code asks before it uses the plugin's tools, and its docs describe no
way for a plugin to approve them ([plugin docs](https://code.claude.com/docs/en/plugins/components#mcp-servers)).
To skip the prompt, add `mcp__plugin_loadout_loadout__find_tools` and
`mcp__plugin_loadout_loadout__load_skill` to `permissions.allow` in your
settings ([permission rules](https://code.claude.com/docs/en/permissions#mcp));
`loadout setup claude-code` prints them. The Codex plugin approves them itself.
`find_tools` sends the agent's goal and keywords to Jev, and `load_skill`
reads a skill from your library, so those two rules approve exactly that
([privacy](#privacy)).

**Updating from an earlier install.** The plugin used to carry only the hook.
Now it also adds the server's tools to every request (158 input tokens in
B12's measurement, which added the server from a config; through the plugin:
not measured) and a first-use approval prompt. If you ran `claude mcp add` for
loadout before, remove that server or its tools are attached twice, with the allow
rules covering only one set:

```bash
claude mcp remove loadout --scope user
```

`loadout doctor` flags the pair.

**Every update: loadout first, then the plugin.** They are installed apart. A plugin
newer than loadout gives a [hook error on every prompt](#two-handlers-per-prompt). End your sessions first:
on Windows, a running server can hold files that `npm ci` replaces. In the loadout checkout:

```bash
git pull && npm ci && npm run build
claude plugin update loadout@loadout
```

Then start new sessions. The plugin has no version, so Claude Code takes the commit
as its version ([versions](https://code.claude.com/docs/en/plugins/loading#versions-and-updates)).

**If the server does not start.** The hook is `loadout hook claude` and the
server is `loadout mcp`. The host looks `loadout` up, so its rules decide, not
[loadout's](../SECURITY.md#programs-loadout-starts); it must be on PATH. Off PATH,
neither runs: `/mcp` and `claude mcp list` show `loadout mcp ... Failed to
connect`, and the hook adds nothing. If only the server fails, the command still
adds the hook's context and names `load_skill`, which is then not there. On
native Windows the `loadout` that `npm link` installs (an npm `.cmd` shim)
started it: `claude mcp list` showed `plugin:loadout:loadout ... Connected`
(Claude Code 2.1.308, 2026-11-01). The plugin's effect on session start time
is not measured.

For loadout running in WSL behind Windows Claude Code, use `loadout setup
claude-code --windows` and merge its settings.json hook snippet into
`~/.claude/settings.json` instead, then run the `claude mcp add` command in
the same output. The plugin's fixed commands cannot carry the required
`wsl.exe` wrapper.

## Codex CLI

```bash
codex plugin marketplace add erik-hedstrom/loadout
codex plugin add loadout-codex@loadout
```

Then trust its three hooks with `/hooks` in Codex. The `loadout-codex` plugin also
attaches the [library search](mcp.md). For loadout in WSL behind Windows
Codex, merge the TOML from `loadout setup codex --windows` into Codex's
config instead: it carries the `wsl.exe` wrapper for the hook and the search
server, which the plugin's fixed commands cannot.

Codex runs a new or changed hook only after you trust it
([hooks](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)). The
plugin has three: two for `UserPromptSubmit` ([why](#two-handlers-per-prompt)) and one for
`SessionStart`. After an update that adds one, open `/hooks` again. Without the
`SessionStart` hook, routing works but
[skills are not added again](#when-a-skill-is-added-again). `loadout doctor`
checks the trust of the `loadout hook codex` command on `UserPromptSubmit` only.

To update, run `git pull && npm ci && npm run build` in the loadout checkout, then `codex plugin marketplace upgrade
loadout`. Codex 0.179.0 also refreshes marketplaces by itself when it starts
([source](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core-plugins/src/manager.rs)), so the
plugin can get ahead of loadout; then the command answers.

What the hook adds, and when: [DESIGN.md](../DESIGN.md#prompt-hook).

When Jev fails, the keyword fallback is reported on stderr. For two causes the
hook also tells you once per session ([exceptions](library.md#configuration)): no key, and a
Jev version that TypeSafe rejects. `loadout doctor`
shows the fix. Neither plugin changes the agent's model tier.

## When a skill is too long

Both hosts give the model a preview instead of long hook context: Claude Code
[over 10,000 characters](https://code.claude.com/docs/en/hooks), Codex
[over about 2,500 tokens](https://learn.chatgpt.com/docs/hooks#large-hook-output),
which it counts as [UTF-8 bytes divided by 4](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/utils/string/src/truncate.rs).
The hook keeps each prompt's context within 10,000 bytes, which covers both. A named skill or clear winner that does not fit whole is not
injected. The context tells the agent to load it with `load_skill`, once per
session, or on every prompt that names it with `/`, `@` or `$`. If it was only
crowded out by another skill, a later prompt can still inject it. A list that is
too long by itself loses its folders first (Codex; in Claude Code it names none),
then its least relevant skills. The folders also go when a skill fits only without them.

[Checked live in Claude Code](../bench/RESULTS.md#d29-2026-12-24-injected-skills-stay-within-the-hosts-hook-cap):
a context of exactly 10,000 characters arrived whole, and both models tested
loaded the skill they were pointed to. Not run live in Codex.

## Notices are not routed

A prompt event need not come from a person. A finished background agent or
command and a message from a subagent arrive the same way, and so do T3 Code's
reports, whose form is taken from transcripts and T3 Code's source, not from a hook
([forms and counts](../bench/RESULTS.md#d34-2026-12-27-most-prompt-events-in-one-users-agent-sessions-are-notices)).
Before it routes, the hook:

- removes closed `<system-reminder>`, `<task-notification>` and
  `<agent-message>` blocks in front, which Claude Code writes, and T3 Code's
  line saying that another agent sent the message. What remains is routed;
- adds nothing when nothing remains, or when it is one of T3 Code's reports: a
  delegated task's result or a watched pull request. "Continue where
  you left off." alone, which T3 Code sends to resume a session, adds nothing
  either, whoever wrote it.

Claude Code writes a block's tags alone on a line. Only such tags count, and the last end tag ends the block, so a report
that quotes these tags is removed whole, unless it quotes an end tag alone on a line and then a whole block: that one is
cut at the end tag, and the rest is routed. Words of yours after a block are cut if they hold the same end tag alone on a
line. T3 Code's reports are recognised by their whole first line. A sentence of yours that only begins like one is
routed, and so is T3 Code's note about a restart, because your next message can follow it.

A skill named only inside such a block is not added. After one, a
[manual-only skill](library.md#manual-only-skills) stays closed: its command must
lead the prompt as it was sent.

These wordings belong to other programs. One that changes, or a block without its
end, is routed like any prompt. T3 Code's reports have no end mark, so a message
of your own that starts with a pasted one gets no skills.

## Two handlers per prompt

Each plugin's `loadout mcp` server is already running, so the host asks it to route each
prompt, through an `mcp_tool` hook on its `route_prompt` tool
([Claude Code](https://code.claude.com/docs/en/hooks#mcp-tool-hook-fields),
[Codex](https://learn.chatgpt.com/docs/hooks#mcp-tool-hooks)). At the same time the host starts
`loadout hook claude` or `loadout hook codex`, which answers when the server does not. The
first of the two to claim a prompt routes it and the other adds nothing, so a prompt is
routed, recorded and paid for once. The host waits for both. Both read your config, key
and library again for every prompt.

- **The command answers** when the server failed to start, crashed, is still starting, or
  belongs to a loadout without this tool. Claude Code then reports a hook error on every
  prompt: `Tool route_prompt not found` means loadout is older than the plugin, so pull and build it, then start a new session;
  `not connected` means the server is down, so see `/mcp`. How the error looks in an interactive session was not checked.
  A server that dies while it routes a prompt has already claimed it, so that one prompt gets nothing.
  The command also answers, without any error, while the server [loads the embedding model](#latency).
- **The agent does not see the tool** in current hosts, so it adds no tokens. Some older Claude Code
  versions list it ([which](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)). There the agent could call it, with your
  approval, which would spend one routing and mark skills as already listed.
- **The same text sent twice in one turn counts as one prompt.** Both hosts' ids name the turn: Claude Code 2.1.358
  gave a prompt sent while the agent worked the running prompt's id, and Codex's own test expects one `turn_id` for three
  prompts ([RESULTS](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)). Nothing
  loadout receives tells the second sending from the second handler, so it adds nothing and is not in the trial journal.
  What the first sending added is normally still in the turn. You lose something when the first one failed, when a
  compaction came in between, or when the second would have injected a skill you name with `/`, `@` or `$`
  again, or one the first only pointed to. Changed text, or a new turn, is routed. The limit can last as long as the turn.
- **Older hosts:** Claude Code before 2.1.118 has no such hooks, and runs the command alone.
- **Codex** runs the server's hook only once you trust it. Until then the command answers.

A setup from `loadout setup ... --windows` has the command alone.
Checked in headless sessions on 2026-12-24
([RESULTS](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)).

## When a skill is added again

The hook lists a skill once per session and injects its instructions once.
Exceptions:

- **You name it with `/`, `@` or `$`:** its instructions are injected on that
  prompt, every time, or pointed to if they are [too long](#when-a-skill-is-too-long).
  A name in prose is not repeated.
- **After a compaction:** every skill can be listed and injected again. Claude
  Code [summarizes context that hooks added](https://code.claude.com/docs/en/context-window#what-survives-compaction)
  with the rest of the conversation, so the instructions may be gone. The
  plugins run the same command on `SessionStart` with the source `compact`,
  which both hosts document
  ([Claude Code](https://code.claude.com/docs/en/hooks#sessionstart),
  [Codex](https://learn.chatgpt.com/docs/hooks#sessionstart)). It deletes the
  session's state files (live's and [shadow's](#trial-journal)), prints nothing and calls no API. A subagent's
  compaction resets nothing (in Claude Code from 2.1.323; before that, it cannot
  be told apart). Not yet run in a live session of either host.
- **In a new session,** which is also what `/clear` starts, and a fork in Claude
  Code, although a fork keeps the conversation.

Resuming resets nothing, because the conversation is still there. Rewinding
past a prompt is not covered: skills added there still count as added, and only
naming one with `/`, `@` or `$` brings it back.

If you merged the hook from `loadout setup` by hand, print it again and add the
`SessionStart` part.

## Latency

Each routed prompt waits before the agent starts. Through the Claude Code plugin on
2026-12-24 the wait was a median 0.64 s after a session's first prompt (p95 0.89 s), against
1.49 s (1.86 s) when only a new process answered. The first prompt took 0.85 s when it came six
seconds after the start, against 1.52 s
([RESULTS](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)).
One Windows laptop, 1,204 skills, real Jev, whose two requests are most of what is left.

On Windows a new process can need many seconds to load the embedding model, so there the command picks the skills to ask
Jev about by keywords alone, which misses a few ([D31](../bench/RESULTS.md#d31-2026-12-27-on-windows-a-new-hook-process-no-longer-loads-the-embedding-model)). The server
uses both, and loads the model in the background when the session starts. Until it is ready the server leaves prompts to the command, so none waits for it: on
one Windows laptop, where loading takes several seconds, a prompt sent meanwhile took a median 0.24 s instead of 5.1 s, without Jev's own time
([D36](../bench/RESULTS.md#d36-2026-12-28-the-server-keeps-answering-while-it-loads-the-embedding-model)). If the model cannot be loaded, the server ranks by keywords and tries again with each prompt.

The command on its own, as WSL setups run it: on 2026-10-12,
`loadout hook claude` as a new process took a median 1.5 s with the library
scan cache and 1.8 s without it; how much of that gap is the scan: not shown
([RESULTS](../bench/RESULTS.md#routed-prompts-with-the-library-scan-cache-d11-2026-10-12)).
One WSL machine, the 1,262-skill library, 20 dev prompts per build, real Jev.
Other machines and the Codex hook: not measured.

On Linux a new process still loads the model, since D36 in a thread of its own, which takes a little longer: a median 472 ms
instead of 394 for the whole command in WSL, with 300 made-up skills and an instant stand-in for Jev, so not comparable with the
figures above ([D36](../bench/RESULTS.md#d36-2026-12-28-the-server-keeps-answering-while-it-loads-the-embedding-model)).

## Privacy

These commands send text to TypeSafe's Jev API through loadout's router:
- the hook: the text of each prompt event, in every project, since the
  plugin is user-scoped. In Claude Code these events include scheduled tasks
  and `/loop` iterations and messages from other sessions and agents that are not
  [notices](#notices-are-not-routed), and pasted text arrives expanded
  ([UserPromptSubmit](https://code.claude.com/docs/en/hooks#userpromptsubmit)).
  Notices stay on the machine, and so do events under
  three words with no word starting with `/`, `@` or `$` ("yes", "go on");
- the [launcher](launcher.md) and `loadout route`: the task, once per
  command, `--dry-run` included;
- [`find_tools`](mcp.md): the agent's goal plus any keywords it passes.

The hook and `find_tools` skip Jev when no candidates remain, including
when the library is empty. The launcher and `loadout route` still ask for
a model tier. Each routing makes up to two Jev requests, or up to five with
`maxCandidates` above 254, and all carry:
- that text;
- the name, top-level file names, dependency names and language extensions
  of the folder the command runs in: the session's folder for the hook, the
  current folder for the launcher and `loadout route`, and wherever the host
  starts `loadout mcp` for `find_tools`, which can be your home folder.

The first (wide) request adds the names and descriptions of up to 200 candidates
(by default), drawn from skills (hook), skills and library MCP servers
(launcher, `loadout route`), or skills and gateway MCP servers (`find_tools`;
skills only over HTTP), with descriptions cut at 300 characters. With
`maxCandidates` above 254 (at most 800), more than 254 candidates go in several
requests of 200 at the same time, with descriptions cut at 120 characters after the first. For a
gateway server that `server_tools` has listed before, the request also carries
the remembered tool names and descriptions ([search](mcp.md)), cut to the same
length. The last (close) request sends up to 8 shortlisted candidates (by
default) with descriptions cut at 700 characters, and is the only one that adds
the opening of their `SKILL.md`.

A candidate's name normally goes as is. When candidates share a name, the
first keeps it and the duplicates are qualified by where they came from: a
GitHub `owner/repo`, or, for a skill added from a local folder, that folder's
absolute path, which can include your username. Without a recorded source,
they get their kind or a number (`#2`).

The launcher, `loadout route` and `find_tools` send a request again, once,
after a network error, a timeout, a 429 or a 5xx; the hook does not retry.

`loadout doctor` also makes one Jev call with fixed text, to check the key,
but only when Jev routing is on and a key is found.
The API destination and custom-home rules: [configuration](library.md#configuration).
Code-level detail: [SECURITY.md](../SECURITY.md#prompt-hook).

To keep prompts local, set `"router": "lexical"` in loadout's config. Or leave
the hook out. `loadout mcp --lexical` keeps local only what that server answers, its
prompt hook included; `loadout hook` follows the config.

## Trial journal

Off unless you set `"trial"` in loadout's config. `"shadow"` routes each prompt
and records the decision, but the agent gets nothing: no context, and `loadout mcp`
has no instructions and no tools it can see ([in current hosts](#two-handlers-per-prompt)). You still see the two once-per-session warnings, for a
missing key and a rejected Jev version, because either makes a trial worthless.
**Shadow mode still sends every routed prompt to Jev**, as [above](#privacy). `"live"`
works as today and records too. `"off"` stops only the recording: loadout stays active.
How to run a trial: [trial.md](trial.md).

Shadow remembers per session what live would have added, in `sessions/hook-shadow` in the
loadout home, so that it lists, injects and points to the same skills as live would. Like live's
state and the library scan cache, it holds skills' folder names as they are, credential-shaped ones too; the
replacement below covers the journal. A state file untouched for 7 days is removed when another session writes one.

The journal is `trial/journal.jsonl` in the loadout home, owner-only on Linux and
macOS (each write restores that), and never uploaded. A record holds:

- **a decision:** time, mode, host, the host's session and prompt ids (Codex: the turn's), the
  outcome, whether the running server answered, the time (that server's own, or the age of the process),
  whether Jev left part of the library unanswered, the need score, the three best skill keys with their fit, the keys it offered, injected and pointed to, whether you named a skill, Jev's model and
  cost;
- **an opened skill** (Claude Code, with the hook that `loadout trial hook` prints):
  time, mode, host, ids, the skill's name, whether it came from the library or the
  host, and the library skills of the same name;
- **your label:** time, the decision's id and one of five fixed words.

Times are when the record was written: for a prompt that is after routing, for an opened
skill after it opened. An id, model or skill name with the shape of a credential (the shapes redacted
before Jev) is stored as `[REDACTED ...]` with eight digits of its hash, so that equal ones still match.

It holds no prompt text, file names, skill text, error messages or tool arguments
other than the skill's name. Skill names, which in the library are folder names, still
hint at what you worked on, and the session ids lead to the host's own transcripts, so
treat the file as private. It stays until you [delete it](trial.md#delete).
