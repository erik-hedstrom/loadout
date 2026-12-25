# What works in which host

What loadout does in each host, and whether that was checked in a real host
session. "Untested" means loadout implements it (for most hosts,
`loadout setup <host>` prints the config), but nobody has run it in that host
yet.

| Host | Launch | Tier | Hook | Search | Gateway |
|---|---|---|---|---|---|
| Claude Code CLI | verified [1] | untested [2] | verified [3] | verified [4] | untested |
| Claude desktop app, Code tab | not supported | not supported | untested [5] | untested | untested |
| Claude Desktop (chat) | not supported | not supported | not supported | untested | untested |
| Codex CLI | verified [1] | untested [2] | verified [6] | verified [4, 7] | untested |
| Codex tab of the ChatGPT desktop app, T3 Code | not supported | not supported | untested [6] | untested | untested |
| Cursor | not supported | not supported | not supported | untested | untested |
| OpenCode | not supported | not supported | not supported | untested | untested |
| ChatGPT chat (developer mode) | not supported | not supported | not supported | untested [8] | not supported [8] |

The columns:
- **Launch:** `loadout claude` / `loadout codex` start the agent with the
  selection.
- **Tier:** the launcher sets the model for the chosen tier once per session.
  The hook and MCP tools keep the user's model.
- **Hook:** a prompt hook routes each substantive prompt and adds the skills
  predicted to fit as context.
- **Search:** `find_tools` and `load_skill` over MCP. `find_tools` covers
  the library's skills and its gateway servers.
- **Gateway:** `server_tools` and `call_server_tool`, for library servers
  marked `"gateway": true`. A server match from `find_tools` names these as
  the next call.

Notes:
1. Headless `claude -p` and `codex exec`, 2026-10-06: the selected skill was
   read, the selected MCP server's tool was called, and an injected skill was
   followed ([RESULTS](../bench/RESULTS.md#end-to-end-in-the-agents)).
2. The launch passes the tier's model (`--model`, `-m`). No recorded run
   shows a tier choice reaching the agent. Tier-choice quality is not evaluated
   ([RESULTS](../bench/RESULTS.md#threats-to-validity)).
3. The plugin, one `claude -p --plugin-dir` run, 2026-10-08
   ([RESULTS](../bench/RESULTS.md#the-hook-plugin-in-the-claude-code-cli-2026-10-08)).
   The [D2 README walk](loop/BACKLOG.md) followed the Quickstart, including
   marketplace install, once in a fresh WSL home on 2026-11-03 (Claude Code
   2.1.317, Haiku): the plugin's server connected, doctor passed, and in
   `claude -p` the hook injected `systematic-debugging`, which Claude opened
   with `load_skill`.
   The settings-file hook ran in 10 sessions on 2026-10-07
   ([RESULTS](../bench/RESULTS.md#do-agents-use-what-they-are-given)).
4. 10 headless sessions per host with the search server attached, 2026-10-06
   ([RESULTS](../bench/RESULTS.md#do-agents-use-what-they-are-given)).
   Claude Code's `loadout` plugin has declared the server since D13
   (`.mcp.json`; `claude plugin validate` passes). On native Windows,
   `claude mcp list` with the plugin installed into a throwaway Claude home and
   `loadout` from `npm link` showed `plugin:loadout:loadout ... Connected`, and
   `Failed to connect` with `loadout` off PATH (Claude Code 2.1.308,
   2026-11-01; no model call). D13 then measured 10 headless plugin sessions
   on Claude Code 2.1.316, Sonnet 5.5, WSL behind Windows: the plugin's server
   connected in all 10, and Claude made 3 successful `load_skill` calls.
   Interactive sessions are not measured
   ([RESULTS](../bench/RESULTS.md#the-plugin-with-its-mcp-server-d13-2026-11-03)).
5. The same plugin as the CLI. Erik's check is backlog D10.
6. `loadout setup codex` prints marketplace and plugin install commands for
   Codex CLI. The `loadout-codex` plugin carries `loadout hook codex` and
   `loadout mcp`. Offline installation in a throwaway `CODEX_HOME`,
   `plugin/read`, `hooks/list` and `codex mcp list` were checked with Codex
   0.160.1 on 2026-10-12. `hooks/list` reported the installed hook as
   `untrusted`: trust it with `/hooks` before routing prompts. In the
   [D2 README walk](loop/BACKLOG.md) on 2026-11-03 (Codex 0.163.0, fresh WSL
   home), `codex exec` ran the hook and injected skill text, then stopped at
   the model call because that home had no login. In C15 (2026-11-04, Codex
   0.163.0, `gpt-6-luna`, headless `codex exec`), the hook was attached with
   `-c hooks.UserPromptSubmit=…` and `--dangerously-bypass-hook-trust`; it ran
   once in every loadout run and added context in 6 of 20 primary runs
   ([RESULTS](../bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex)).
   On 2026-12-24 the installed plugin, including its handler for the running server, routed one prompt each
   in Codex 0.179.0 and 0.160.1 against a stand-in for the model
   ([RESULTS](../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)).
   The plugin-installed hook in a live model turn is untested. There is no
   tested setup path for the
   Codex tab of the ChatGPT desktop app or T3 Code yet: plugin support is
   untested, and setup no longer prints native TOML for these hosts.
7. The launcher attached the server with `-c mcp_servers.…` (2026-10-06,
   as in note 1). The plugin's search server was listed as enabled, without
   starting it.
   The token cost of the Codex plugin's search server in Codex is not
   measured.
   For WSL behind Windows Codex: [hook plugins](hook.md#codex-cli); that
   TOML path is untested in a host.
8. `loadout mcp --http`; see [library search over MCP](mcp.md#chatgpt-over-http).

Backlog D3 tests the desktop and IDE hosts by hand and updates this table.
