# loadout and the alternatives

loadout is for getting the skill that fits in front of Claude Code or Codex
when a prompt calls for it, from a library larger than the CLI lists in full.
**Better finished work is not shown**
([pilot](../bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)), and
loadout has not been compared head to head with any of the skill routers below.

## Skill routers

Choosing skills per prompt is not new, and most of these also use Jev. This is
a selection, not a full list. Each README was read on **2026-12-24** at the
linked commit, plus the other files linked in the row; skillranker's only in the
parts on hooks, ranking, evaluation and limitations. Reported numbers are the
projects' own, on their own data, and have not been reproduced.

| Project | How it chooses | What the agent sees | Hosts | What it reports |
|---|---|---|---|---|
| [TypeSafe's skill-suggestion recipe](https://docs.typesafe.ai/cookbooks/skill_suggestion) (live page) | Two Jev requests per turn: rank every skill, then reread the top three. loadout's router [follows it](../DESIGN.md#router). | Its full index, plus one line naming at most one skill | A recipe, shown on the Hermes agent's skill index | 452 requests, Claude Haiku 4.5, 194 skills with descriptions cut to 60 characters: wrong skill loads fell from 15.7% to 7.9% and needless ones from 14.0% to 5.2% |
| [hussi9/skill-router](https://github.com/hussi9/skill-router/blob/f82714c0e11eae96303df977dfdfc6cb4776d19c/README.md) | With a TypeSafe key, [Jev over the whole index](https://github.com/hussi9/skill-router/blob/f82714c0e11eae96303df977dfdfc6cb4776d19c/docs/jev.md), routing at confidence 0.8 or more; below that, its Jev page says it names the top three. Without a key, or after 1.2 s, local ranking with an optional small-model tie-break. Learns from past use. | The host's listing, plus a route card. On some routes edits are blocked until the skill is loaded. | Claude Code plugin; an MCP server for Codex and others | With Jev, 39 of 63 choices matched the skill Claude had picked, and 32 of 34 at 0.8 or more; the author calls these labels noisy. With Jev off, the first skill shown is right for 55.1% of its public test prompts, on labels no person has reviewed. Its [Jev evaluation](https://github.com/hussi9/skill-router/blob/f82714c0e11eae96303df977dfdfc6cb4776d19c/docs/jev-eval-2026-09-21/RESULTS.md) says nobody has measured whether loading the skill makes the work better. |
| [bestagentkits/jev-skillful](https://github.com/bestagentkits/jev-skillful/blob/bcea00bd12e1686c317f9bcba7f62e52c68017e8/README.md) | A local BM25 shortlist of about 15 skills, MCP servers, subagents and commands, then one Jev request | One suggestion and up to two runners-up, or nothing | Claude Code, Codex, Pi and OMP; its installer edits their config | Shortlist recall 0.600 on 22 holdout prompts, below its 0.90 target. Its outcome benchmark is built but not run, and a live Codex session is not verified. |
| [shimo4228/jev-skill-router](https://github.com/shimo4228/jev-skill-router/blob/ad3b942b2b332cd3365698cb05bd88d5a53818ce/README.md) | TypeSafe's recipe on the whole descriptions. Logs only, unless switched to add a hint. | The host's listing; in inject mode, one more line | Claude Code | In [a week of logging only](https://github.com/shimo4228/jev-skill-router/blob/ad3b942b2b332cd3365698cb05bd88d5a53818ce/evals/README.md), 28 of 539 suggestions were followed by a call of that skill within 30 minutes. The author removed it, and says the log cannot separate Jev's picks from the agent's own choices. |
| [jev-skill-suggestion](https://github.com/davila7/claude-code-templates/blob/4db90de4b8d0d853e265bad4395258049dcd5cc0/cli-tool/components/mods/productivity/jev-skill-suggestion/README.md) (a Claude Code mod) | TypeSafe's recipe, or a built-in small model without a key | The host's listing is withheld; the chosen skill's `SKILL.md` is attached to the prompt | Claude Code 2.1.278 or later | Quotes figures for the recipe on 182 skills; an evaluation of its own: not found |
| [skillranker](https://github.com/Dicklesworthstone/skillranker/blob/c8feee9eeeeec708291323ee652c668857aa1d42/README.md) | Two Jev passes over the recent conversation and the visible skills, with a local prefilter above 254 | At most one suggested skill. The hook only logs until the user turns on network access and advice. | A Claude Code hook; Codex only from a transcript file the user names | States the accuracy it requires before promoting a policy, and says these are not benchmark results |
| [typesafe-mod](https://github.com/BeLazy167/typesafe-mod/blob/a39e04dc28ebd560050c9c18daed3b080b67b018/README.md) | One Jev request over every installed skill; off by default | The host's listing, plus one line | Claude Code, with function hooks turned on | Three example prompts on 194 skills |
| [hermes-jev-skills](https://github.com/kerpopule/hermes-jev-skills/blob/235aa0dd4b72d93f2e58a03afcc185ff9b7088d4/README.md) | Jev ranks the catalogue in batches, then rereads the top five | One suggested skill per turn, not repeated once loaded | Per turn in Hermes; in Claude Code and Codex, a command the agent runs | Replaying a week with its rules for repeats and declined skills: 395 of 771 suggestions were loaded within five minutes, which [it calls](https://github.com/kerpopule/hermes-jev-skills/blob/235aa0dd4b72d93f2e58a03afcc185ff9b7088d4/skills/jev-skill-select/SKILL.md) correlation |
| [sorcerai/skill-router](https://github.com/sorcerai/skill-router/blob/30bfdea181a4fd4e7b34fb3c678466b19e74a60b/README.md) | Not per prompt: the agent calls an MCP search that matches words | Three MCP tools. Skills moved to its vault folder leave the host's listing. | Claude Code and OMP | A routing benchmark: not found in the README |
| [skillbox](https://github.com/kitze/skillbox/blob/62d2a1da288bc28b2b2085454887103e5045921e/README.md) | Not per prompt: the agent asks a self-hosted library server, which can rank with Jev | MCP tools to search, get recommendations and load a skill | MCP clients, Codex and Claude among them | A small synthetic benchmark script; results: not found in the README |

The parts of loadout exist elsewhere: Jev per prompt, one tool for both CLIs,
and skills kept out of the host's listing. loadout combines them with a search
the agent can call, and publishes its results on held-out requests, negative
ones included ([RESULTS](../bench/RESULTS.md)).

## Hosts, gateways, model routers and directories

What each alternative solves, what its own documentation says about limits,
and what loadout adds. Facts about these projects come from their docs, README
or source. They were read on 2026-10-12 and read again in full on
**2026-10-13**; a row that gives a later date was read again then. GitHub
sources are pinned to the commit named in the Sources column, and live
documentation pages carry their access date. "Not found" means
a primary source did not state it; "not verified" means the source could not be
read from here. Facts about loadout come from its
source (`src/`), the [README](../README.md), [DESIGN](../DESIGN.md),
[AGENTS.md](../AGENTS.md), [RESULTS](../bench/RESULTS.md) and
[hosts.md](hosts.md). B12 measured first requests on the versions
listed below. [C15](../bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex)
compared the same library natively and through loadout on Codex 0.163.0.
Third-party benchmark results have not been reproduced.

| Alternative | What it solves, and its limits | Sources | What loadout adds |
|---|---|---|---|
| **Claude Code, native skills** | Eligible skills can contribute names and descriptions to context. Budget: 1% of the context window, with a fallback of 8,000 characters; past it, descriptions are dropped starting with the least-invoked skills, names stay. Each description (with `when_to_use`) is capped at 1,536 characters. Tunable with `skillListingBudgetFraction`, `SLASH_COMMAND_TOOL_CHAR_BUDGET`, `skillListingMaxDescChars`. Curation: `skillOverrides` can list a skill by name only or hide it (plugin skills excepted; those are managed through `/plugin`); `disable-model-invocation` removes a skill from Claude's context entirely; `paths` globs limit when a skill loads automatically; skills in nested folders load the first time Claude works on files there; `/skill-doctor` (Claude Code v2.1.252 or later) reports each skill's cost and use. | [Invocation and visibility](https://code.claude.com/docs/en/skills#control-who-invokes-a-skill) checked 2026-12-22; [dropped descriptions](https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short) and the 1% budget, 2026-12-24. Other details recorded 2026-10-13: [Skills docs](https://code.claude.com/docs/en/skills): "Skill descriptions are cut short", the frontmatter reference, `skillOverrides`, nested directories; [env vars](https://code.claude.com/docs/en/env-vars) (`SLASH_COMMAND_TOOL_CHAR_BUDGET`) | The hook checks each substantive prompt against the library, including skills whose descriptions the host would drop. On long test prompts that each need a skill, with 1,204 skills, Claude Code opened a useful one from its own listing in 0 of 20 runs (Haiku 5.5) and 0 of 10 (Sonnet 5.6); with loadout one was opened or injected in 17 of 20 and 8 of 10. One added instruction to check the listing gave 9 of 20 on Haiku ([E25](../bench/RESULTS.md#e25-c-which-skills-reach-the-agent), 2026-12-24). Not known: how often this happens in everyday use, and whether the finished work is better. Listing cost: [below](#what-loadout-does-not-do-or-does-not-show). |
| **Codex, native skills** | Since 0.176.0 the CLI defaults to names and locations. Set `omit_skill_descriptions = false` under `[features]` to include descriptions. The default listing budget is 2% of the context window or 8,000 characters if its size is unknown. A long list can lose descriptions and then whole entries. Use `$name` to request a skill. | [Codex CLI skill descriptions and budget](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli), checked 2026-12-24. | The router reads descriptions, and the opening of the `SKILL.md` for a shortlist, where Codex by default shows the model names and locations. Codex's docs suggest naming the skill yourself, or renaming it after its task, when only the description matches. Whether loadout finds a fitting skill more often is not measured. |
| **Claude Code, MCP tool search** | Defers MCP tool definitions: only tool names and server instructions load at start, the model searches and loads the rest. On by default; `ENABLE_TOOL_SEARCH=auto:N` defers only past N% of the window; `alwaysLoad` exempts a server. Needs Opus 4, Sonnet 4, Haiku 4.5 or later on the Anthropic API (Opus 4.5, Sonnet 4.5, Haiku 4.5 or later on Google Cloud's Agent Platform); on earlier models tools load upfront, and `ENABLE_TOOL_SEARCH=true` does not override that. On by default when `ANTHROPIC_BASE_URL` points to a gateway from v2.1.304; before that, it was off unless `ENABLE_TOOL_SEARCH` was `true`, `auto`, or `auto:N`. Set `ENABLE_TOOL_SEARCH=false` to load every tool upfront. Cases it cannot override besides the model: `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` keeps tool search off (managed settings, from Claude Code v2.1.227, can keep it on); a session with the HIPAA configuration has it off, and neither `ENABLE_TOOL_SEARCH` nor managed settings turns it back on; and Microsoft Foundry deployments hosted on Azure reject it, so tools load upfront. That section of the docs covers MCP tools; it does not mention skills. | Live page, accessed 2026-10-30: [MCP docs, "Scale with MCP tool search", "Configure tool search" and "Tool search through an LLM gateway"](https://code.claude.com/docs/en/mcp#tool-search-through-an-llm-gateway) | Not compared. loadout's gateway (`server_tools`, `call_server_tool`) does a similar job for library servers marked `"gateway": true`; it is untested in every host that supports it ([hosts.md](hosts.md)). What loadout's launcher does differently is pick which MCP servers a session gets from a library, instead of searching tools of servers already configured. |
| **Codex, `tool_search`** | In the pinned source snapshot, a built-in `tool_search` tool; its description template says it searches apps/connectors tool metadata with BM25 (default 8 results). The source keeps the old `tool_search` flag as a no-op "now that tool_search is always enabled", and says MCP tools are always deferred when it is available. It is offered only when the model's metadata sets `supports_search_tool` (false in the fallback metadata for unknown models); otherwise MCP tools load directly. A separate `skill_search` feature (stable, on by default) runs cheap skill selectors (BM25, LRU, character n-grams, routing cards) in shadow mode: it records metrics and does not change what the model sees. The Codex [config reference](https://developers.openai.com/codex/config-reference) (read 2026-10-19), in its table of managed requirements for Local computer access with Work Cloud, lists `tool_search = false` among retired switches that are rejected; it does not mention `skill_search`. | Source at commit 0c329ad: [`features/src/lib.rs`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/features/src/lib.rs), [`search_tool/tool_description.md`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/core/templates/search_tool/tool_description.md), [`tool_discovery.rs`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/tools/src/tool_discovery.rs), [`spec_plan.rs`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/core/src/tools/spec_plan.rs), [`model_info.rs`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/models-manager/src/model_info.rs), [`dynamic_skill_selector.rs`](https://github.com/openai/codex/blob/0c329ad2c9d5a2592128a1d536c66e16f9397e46/codex-rs/ext/skills/src/dynamic_skill_selector.rs) | Not compared; same note as the Claude Code row. Whether `tool_search` covers skills: not found. |
| **MCP gateway: [toolsift](https://github.com/abdulmunimjemal/toolsift)** | A local MCP proxy: it connects to the upstream servers, indexes their tools, and exposes `search_tools` and `invoke_tool`. BM25 by default; optional local embeddings or a hybrid (opt-in `@huggingface/transformers`). No API key, no telemetry, MIT. Its BENCHMARKS.md reports retrieval only, rather than whether an agent picks the tool; we have not reproduced it and do not quote its performance figures here. Neither file mentions skills. Live tool-list change subscriptions are not wired in yet. | At commit 079158a: [README](https://github.com/abdulmunimjemal/toolsift/blob/079158a74cccbc8da867728c8f2b8aeef90476b4/README.md), [BENCHMARKS.md](https://github.com/abdulmunimjemal/toolsift/blob/079158a74cccbc8da867728c8f2b8aeef90476b4/BENCHMARKS.md) | Not compared. If the problem is only many MCP servers, toolsift needs no key and no model call. loadout adds skills, launcher-chosen MCP servers and model tier per session, and a model judgement of fit instead of lexical or embedding rank alone. That judgement costs two Jev requests per routed decision by default; in [C1](../bench/RESULTS.md#c1-2026-10-08-new-held-out-requests) a whole routing decision took a mean 1.92 s and $0.0012. |
| **Model router: [jev-router](https://github.com/gargpratyush/jev-router)** | `jev-claude` and `jev-codex` each start a loopback proxy, launch the real CLI, and forward its authorization headers (Claude Code through `ANTHROPIC_BASE_URL`). One Jev call per fresh user turn picks a tier, and policy rules adjust it (an explicit "use opus" wins, failures keep the current model, low confidence never downgrades). Default models: Haiku / Sonnet / Opus, and gpt-5.6-luna / terra / sol (set with `JEV_CODEX_*_MODEL`); an opt-in long tier, Fable / `gpt-6-astra`, with `JEV_ALLOW_FABLE=1`. Routing is enabled by `JEV_API_KEY` (`TYPESAFE_API_KEY` also works); if Jev fails, the CLI keeps its current model. Its README says the user's prompt text is sent to TypeSafe for each decision and "Nothing else is", while its own example of the Jev request also shows the current tier and context size, and it says Jev is sent the models in the account's catalog. It was developed and tested on Windows against Claude Code v2.1.101 and Codex v0.154.0, and says those CLIs' request formats are not public contracts. MIT. It reports no benchmark or savings figure. Its README describes tier routing only, not skill or MCP-server selection, and it ships one `jev-explain` skill. | At commit 38da6b8: [README](https://github.com/gargpratyush/jev-router/blob/38da6b84ea01241bfc41fbddc0928d0f40a703f0/README.md) (whole README read, 2026-10-13) | Tier choice is one of loadout's outputs, and [DESIGN](../DESIGN.md) credits jev-router for the tier criteria. loadout's launcher picks a tier once, from the first prompt; that pick is untested in a host and not shown to be sensible (backlog C3, [hosts.md](hosts.md) note 2). loadout does not proxy traffic ([DESIGN non-goals](../DESIGN.md#non-goals)); hosts without a launcher keep the user's model. It adds skill and MCP selection, which jev-router's README does not describe. Not compared on tier quality. loadout sends TypeSafe more than the prompt: see [What loadout sends to TypeSafe](#what-loadout-sends-to-typesafe). |
| **Directory: [skills.sh](https://github.com/vercel-labs/skills) and its `npx skills` CLI** | A directory and installer for `SKILL.md` skills: `npx skills add <repo>` installs skills into the agent's skills folder by symlink to a canonical copy (recommended) or as copies (`--copy`), for OpenCode, Claude Code, Codex, Cursor and 75 more agents (79). `npx skills find` searches interactively or by keyword. `npx skills use <source>` writes the selected skill files to a temporary folder and, by default, only prints the generated prompt to stdout (the README pipes it to `claude`); with `--agent` it starts one supported agent interactively with that prompt. Neither mode installs the skill. Anonymous telemetry: GitHub repository and skill identifiers are sent only for repositories GitHub confirms are public, but other remote source types may include source and skill identifiers in install telemetry. Security-audit requests are limited to confirmed-public GitHub repositories. `DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` turns off both. skills.sh publishes security audits. Its [audits page](https://www.skills.sh/audits) (read 2026-10-16) shows combined results from Gen Agent Trust Hub, Socket and Snyk for each listed skill: a verdict or risk level per provider, a Socket alert count, and "Pending" where an audit has not run yet; the page listed 50 skills, ranked, with some entries pending. Its [API docs](https://www.skills.sh/docs/api) (read 2026-10-16) add Runlayer and ZeroLeaks as partners, give each audit a pass, warn or fail verdict with a summary, and say the audit endpoint returns 404 for a skill no partner has audited yet, because audits are generated after a skill is first installed. The audits are third-party and provider-reported; how much of the directory they cover was not measured, and the pages do not say what the providers check. Number of skills listed: not stated on the home page, the audits page or the API docs. | At commit 13e4063: [vercel-labs/skills README](https://github.com/vercel-labs/skills/blob/13e4063a1cf913f5606d57d42ab83a86f5001e04/README.md) (whole README read, 2026-10-13; agent count re-read 2026-10-19); [skills.sh audits](https://www.skills.sh/audits) and [API docs](https://www.skills.sh/docs/api) (read 2026-10-16) | A directory finds and installs skills; its README describes no per-request choice among installed skills, so with `npx skills add` every installed skill still lands in, or is dropped from, the host listing above. `npx skills use` avoids that for one skill at a time, and the user picks the skill. loadout keeps downloaded skills in its own library and treats their text as untrusted ([AGENTS.md](../AGENTS.md), rule 5). It does not host, rate or vet a directory. Not compared with directory search. |
| **List: [awesome-agent-skills](https://github.com/VoltAgent/awesome-agent-skills)** | A hand-picked list of "official Agent Skills from leading development teams and the community" ("1497+" in a README badge; 1,142 list entries, counted with `grep -c -E '^- \*\*\[' README.md`, so what the badge counts is not clear). The maintainers "do not audit, endorse, or guarantee the security or correctness of listed projects". | At commit bca04bc, the head of `main` on 2026-10-13: [README](https://github.com/VoltAgent/awesome-agent-skills/blob/bca04bcb9d33f8d59cd32300da63787e5594be4a/README.md) (whole README read; the badge and the entry count are both from this snapshot) | Same as the directory row. Not compared. |

## What loadout adds

- **A shortlist from a large library** (1,262 real skills in C1; 20,000 real
  skills on synthetic tasks in
  [v2](../bench/RESULTS.md#headline-20000-skill-library-test-split)). On the
  1,262-skill library with Opus as the judge, on requests the router was never
  tuned on
  ([C1](../bench/RESULTS.md#c1-2026-10-08-new-held-out-requests), 95% Wilson):
  a useful skill was loaded for 73% (62-81) of the 84 test-split requests (of
  201) that need one, and nothing was loaded for 74% (65-81) of those that
  need none. 64% (55-72) of loaded skills were useful and 7% (4-13) would
  mislead (the last two intervals ignore within-request correlation). The C1
  table in RESULTS sets these against v4, whose numbers
  overstated precision.
- **Skills, MCP servers and a model tier from one routing decision, through
  the launcher only** (`loadout claude|codex`); the tier is set at launch and
  is untested ([hosts.md](hosts.md) note 2). Inside the stock CLIs, the prompt
  hook adds skills only, and `find_tools` searches skills, plus gateway
  servers over stdio. No API-traffic proxy: CLI flags, hooks, plugin and MCP
  ([hosts.md](hosts.md) says which parts are verified in which host).
- **Agents use what is put in front of them**
  ([RESULTS](../bench/RESULTS.md#do-agents-use-what-they-are-given); small
  samples; counts and 95% Wilson intervals are in RESULTS). In headless runs
  capped at 8 turns (Claude) or 4 minutes, `bench/invoke.ts` replays
  stored routing decisions (Claude Code on Sonnet 5.5, Codex on
  gpt-6.1-sol), 9 of 10 (60-98%, Claude Code) and 11 of 11 (74-100%, Codex)
  sessions opened a loaded skill. With nothing preloaded, the search tool and
  the prompt hook (installed through a settings file, as `loadout setup
  claude-code` prints it), 6 of 10 (31-83%) Claude Code sessions opened a
  useful skill. On 2026-11-03, with the Claude Code plugin and its MCP server as they
  were then, the agent opened a skill the judge lists as useful in 3 of 10 sessions
  (11-60%; Claude Code 2.1.316, Sonnet 5.5, WSL behind Windows). The hook-only plugin opened none
  (0 of 10, 0-28%). The intervals overlap and the setup changed, so a higher
  open rate is not established
  ([D13](../bench/RESULTS.md#the-plugin-with-its-mcp-server-d13-2026-11-03)).

## What loadout sends to TypeSafe

With Jev routing on and a key set, each routed decision makes two Jev
requests (`src/route.ts`), or up to five with `maxCandidates` above 254. All carry:

- the task: the user's prompt (prompt hook; the launcher and `loadout route`,
  first prompt only), or the agent's goal and keywords (`find_tools`, over
  stdio and HTTP);
- signals from one folder: the session's folder for the hook, the folder the
  host started `loadout mcp` in (both transports), the current folder for the
  launcher and `loadout route`. They are its name; up to 40 top-level file
  and folder names, dotfiles included (only `.git*` and `node_modules` are
  left out); dependency names from `package.json`, and for other ecosystems
  only the manifest's file name (such as `Cargo.toml`); and file extensions
  (`src/repo.ts`);
- names and descriptions of candidates. When two share a name, the name adds
  its origin: a GitHub `owner/repo`, or a local folder's absolute path. The
  hook and `loadout mcp --http` send skills only; stdio `find_tools` sends
  skills and gateway servers, and for a server whose tools `server_tools`
  listed earlier, the names and descriptions of those tools, kept in
  loadout's tool index (`src/toolindex.ts`); the launcher and
  `loadout route` send skills and all library MCP servers (`src/hook.ts`,
  `src/mcp.ts`, `src/cli.ts`).

The second request adds the opening of shortlisted `SKILL.md` files. The hook
and search skip Jev without candidates. The hook also skips prompts under
three words unless a word starts with `/`, `@` or `$` followed by a word
character or hyphen (`isFollowUp` in `src/hook.ts`)
([hook privacy](hook.md#privacy)).
`"router": "lexical"` in loadout's config keeps all of it local.

## What loadout does not do, or does not show

- **No outcome gain is shown.** The 8-request pilot (Codex gpt-6.1-sol;
  6-minute cap; requests picked because a specific skill exists; the loadout
  arm got the judge's top skill, injected for 7 of 8) gave loadout better in 4 (95%
  Wilson 22-78%), bare in 3 (14-69%), one split (2-47%)
  ([RESULTS](../bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)).
- **Small libraries.** When the host lists your skills in full, its own choice
  needs no key, no second model and no extra wait. Whether loadout chooses
  better there is not shown.
- **Token savings on today's defaults.** The measurements are from October 2026,
  when Codex still listed descriptions, and
  [C15](../bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex)
  from November used the same Codex version.
  - [B12](../bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts),
    first request of a fresh session, real names and descriptions: 50 skills
    added 8,049 input tokens in Claude Code 2.1.308 (Haiku) and 4,484 in Codex
    0.163.0 (gpt-6-luna); 1,235 added 15,030 and 6,744, and Codex then left 888
    skills out of its list. loadout's MCP server, added from a config
    rather than through a plugin, added 158 in Claude Code. The skill runs had built-in tools removed and the
    server run did not, so this is not a matched comparison. In Codex the
    server's cost is not measured.
  - The 158 leaves out the Jev calls and the hook's context: about 1.6k
    characters in [one measured run](../bench/RESULTS.md#the-hook-plugin-in-the-claude-code-cli-2026-10-08),
    plus the `SKILL.md` it injects, up to 10,000 bytes per prompt in all
    ([limit](hook.md#when-a-skill-is-too-long)).
- **Jev routing needs a TypeSafe key and, by default, two Jev requests per routed
  decision.** Without a key, `find_tools` and the launcher fall back to
  keyword ranking (the launcher with the default medium tier), and the prompt
  hook adds nothing unless the prompt names a skill. Native listings, tool
  search and toolsift make no call to a second model.
- **Latency.** `loadout hook claude` took 1,543 ms (p50) and
  1,645 ms (p95) before the agent starts (one WSL machine, Node 24.15,
  1,262 skills, real Jev, n = 20 dev prompts,
  [RESULTS](../bench/RESULTS.md#routed-prompts-with-the-library-scan-cache-d11-2026-10-12)).
  A hung Jev request costs one 8 s timeout, plus start-up and any completed
  request, before the keyword fallback; the hook's deadline is 20 s
  ([RESULTS](../bench/RESULTS.md#the-hook-plugin-in-the-claude-code-cli-2026-10-08)).
- **Untested hosts and parts.** The plugin-installed Codex hook in a live model turn, the desktop
  and IDE hosts, the gateway and the tier ([hosts.md](hosts.md)).
- **Multi-turn cost in money is not shown**, for loadout or for the native
  listings (B12 measured the first request only).
