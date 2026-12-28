# Security

## Threat model

loadout treats installed skills as untrusted text. The boundaries are skill
file access, context passed to the host agent, requests to TypeSafe and access
to the MCP endpoint.

### Third-party skills

loadout imports and copies skills without executing their code
(`addSkills`, `addFromGitHub` in [library.ts](src/library.ts)). Manifest and
MCP skill-file reads use `readConfined`, which rejects absolute paths,
traversal, files resolving outside the skill folder and oversized files;
`readSkillFile` also rejects binary content.

For injected context and MCP file responses, `escapeSkillTags` prevents skill
text from opening or closing loadout's skill tags. `injectionBlock` frames
instructions as third-party reference material; `promptContext` similarly
frames skill metadata, and `loadSkill` marks file responses as third-party
([launch.ts](src/launch.ts), [hook.ts](src/hook.ts), [mcp.ts](src/mcp.ts)).
This framing does not guarantee that a host agent will resist prompt injection
or decline to execute a command suggested by a skill.

### Prompt hook

`runHook` reads the host's JSON from stdin. The plugins' running server
gets the same fields as arguments of its `route_prompt` tool, and both use `answerPrompt`
([prompt-hook.ts](src/prompt-hook.ts)). With Jev enabled and a key present,
`promptContext` routes what `routableText` leaves of a prompt, except short
follow-ups identified by `isFollowUp`. `route` sends that text, repository directory name,
top-level file names, dependency names and language extensions to TypeSafe,
alongside candidate skill names/descriptions and shortlisted instruction
excerpts. `askJev` makes two requests, or up to five with `maxCandidates` above 254, through `jevClient` to
`TYPESAFE_BASE_URL` if set, otherwise `https://api.typesafe.ai`, plus
`/v1/systemone`; a different `jev.baseUrl` in `config.json` is refused
(`jevBaseUrl`), so a config file alone cannot redirect the key
([cli.ts](src/cli.ts), [hook.ts](src/hook.ts), [route.ts](src/route.ts),
[repo.ts](src/repo.ts), [jev.ts](src/jev.ts), [config.ts](src/config.ts)).

