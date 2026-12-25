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
`promptContext` routes nonempty prompts except short follow-ups identified by
`isFollowUp`. `route` sends the trimmed prompt, repository directory name,
top-level file names, dependency names and language extensions to TypeSafe,
alongside candidate skill names/descriptions and shortlisted instruction
excerpts. `askJev` makes two requests through `jevClient` to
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
the two ways known to us for its `.git/config` to start a program there (`gitFiles`). On Windows a crafted `.git/config`
can still make git contact a server, with an `include.path` on a UNC share; any other git command in that folder does the same. It returns the same escaped, third-party-framed context.
The `SessionStart` hook only deletes the session's state file (`resetSession`);
it sends nothing.
The opt-in trial journal stores ids, skill names and numbers, never prompt text
([contents](docs/hook.md#trial-journal), [trial.ts](src/trial.ts)).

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

Windows looks for a bare program name in the current folder, often a cloned project, before `PATH`. loadout starts git from a folder outside the project, and resolves library MCP servers and launched hosts to files in absolute `PATH` folders (`gitFiles` in [repo.ts](src/repo.ts), `addFromGitHub` in [library.ts](src/library.ts), `serverProgram` in [launch.ts](src/launch.ts), `onPath` in [doctor.ts](src/doctor.ts)). Not covered: a library server whose `command` is a relative path, which runs from the open project as configured, or the path of a script with a `#!` line, whose interpreter is still looked up by name.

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
