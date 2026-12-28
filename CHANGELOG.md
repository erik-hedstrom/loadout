# Changelog

## Unreleased

### Added

- An opt-in [trial journal](docs/hook.md#trial-journal), off by default. `"trial": "shadow"` records what the hook would add and adds nothing; `"live"` records what it adds. `loadout trial` summarises it, and `loadout trial label` asks you to judge decisions drawn at random.
- `loadout audit --usage` counts which MCP servers Claude Code connected and called, from its local transcripts of the current project (`--all`: of every project), and says how to turn the unused ones off ([what it reads and prints](docs/library.md#servers-you-never-call)). It only reads.
- `maxCandidates` can go up to 800 instead of 254. Above 254 Jev is asked in several requests of 200 skills, sent at the same time, with shorter descriptions after the first. The default stays 200.

### Changed

- The plugins' running server now routes each prompt, so a prompt no longer waits for a new process: a median 0.64 s instead of 1.49 s in Claude Code on one Windows laptop ([D27](bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)). `loadout hook` still starts for every prompt and answers when the server cannot ([details](docs/hook.md#two-handlers-per-prompt)). Update loadout first, then the plugin ([how](docs/hook.md#claude-code)). Codex users must trust the new hook in `/hooks`.
- The prompt hook no longer routes [notices](docs/hook.md#notices-are-not-routed): finished background agents and commands, messages from subagents, and T3 Code's reports. They get no skills and cost no Jev tokens. Words of yours after such a block are routed without it.
- In Claude Code the hook's list of skills shows the exact `load_skill` call and no longer names the skills' folders. Claude Code guards reads outside the project. In trials, where nobody could approve them, every attempt to open a skill from its folder was refused, and three times the agent then gave up on a skill rated helpful ([C24](bench/RESULTS.md#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown)). Codex's text is unchanged. If you allowed the folder but not the tool, [allow `load_skill`](docs/hook.md#claude-code).
- The default Jev model is the version `jev-1.13.0`, not the alias `jev-latest`, so the version you run is the one loadout was measured with ([C17](bench/RESULTS.md#c17-results-2026-12-24-1160-loads-fewer-useful-skills-so-loadout-pins-1130)). A `jev.model` in your config still wins.
- When TypeSafe rejects the configured Jev version, the hook tells you once per session and `loadout doctor` names the setting to change.
- [Manual-only skills](docs/library.md#manual-only-skills) require a unique leading command in the hook or launcher. Search omits them. Direct MCP reads require their exact library key.
- The hook and `find_tools` skip Jev when there are no eligible candidates. The launcher still requests a tier.
- Without Jev, `find_tools` no longer returns a match for the repository alone: the goal or keywords must match it or name it ([rule](docs/mcp.md#keyword-ranking)).
- `find_tools` waits for an embedding index that is still loading only when the index can change which skills are compared: when the library is larger than the shortlist (8 by default). Embedding the goal can still take up to three seconds ([#91](https://github.com/erik-hedstrom/loadout/pull/91)).
- `find_tools` returns a skill that the goal or a keyword names whatever its fit, within its limit of five, and no longer reads its own "Keywords:" label as one of the agent's words ([rule](docs/mcp.md#named-skills)).
- A `disable-model-invocation: true` in a `SKILL.md` header that is malformed, for example without a proper closing line, now keeps the skill [manual-only](docs/library.md#manual-only-skills).
- The prompt hook injects a skill named with `/`, `@` or `$` on every such prompt, and can add every skill again after a compaction, through a new `SessionStart` hook ([details](docs/hook.md#when-a-skill-is-added-again)). Codex users must trust the new hook in `/hooks`.
- [Adoption](docs/library.md#adoption) skips new restricted copies across overlapping host inventories and refreshes existing copies after native hiding.
- The Claude Code plugin also declares the `loadout mcp` server so the hook can point to `load_skill`. [D13](bench/RESULTS.md#the-plugin-with-its-mcp-server-d13-2026-11-03) checked ten headless sessions on Claude Code 2.1.316. Interactive use and the plugin's token cost remain unmeasured. If you already added the server with `claude mcp add`, `loadout doctor` flags the duplicate.

### Fixed

- On Windows, `loadout hook` no longer loads the embedding model, which held up a session's first prompt for 7 to 12 seconds on one laptop, and could end in no skills at all. It ranks by keywords there, which misses a few skills. The plugins' running server still uses both ([D31](bench/RESULTS.md#d31-2026-12-27-on-windows-a-new-hook-process-no-longer-loads-the-embedding-model)).
- `loadout mcp` keeps answering while it loads the embedding model, now in a thread of its own. On one Windows laptop a prompt sent meanwhile waited 5.1 seconds, and so did `load_skill`; now the prompt takes 0.24 seconds without Jev's time, because `loadout hook` answers until the model is ready. On Linux, where a new `loadout hook` process still loads the model, it takes about 0.08 seconds longer ([D36](bench/RESULTS.md#d36-2026-12-28-the-server-keeps-answering-while-it-loads-the-embedding-model)).
- The [trial journal](docs/hook.md#trial-journal): shadow mode now records what live would have added over the whole session, compactions included. No stored field can hold a credential-shaped string, `helped` and `noise` are refused where nothing surfaced, Codex's turn id is stored, and the file is made owner-only again on Linux and macOS. Delete a journal from an earlier build before a trial.
- `loadout mcp --lexical` no longer sends prompts to Jev through the plugin's prompt hook, and a library without a skill to route no longer loads the embedding model for that hook.

### Security

- A PEM, OpenSSH or PGP private key pasted into a prompt or a search no longer reaches TypeSafe. Earlier builds replaced at most its BEGIN line and sent the key itself. Now everything from that line through the END line goes, or through the end of the text when there is no END line. A key without its BEGIN line, and PuTTY and SSH2 key files, are still not recognised. If you sent one to an earlier build, replace the key.
- A skill folder that is replaced by a link after the scan is no longer read by `load_skill` or copied by the launcher and `audit --adopt`, and on Windows no longer contacted. Provenance files and skills being added are read the same confined way, so a link swapped in meanwhile cannot redirect them ([details](docs/library.md#skills)).
- On Windows, loadout no longer looks in the open project for a program it starts by a bare name (for example `git`): git, a library MCP server or a launched host. A library server's bare `command` must now be on `PATH` as a `.com`, `.exe`, `.bat` or `.cmd`; its `cwd` is not searched. A server started through a batch file such as `npx.cmd`, or through `cmd /c`, runs with `NoDefaultCurrentDirectoryInExePath=1`, so `cmd.exe` finds no bare program name in that server's current folder. loadout always uses the system's own `cmd.exe`, also when `ComSpec` is not set. `loadout claude|codex` ignores relative and empty `PATH` entries on every platform. [What is not covered](SECURITY.md#programs-loadout-starts).
- A library MCP server whose command is `npx` or `cmd /c npx`, started through the gateway or `loadout codex`, no longer takes its package from the open project or reads the project's `.npmrc`. [Other command lines](SECURITY.md#programs-loadout-starts) are not covered, and `loadout claude` hands servers to Claude Code, which this does not change. A Node server still works in the project folder, or its relative `cwd` there; any other program stays in Node's own folder, and a `node-options` in your own `.npmrc` no longer reaches the server: use `NODE_OPTIONS` in its `env`. An absolute `cwd` gives the server that folder, its packages and its `.npmrc` instead.
- The gateway starts a library MCP server in its configured `cwd`, which it used to ignore.

## 0.1.0

### Added

- npm package `@erik-hedstrom/loadout`, which installs the `loadout` command and ships `dist/`, LICENSE, NOTICE and README only; the plugins install from the repository's marketplace, not from npm ([package.json](https://github.com/erik-hedstrom/loadout/blob/main/package.json), [release workflow](https://github.com/erik-hedstrom/loadout/blob/main/.github/workflows/release.yml), [releasing](https://github.com/erik-hedstrom/loadout/blob/main/CONTRIBUTING.md#releasing)).
- `loadout init`, a setup wizard with starter packs; it never edits host configs ([#30](https://github.com/erik-hedstrom/loadout/pull/30)).
- `loadout audit --adopt` prints paste-ready snippets that hide the adopted skills' native listings in Claude Code and Codex; it edits no host config ([#66](https://github.com/erik-hedstrom/loadout/pull/66)).
- `--isolate` for `loadout claude|codex` keeps your own MCP servers out of one launch; its flags were checked against the hosts' documentation, with no live run ([#32](https://github.com/erik-hedstrom/loadout/pull/32)).
- The prompt hook warns once per session when it runs without a TypeSafe key ([#27](https://github.com/erik-hedstrom/loadout/pull/27)).
- The config option `"skillFolders": false` makes the hook and `load_skill` offer `load_skill` only, with no skill folder ([#54](https://github.com/erik-hedstrom/loadout/pull/54)).
- Jev-routed selection: skills, MCP servers and model tier per session that
  `loadout claude` or `loadout codex` launches (`loadout route` prints the same
  decision without launching), skills per prompt except short follow-ups (a
  prompt hook for Claude Code and Codex, with [host-specific verification](docs/hosts.md)),
  skill search and loading (`loadout mcp`; over HTTP too, skills only, with a
  token required beyond localhost) plus an opt-in gateway to library MCP
  servers over stdio, `loadout setup <host>` config printing, and
  `loadout list --sources`. These came in direct commits before PRs were used.
- `loadout audit`: an inventory estimate of your installed skill listings, before host caps; `--adopt` copies the skills it finds into the library ([#3](https://github.com/erik-hedstrom/loadout/pull/3)).
- `loadout doctor`, a read-only setup check ([#20](https://github.com/erik-hedstrom/loadout/pull/20)).
- Claude Code plugin with the prompt hook ([#9](https://github.com/erik-hedstrom/loadout/pull/9)) and a Codex plugin carrying the hook and search server (install checked offline; the hook needs /hooks trust; a live run is pending under D2) ([#23](https://github.com/erik-hedstrom/loadout/pull/23)).
- MCP discovery: `find_tools` (renamed from `find_skills`) also matches gateway servers by the tool names and descriptions `server_tools` remembers; search never starts a server. `server_tools` output is bounded, with argument names and then bare names once it passes 12,000 characters ([#39](https://github.com/erik-hedstrom/loadout/pull/39)).
- Host capability matrix ([#18](https://github.com/erik-hedstrom/loadout/pull/18)) and host-neutral session skills ([#21](https://github.com/erik-hedstrom/loadout/pull/21)).
- Judge backends for Claude and offline files, and a Codex backend that refuses to run while the Codex CLI keeps its exec tools on, as codex-cli 0.160.1 does (backlog E12) ([#5](https://github.com/erik-hedstrom/loadout/pull/5)).
- Measurements: the Claude Code input-token increase from installed skill listings in fresh sessions, with generated skill names, and for Codex only offline rendered-prompt characters ([#6](https://github.com/erik-hedstrom/loadout/pull/6); [B1 results](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#b1-results-2026-10-07-what-installed-skills-cost-per-request)), routing re-measured after the Jev framing change ([#7](https://github.com/erik-hedstrom/loadout/pull/7)), and 300 new held-out requests, where on their 201-request test split recall holds and precision falls ([#16](https://github.com/erik-hedstrom/loadout/pull/16); [C1](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#c1-2026-10-08-new-held-out-requests)), and an MCP overhead study harness, with no runs yet ([#38](https://github.com/erik-hedstrom/loadout/pull/38)).
- Apache-2.0 license, NOTICE, CONTRIBUTING, SECURITY, and issue and PR templates ([#1](https://github.com/erik-hedstrom/loadout/pull/1)).
- GitHub Actions CI on Ubuntu, macOS and Windows, Node 22 and 24 ([#2](https://github.com/erik-hedstrom/loadout/pull/2)).
- Measurements, all with their scope and limits in [bench/RESULTS.md](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md):
  - [B12](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts): the cost of installed skill listings per request on Claude Code 2.1.308 and Codex 0.163.0, and of loadout's search tools. These are single requests in fresh sessions; whole sessions are not measured ([#67](https://github.com/erik-hedstrom/loadout/pull/67)).
  - [C13](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#c13-2026-10-16-pure-jev-baseline-on-main): the routing baseline on main ([#45](https://github.com/erik-hedstrom/loadout/pull/45)).
  - [C14 rerun](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#c14-rerun-2026-10-26-codex-luna-with-the-fixes): three prompts on Codex, with and without loadout. Loadout added uncached input tokens on all three; better work is not shown ([#64](https://github.com/erik-hedstrom/loadout/pull/64), [#65](https://github.com/erik-hedstrom/loadout/pull/65)).
  - [B11 replacement pilot](https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#b11-replacement-pilot-2026-10-23-completed-2026-10-26): it does not establish retained quality or size break-even; the full study has not run ([#57](https://github.com/erik-hedstrom/loadout/pull/57), [#63](https://github.com/erik-hedstrom/loadout/pull/63)).
  - [C15](bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex) compared a native library with loadout on Codex 0.163.0 using explicit hook and MCP configuration. The screen passed on ten prompts. General quality retention and net savings remain unmeasured.

### Changed

- Prompt-hook follow-ups skip hook start-up, and the relay loads on demand ([#14](https://github.com/erik-hedstrom/loadout/pull/14)).
- Routing (`loadout route`, the launcher, the prompt hook and `loadout mcp`) caches parsed library metadata and re-parses only changed manifests ([#24](https://github.com/erik-hedstrom/loadout/pull/24)).
- Requires Node 22.12 or newer (was 20) ([#2](https://github.com/erik-hedstrom/loadout/pull/2), [#1](https://github.com/erik-hedstrom/loadout/pull/1)).
- `loadout setup claude-code` and `loadout setup codex` print the plugin install commands; the settings and TOML snippets print instead with `--windows`, or under WSL when the bare `claude` or `codex` on `PATH` is a Windows install (with only `claude.exe` or `codex.exe` on `PATH`, pass `--windows`) ([#9](https://github.com/erik-hedstrom/loadout/pull/9), [#23](https://github.com/erik-hedstrom/loadout/pull/23)).
- SECURITY.md and the issue templates send vulnerability reports to GitHub's private vulnerability reporting instead of the maintainer directly; it was still off in the repo settings on 2026-10-12 ([#22](https://github.com/erik-hedstrom/loadout/pull/22)).
- Simplified `src/` ([#12](https://github.com/erik-hedstrom/loadout/pull/12)), `bench/` (`bench/outcome` loses `--agent`) ([#11](https://github.com/erik-hedstrom/loadout/pull/11)) and the docs ([#15](https://github.com/erik-hedstrom/loadout/pull/15)).
- CI runs the full matrix only on PRs labelled `ci-full` ([#13](https://github.com/erik-hedstrom/loadout/pull/13)).
- The `server_tools` description is constant, so the tool list does not change when the library's servers do ([#59](https://github.com/erik-hedstrom/loadout/pull/59)).
- The README leads with the problem and a three-step quickstart ([#28](https://github.com/erik-hedstrom/loadout/pull/28)).

### Fixed

- The prompt hook's context stays within the hosts' limits. In Claude Code, skills that took it over 10,000 characters reached the model as a 2,000-character preview and still counted as injected; the hook now points the agent to `load_skill` for them ([details](docs/hook.md#when-a-skill-is-too-long)).
- A disconnected MCP client cancels its Jev calls ([#19](https://github.com/erik-hedstrom/loadout/pull/19)).
- The build works without the optional `@huggingface/transformers` package ([#8](https://github.com/erik-hedstrom/loadout/pull/8)).
- On Windows, a host installed only as `claude.exe` or `codex.exe` is found ([#52](https://github.com/erik-hedstrom/loadout/pull/52)).
- A hook state folder that cannot be written no longer drops the prompt's context ([#49](https://github.com/erik-hedstrom/loadout/pull/49)).

### Security

- MCP credential relay for the Codex launcher: env and header values stay out of Codex's argv, environment and session files. The Claude launcher writes them into the session's `mcp.json`, which is created with POSIX mode 0600 (on Windows it inherits the folder's permissions). Reports show only MCP type, command, cwd, URL origin and key names. Diagnostics carry only controlled metadata (the escaped server name, URL origin, HTTP status, MCP error code or errno), never upstream error text. Skill copies reject links and keep a pinned root and size budgets. Jev prompts frame library text as third-party data ([#4](https://github.com/erik-hedstrom/loadout/pull/4), [#10](https://github.com/erik-hedstrom/loadout/pull/10)).
- `server_tools` escapes upstream tool text, remembered tool lists are read as untrusted data, and cache and state folders under the loadout home must be real folders, not links ([#39](https://github.com/erik-hedstrom/loadout/pull/39)).
- `loadout doctor` runs no CLI from a relative `PATH` entry and gives its version checks an allowlisted environment only ([#20](https://github.com/erik-hedstrom/loadout/pull/20)).
- Key-shaped strings are replaced with a fixed token before a prompt, goal or keywords go to Jev ([#53](https://github.com/erik-hedstrom/loadout/pull/53)).