Do not install the `UserPromptSubmit` hook, or remove its entry from your host
configuration, to avoid automatic per-prompt routing. Setting `router` to
`"lexical"` in loadout's config prevents Jev calls (`runHook`, `route`).
Hook state stores offered/injected/pointed skill IDs, not prompt text (`writeState`). A claimed prompt
leaves an empty file named by a SHA-256 of its session id, prompt id and text for about an
hour (`claimPrompt`).
`route_prompt` exists only on the plugins' stdio server, never over HTTP. It is marked as not
for the agent, and current hosts do not offer it ([versions checked](bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)). In a host that lists it anyway,
an agent that you allow to call it chooses the text sent to Jev, as with `find_tools`, and
also the local folder whose file and dependency names go with it, and can mark skills as
already listed for a session. Git lists that folder's files with `core.fsmonitor` and fetching off,
the two ways known to us for its `.git/config` to start a program there (`gitFiles`). The `core.fsmonitor` part was
checked with git 2.54.0 on Windows; older versions, which may read that setting differently, were not. On Windows a crafted `.git/config`
can still make git contact a server, with an `include.path` on a UNC share; any other git command in that folder does the same. It returns the same escaped, third-party-framed context.
The `SessionStart` hook only deletes the session's state file (`resetSession`);
it sends nothing.
The opt-in trial journal stores ids, skill names and numbers, never prompt text
([contents](docs/hook.md#trial-journal), [trial.ts](src/trial.ts)).

### Claude Code transcripts

`loadout audit --usage` is the only command that reads Claude Code's transcripts, which hold prompts and tool
outputs. `mcpUsage` ([mcp-usage.ts](src/mcp-usage.ts)) opens them through `openConfined`, so a link does not lead it
out of the `projects` folder. Claude's configuration folder may itself be a link, because people keep it elsewhere on
purpose, and it is resolved once, before the first read; `projects` and what is in it may not, and a hard-linked
transcript is skipped. Files are read line by line, skipping files over 1 GB and lines over 16 MB. The report holds
server names, counts, sizes and dates. A tool name that is not made of letters, digits, `_` and `-` is refused, and so is
a server's display name with a slash, a backslash, a line break or a control character; others are reduced to those characters.
Nothing is written or sent.

### HTTP MCP

`loadout mcp --http` defaults to `127.0.0.1:8787`. Loopback may run without a
token; a non-loopback `--host` or any `--allowed-host` requires `--token-file`.
When configured, `serveHttp` checks `Authorization: Bearer <token>` with
`timingSafeEqual`. The SDK's Host check is always enabled. It filters the
library to skills, exposing only `find_tools` and `load_skill`, with no MCP gateway
([cli.ts](src/cli.ts), [mcp.ts](src/mcp.ts)). Authorized clients can read
library skills and spend Jev credit through searches. The server uses plain
HTTP; remote access needs a trusted HTTPS tunnel or TLS terminator.

### Programs loadout starts

A library MCP server gets the credentials in its config and, without a `cwd` of its own, runs in the open project,
often a cloned one. What loadout does about programs in that project (`serverProgram` and `hostCommand` in
[launch.ts](src/launch.ts), `gitFiles` in [repo.ts](src/repo.ts), `addFromGitHub` in [library.ts](src/library.ts),
`onPath` in [doctor.ts](src/doctor.ts)):

- **Bare names on Windows**, which looks in the current folder before `PATH`. git starts in a folder outside the
  project. Library servers and launched hosts are resolved to files in absolute `PATH` folders. Batch files (`.cmd`,
  `.bat`), and library programs that no longer exist, go to `cmd.exe` in `%SystemRoot%\System32`, whatever `ComSpec` says.
  A server started as a batch file or through `cmd` finds no bare name in the current folder.
- **npx**, which otherwise prefers the project's own packages and reads its `.npmrc` (registry, Node options). This is
  prevented for two forms only: a `command` that is `npx`, by name or absolute path, and `cmd` with `/c` whose next
  argument is npx or starts with the word `npx`. Without an absolute `cwd`, npx then starts in Node's own folder, and the
  server moves to the project, or to its relative `cwd` there, when its Node starts
  ([server-cwd.cts](src/server-cwd.cts)), through npm's `node-options` setting. So a `node-options` in your own `.npmrc`
  does not reach such a server; put `NODE_OPTIONS` in the server's `env` instead. A server that is not a Node program, or
  whose config sets npm's `--node-options`, stays in Node's folder. An absolute `cwd` is used as it is, with that folder's
  packages and `.npmrc`. Tried with npm 11.13.0 on Windows and 12.0.2 on Linux.
- **uvx** needs no such step: uv 0.11.15 on Windows ignored the project's `uv.toml`, `pyproject.toml`, `.env`, `.venv`
  and `.python-version`. Other versions were not tried.

Not covered:

- npx in any other command line: another shell or wrapper, `cmd /k`, a quoted path or `&&` inside one `cmd` argument.
  Also `npm exec`, `pnpm dlx`, `yarn dlx`, `bunx` and `uv run`. loadout does not detect these. They run in the project
  and can use its packages and settings.
- A server whose `command` or relative arguments name a file in the project, or whose absolute `cwd` is a folder with its
  own packages. That is the configuration's choice, and npx then uses that folder's packages.
- The path of a script with a `#!` line, whose interpreter is looked up by name.
- `PATH` itself. An absolute entry inside a project is used, and on Linux and macOS so is a relative one for a library
  server's bare `command`.
- Programs a server starts, and files it reads, once it runs in the project.
- What the host starts. It finds `loadout` itself, for the hook and the MCP server, by its own lookup. `loadout claude`
  hands the selected servers to Claude Code in the session's `mcp.json`, which starts them itself, in the project, with
  none of the above. `loadout codex` has Codex start `loadout mcp-launch`, so the above applies. Gateway servers are
  started by loadout in both.

### Credentials

`resolveApiKey` reads `TYPESAFE_API_KEY` first, then the configured
`jev.apiKeyFile`; `jevClient` uses it as a bearer credential, sent only to
the URL `jevBaseUrl` returns ([config.ts](src/config.ts), [jev.ts](src/jev.ts)).

For Codex, library MCP env/header values stay in the library and the
`loadout mcp-launch <key>` relay process, absent from agent argv/environment,
session files and `--json`/dry-run output (`codexArgs`, `materialize`, `launch`
in [launch.ts](src/launch.ts), `launchMcp` in [relay.ts](src/relay.ts)). MCP
reports list only type, command, cwd, URL origin and env/header key names
(`reportJson` in [types.ts](src/types.ts)).

HTTP servers without headers or URL credentials keep native Codex `url`
entries for `codex mcp login` OAuth. Secrets in URL paths are not detected
and stay in native config (`codexArgs`); userinfo and query strings use the relay.
Loadout-generated relay transport and Jev diagnostics contain only fixed
facts: capability key, URL origin, HTTP status, errno or a fixed category;
never upstream or SDK text
(`diagnostic`, `relay` in [relay.ts](src/relay.ts), `jevClient`, `validateResponse`
in [jev.ts](src/jev.ts)).

An MCP server's own stderr passes through unchanged, including any credentials
it prints (`launchMcp` uses `StdioClientTransport` with inherited stderr).

## Out of scope

loadout does not sandbox the host agent or opted-in MCP server processes
(`launch`, `Gateway.connect`), protect against a compromised local account,
or control TypeSafe's data retention or a tunnel provider's security. Skills
must still be reviewed before use; framing and confined reads are limited
protections, not a trust decision.

A server echoing its credential in a tool result exposes it to the host:
`relay` deliberately forwards JSON-RPC payloads unchanged, as native Codex would.
Claude's session `mcp.json` contains server values; `materialize` writes it
0600 in a 0700 directory on POSIX ([launch.ts](src/launch.ts)). Windows ACLs
are inherited from the temp directory.

## Reporting

Report vulnerabilities through
[private vulnerability reporting](https://github.com/erik-hedstrom/loadout/security/advisories/new),
not in public issues. Include the affected version, reproduction steps and
impact, with credentials removed.
