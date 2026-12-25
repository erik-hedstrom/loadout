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
failed to start (the agent then has only the skill's folder, where the host
lets it read). A hook set up by hand without the server names a tool that is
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

`loadout doctor` flags the pair. Run `claude plugin update loadout@loadout`
for the new files; the plugin has no version, so Claude Code takes the commit
as its version ([versions](https://code.claude.com/docs/en/plugins/loading#versions-and-updates)).

**If the server does not start.** The hook is `loadout hook claude` and the
server is `loadout mcp`, so both run the `loadout` found on PATH. Off PATH,
neither runs: `/mcp` and `claude mcp list` show `loadout mcp ... Failed to
connect`, and the hook adds nothing. If only the server fails, the hook still
adds its context and names `load_skill`, which is then not there. On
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

Then trust both hooks with `/hooks` in Codex. The `loadout-codex` plugin also
attaches the [library search](mcp.md). For loadout in WSL behind Windows
Codex, merge the TOML from `loadout setup codex --windows` into Codex's
config instead: it carries the `wsl.exe` wrapper for the hook and the search
server, which the plugin's fixed commands cannot.

Codex runs a new or changed hook only after you trust it
([hooks](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)). The
plugin has two, for `UserPromptSubmit` and `SessionStart`: after an update that
adds one, open `/hooks` again. Without the second, routing works but
[skills are not added again](#when-a-skill-is-added-again). `loadout doctor`
checks the trust of the first only.

What the hook adds, and when: [DESIGN.md](../DESIGN.md#prompt-hook).

When Jev fails, the keyword fallback is reported on stderr. For two causes the
hook also tells you once per session: no key, and a
[Jev version](library.md#configuration) that TypeSafe rejects. `loadout doctor`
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
too long by itself loses its folders first, then its least relevant skills. The
folders also go when a skill fits only without them.

[Checked live in Claude Code](../bench/RESULTS.md#d29-2026-12-24-injected-skills-stay-within-the-hosts-hook-cap):
a context of exactly 10,000 characters arrived whole, and both models tested
loaded the skill they were pointed to. Not run live in Codex.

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
  session's state file, prints nothing and calls no API. A subagent's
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

Each routed prompt waits before the agent starts. On 2026-10-12,
`loadout hook claude` as a new process took a median 1.5 s with the library
scan cache and 1.8 s without it; how much of that gap is the scan: not shown
([RESULTS](../bench/RESULTS.md#routed-prompts-with-the-library-scan-cache-d11-2026-10-12)).
One WSL machine, the 1,262-skill library, 20 dev prompts per build, real Jev.
Other machines and the Codex hook: not measured.

## Privacy

These commands send text to TypeSafe's Jev API through loadout's router:
- the hook: the text of each prompt event, in every project, since the
  plugin is user-scoped. In Claude Code these events include scheduled tasks
  and `/loop` iterations, background subagents reporting back and messages
  from other sessions, and pasted text arrives expanded
  ([UserPromptSubmit](https://code.claude.com/docs/en/hooks#userpromptsubmit)).
  Events under three words with no word starting with `/`, `@` or `$`
  ("yes", "go on") are skipped;
- the [launcher](launcher.md) and `loadout route`: the task, once per
  command, `--dry-run` included;
- [`find_tools`](mcp.md): the agent's goal plus any keywords it passes.

The hook and `find_tools` skip Jev when no candidates remain, including
when the library is empty. The launcher and `loadout route` still ask for
a model tier. Each routing makes up to two Jev requests, and both carry:
- that text;
- the name, top-level file names, dependency names and language extensions
  of the folder the command runs in: the session's folder for the hook, the
  current folder for the launcher and `loadout route`, and wherever the host
  starts `loadout mcp` for `find_tools`, which can be your home folder.

The first (wide) request adds the names and descriptions of up to 200
candidates (by default), drawn from skills (hook), skills and library MCP
servers (launcher, `loadout route`), or skills and gateway MCP servers
(`find_tools`; skills only over HTTP), with descriptions cut at 300
characters. For a gateway server that `server_tools` has listed before, the
request also carries the remembered tool names and descriptions
([search](mcp.md)), cut to the same length. The second (close) request sends up to 8 shortlisted candidates
(by default) with descriptions cut at 700 characters, and is the only one that
adds the opening of their `SKILL.md`.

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
the hook out.

## Trial journal

Off unless you set `"trial"` in loadout's config. `"shadow"` routes each prompt
and records the decision, but the agent gets nothing: no context, and `loadout mcp`
has no tools and no instructions. You still see the two once-per-session warnings, for a
missing key and a rejected Jev version, because either makes a trial worthless.
**Shadow mode still sends every routed prompt to Jev**, as [above](#privacy). `"live"`
works as today and records too. `"off"` stops only the recording: loadout stays active.
How to run a trial: [trial.md](trial.md).

The journal is `trial/journal.jsonl` in the loadout home, owner-only on Linux and
macOS, and never uploaded. A record holds:

- **a decision:** time, mode, host, the host's session and prompt ids, the
  outcome, the hook's time, the need score, the three best skill keys with their
  fit, the keys it offered, injected and pointed to, whether you named a skill, Jev's model and
  cost;
- **an opened skill** (Claude Code, with the hook that `loadout trial hook` prints):
  time, mode, host, ids, the skill's name, whether it came from the library or the
  host, and the library skills of the same name;
- **your label:** time, the decision's id and one of five fixed words.

It holds no prompt text, file names, skill text, error messages or tool arguments
other than the skill's name. Skill names, which in the library are folder names, still
hint at what you worked on, and the session ids lead to the host's own transcripts, so
treat the file as private. It stays until you [delete it](trial.md#delete).
