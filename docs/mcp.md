# Library search over MCP

`loadout mcp` serves the library as an MCP server, so an agent can look for
know-how when the work drifts away from what the session started with:

- `find_tools(goal, keywords?)`: a handful of skills, and gateway MCP
  servers, predicted to fit, with their fit; "nothing fits" when nothing
  does. A server match says it is an MCP server (with its tool count once
  `server_tools` has listed it) and gives the next call. Skills you
  [name](#named-skills) come before others when there are too many. Jev ranks them;
  without a key, with `--lexical` or when Jev fails, keyword ranking does
  ([what counts as a match](#keyword-ranking)).
  It was called `find_skills` before D15 ([DESIGN](../DESIGN.md#search-server-loadout-mcp));
- `load_skill(skill, file?)`: the skill's instructions as attributed
  third-party reference material (past 40,000 characters, cut with a pointer
  to the file), or one of its text files up to 256 KB, not a symlink (so
  hosts without file access, like Claude Desktop, can still use scripts and
  references);
- `server_tools` / `call_server_tool`: a gateway to the library's MCP
  servers marked `"gateway": true` ([library](library.md#mcp-servers)),
  registered only when there are some. loadout leaves `call_server_tool`
  unapproved, so a call prompts with the server, tool and arguments, unless
  the host already has a rule allowing it. A gateway server is not configured
  in the host, so its tool definitions are not in the host's context.
  `server_tools` starts it on first use and then remembers its tool names and
  descriptions under `~/.loadout/index/mcp-tools/`, so later searches match a
  goal against them too. A server is never started just to be searched, and a
  long tool list shows argument names instead of full schemas (`server_tools`
  with `tool` returns one in full).

[Manual-only skills](library.md#manual-only-skills) never appear in
`find_tools`, even when the goal or keywords contain a command.
`load_skill` accepts their exact, case-sensitive library folder key for
both the manifest and supporting files. A declared name works only when
it is itself the key. An agent can supply that key without a user command.

## Named skills

`find_tools` returns a skill the search names whatever its fit, unless it is
manual-only:
- `keywords` holds its name or library key, in any case and with or without a
  leading `/`, `@` or `$`, or the goal is nothing else;
- the goal or `keywords` names it as a prompt would: `/pdf`, "the pdf skill",
  or a name of several parts such as `ledger-close` as written. "Do not use
  /pdf" does not count.

The result marks it `named`, and `not rated` if Jev did not compare it. A search
returns at most five matches, and named skills get those places first; Jev's
results are still listed in Jev's order, its closest choice first. If several skills share a name, the best rated one
counts as named, or the one whose key it is. The others, and MCP servers, need
to fit.

## Embedding index

While the embedding index is still loading, a search waits up to three seconds
for it, then ranks on keywords alone. It does not wait when the library fits on
Jev's shortlist (8 by default), since the index cannot change what is compared.
Searches after one that waited in vain do not wait for that load again.

## Keyword ranking

Without Jev, `find_tools` matches the words of the goal and `keywords`
against the name and description of each skill and server, and against a
server's remembered tool text. It ignores common words such as "use", and
drops matches that score under half of the best one. Words match exactly
(`component` does not find `components`). [Named skills](#named-skills) come
first, whatever their score.

The repository's name, files, dependencies and languages never make a match.
They order the matches after the strongest one, and so decide which are left
out when there are more than the limit (three skills and two servers by
default). So "diagnose rendering in this project" does not find a skill
described as "Build React components" because the project uses React: the
goal or `keywords` must share a word with it, such as `react`, or
[name it](#named-skills).
A vague goal can also match by coincidence, as "file" does in "find out why
this file renders slowly" and "File tax forms".

## Cost and privacy

The tool definitions cost input tokens, and both plugins attach this server,
so they pay it: 158 per request in Claude Code 2.1.308 with its default tool
search and default tools (the server added from a config, Haiku, the first
request of a fresh session; with the plugin installed: not measured). The
figure covers `find_tools` and `load_skill`; a library with gateway servers
registers two more tools, `server_tools` and `call_server_tool`, which are not
measured. A native listing of 50 skills with real
names and descriptions cost 8,049, measured with the built-in tools removed, so
the two are not a matched comparison. Both were single requests of fresh
sessions
([B12](../bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts)); whole sessions and Codex are not
measured. In the headless runs, agents searched
on their own mainly for tasks that felt unfamiliar
([RESULTS](../bench/RESULTS.md#do-agents-use-what-they-are-given)). See
[routing and search roles](../DESIGN.md#search-server-loadout-mcp).

Privacy: [what `find_tools` sends to TypeSafe](hook.md#privacy).

## Setup

`loadout setup <host>` prints the config for this machine. It never edits
files.

| Host | How |
|---|---|
| Claude Code | the `loadout` plugin attaches it (`loadout setup claude-code`); WSL behind Windows Claude Code: a `claude mcp add` command in the same output |
| Codex CLI | the `loadout-codex` plugin attaches it (`loadout setup codex`); WSL behind Windows Codex: [hook plugins](hook.md#codex-cli) |
| Codex tab of the ChatGPT desktop app, T3 Code | no setup path yet ([hosts](hosts.md)) |
| Claude Desktop | `loadout setup claude-desktop` |
| Cursor | `loadout setup cursor` |
| OpenCode | `loadout setup opencode` |
| ChatGPT chat (developer mode) | `loadout mcp --http` behind an HTTPS tunnel (below) |

Which of these have been checked in a real session: [hosts.md](hosts.md).

Under WSL, Windows apps reach the server through `wsl.exe` and get Windows
paths. Keep the TypeSafe key in the config's `jev.apiKeyFile` (environment
variables do not cross from a Windows app into WSL).

## WSL startup

Under WSL, install loadout on the Linux filesystem (under `~`), not in a
checkout on `/mnt/c`. From `/mnt/c`, Node loads loadout's many module files
over the slow Windows file share, and `loadout mcp` took 5.9–7.0 s to answer
instead of 0.4–0.8 s ([one machine](../bench/RESULTS.md#mcp-start-up-under-wsl-d17-2026-10-15)).
Codex leaves out an optional MCP server that is not ready about 1 s after
start, and adds its tools mid-session. The TOML from
[WSL setup](hook.md#codex-cli) sets `required = true`, so Codex waits for search before the first
request, and will not start a session if loadout fails to start (from Codex
0.160.1's source; not yet run in a live session). The plugin does not set
it, because users cannot turn it off for a plugin's server. To make Codex
wait for the plugin's server too, set `mcp_optional_startup_grace_ms = 0` at
the top of `~/.codex/config.toml`; Codex then waits for every optional MCP
server, up to its start-up timeout.

## ChatGPT, over HTTP

ChatGPT only connects to remote HTTPS MCP servers. `loadout mcp --http`
serves the same search, skills only, on `http://127.0.0.1:8787/mcp`. Its
token, Host and gateway safeguards: [SECURITY.md](../SECURITY.md#http-mcp).

```bash
(umask 077; openssl rand -hex 32 > ~/.loadout/mcp-token)   # or any path only you can read
loadout mcp --http --token-file ~/.loadout/mcp-token --allowed-host <your-tunnel-domain>
```

Put OpenAI's Secure MCP Tunnel, or another HTTPS tunnel, in front of it.
Pass the tunnel's domain as `--allowed-host`, then add the tunnel URL as a
connector in ChatGPT's developer mode.
