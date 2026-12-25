# Prompt-caching track

Handoff for the agent who takes this track. The items and their acceptance
criteria are in [BACKLOG.md, section F](BACKLOG.md#f-prompt-caching).
Commands for the OpenCode study are in [B11-HANDOFF.md](B11-HANDOFF.md).

## Why a separate track

loadout's core uses Jev to choose a short, task-specific context
([README](../../README.md)). Its cost argument is that such a context costs
less than a host that lists everything. Prompt caching weakens that argument:
the major providers reuse an unchanged request prefix at a fraction of the input
price. A static listing read from cache may cost little, and a loadout that
moved the prefix would lose the discount on everything after it.

B1's per-skill and per-tool overheads were measured on fresh first requests
([RESULTS](../../bench/RESULTS.md#b1-results-2026-10-07-what-installed-skills-cost-per-request)).
Savings over complete cached sessions are **not shown**. This track measures
them and keeps loadout's requests cache-friendly. Router quality stays with the
core. The two meet at a small contract.

## Boundary

```mermaid
flowchart LR
  subgraph core["Core track: what to select"]
    route["Jev routing, decide(), need gate<br/>src/route.ts"]
    lib["Library, index, skill reads<br/>src/library.ts, src/toolindex.ts"]
  end
  subgraph contract["Shared contract: where it sits in the request"]
    mcp["MCP facade<br/>createServer() in src/mcp.ts"]
    hook["Hook output<br/>additionalContext in src/hook.ts"]
    launch["Launcher composition<br/>src/launch.ts"]
  end
  subgraph cache["Caching track: what a session costs"]
    bench["Session-cost measurement<br/>B11, F1, F2"]
    audit["Cache-aware cost report<br/>loadout audit (F4)"]
  end
  route --> contract
  lib --> contract
  contract --> bench
  bench --> audit
```

**The caching track owns:**
- B11's harness and dataset: `bench/b11*.ts` and `bench/data/b11/`.
- The session-cost columns F2 adds to `bench/mcp-overhead.ts` and `bench/ab.ts`, and Codex per-request usage in `bench/outcome.ts` once Erik picks its source.
  B7's per-request study and its RESULTS entry stay with B7, in section B.
- The RESULTS sections of B11 and F1 to F5, and this file.

**The shared contract.** Either track may propose a change. It needs the pinning tests below to pass, and a PR
body that states the change's cache effect:
- which prefix position it changes (tools, system or messages);
- whether the change happens once per process, per session or per prompt;
- the test that pins it.

The contract covers three things:
- **MCP facade.** `createServer()` (`src/mcp.ts`) registers its tool names, descriptions and server instructions
  once per process.
  - They have two forms, chosen at start-up. A library with opted-in gateway servers gets the MCP wording and the
    gateway tools; one without gets the skills-only wording and no gateway tools.
  - Within either form, nothing depends on which servers the library holds, their order, or earlier calls
    ([D21](BACKLOG.md#d-integrations-and-robustness)).
  - loadout never sends `notifications/tools/list_changed`.
  - Search results, skill bodies and gateway listings arrive as tool results, after the prefix.
  - The plugins' servers have one tool more, `route_prompt`, for the prompt hook (D27). It is registered at
    start-up, last, and marked app-only. Current hosts leave it out of the request: 0 tokens and an
    unchanged prefix ([versions](../../bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)). Some older ones list it, once per process, at the end of loadout's tools (cost not
    measured; a smaller probe tool added 14 tokens in [E25](https://github.com/erik-hedstrom/loadout/pull/106)). Pinned by "puts the prompt hook's tool last and
    changes nothing else".
  - Pinned by D21's two tests in `test/loadout.test.ts`: byte-identical tool lists across inventories, and after
    discovery and loading. Also pinned by the test that lists the gateway tools only when the library has
    servers opted into it.
- **Hook output** (Claude Code and Codex). Per-prompt context goes only into `UserPromptSubmit`
  `additionalContext` (`src/hook.ts`), whether a process or the running server answers. It is never system text, and never a change to the tool list. Pinned by
  the `hookOutput` assertions in "routes each prompt once per session and injects a clear winner"
  (`test/loadout.test.ts`).
- **Launcher.** `--append-system-prompt` and the per-launch tools and model (`src/launch.ts`) vary with the
  selection by design, so no test pins them. D21 recorded why moving that text was dropped: the launcher's tools
  already vary, and in Claude's cache order the tools come before the system prompt.

A core change that fails a pinning test is a cache regression, not a test to update. The rule to state the cache
effect is enforced in review. AGENTS.md lists it among what PRs must cover.

**Not owned** by the caching track:
- what Jev selects, routing quality and the need gate;
- library ingestion;
- the security boundaries: `escapeSkillTags`, `readConfined`, key handling through `resolveApiKey()`. The track
  may not relax any of them to save tokens.

## Goals

Each goal maps to backlog items, which hold the acceptance criteria.

1. **Cost per successful task over complete cached sessions, against the native host.**
   - On OpenCode with two free model families: B11.
   - On Codex: the C14 pilot ([#47](https://github.com/erik-hedstrom/loadout/pull/47)) is a first small sample.
   - On Claude Code: not planned.
   - Break-even listing sizes: B11's size sweep only.
2. **No loss of the cached prefix caused by loadout within a session, from the host's own usage counters:** F1,
   with F2's capture.
3. **Smaller fixed and per-discovery overhead, at unchanged task success on held-out cases:** F3.
4. **Cache-aware cost in the product:** F4. F5 covers start-up and path effects.

## State (2026-12-24)

- **On main:** D21 ([#59](https://github.com/erik-hedstrom/loadout/pull/59)), B11's harness and pilots
  ([#57](https://github.com/erik-hedstrom/loadout/pull/57)) and its completed replacement pilot
  ([#63](https://github.com/erik-hedstrom/loadout/pull/63)).
- **Observations so far:** B11's [first pilot](../../bench/RESULTS.md#b11-pilot-2026-10-22-cached-opencode-sessions)
  and completed [replacement pilot](../../bench/RESULTS.md#b11-replacement-pilot-2026-10-23-completed-2026-10-26); the 792-session full study is
  not completed. `loadout audit` prices the Claude Code listing with caching counted (F4, [#109](https://github.com/erik-hedstrom/loadout/pull/109)).
- **Not shown:**
  - cost at retained quality;
  - break-even;
  - prefix continuity on Codex and OpenCode. On Claude Code it holds over six turns
    ([E25](../../bench/RESULTS.md#e25-b-six-cached-turns-on-claude-code-f1)).

## Host caching rules

[F2 capture design and current limits](F2-CAPTURE.md).

Retrieved 2026-12-24 from the linked documentation, except where a date says otherwise. Recheck before a write-up.
`loadout audit` prices Claude's cache from `CLAUDE_PRICES` in `src/audit.ts`.
- **Anthropic** caches the exact prefix in the order tools, system, messages. Cache writes cost 1.25× input for
  5 minutes or 2× for 1 hour. Reads cost 0.1×, 0.05× on Opus and Sonnet 5.5 and 5.6, and 0.025× on Fable 5.1 and
  5.2 ([prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching),
  [pricing](https://platform.claude.com/docs/en/about-claude/pricing)). The minimum cacheable prompt is 512 tokens
  on Haiku 5.5, Sonnet 5.6 and Opus 5.6. Haiku 5.5 charges five times as much on a request whose prompt, cached
  tokens included, is over 100,000 tokens.
- **Claude Code** ([host caching](https://code.claude.com/docs/en/prompt-caching)) asks for the 1-hour lifetime in
  the main conversation on a subscription within its included usage, and for 5 minutes with an API key, a cloud
  provider or usage credits, and by default in subagents. With tool search (the default on supported models) it
  keeps the first request's tool list for the whole conversation; with tools loaded upfront, adding one, or removing
  one on purpose, invalidates the cache. A plugin's skills and hooks never do; its MCP servers follow those rules.
- **OpenAI** caches prefixes of 1,024 tokens or more on GPT-5.6 and later. Writes cost 1.25× for the default
  30-minute lifetime, or 2.5× for 12 hours (Responses API). Reads cost 0.1×, or 0.05× on GPT-6.1 Sol and Terra,
  GPT-6.2 Sol and Astra, and GPT-6.3 Astra. Earlier models have no write premium and model-dependent discounts
  ([prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)). The guide does not say where the
  Codex CLI places breakpoints or whether its tool list stays frozen across turns.
- **DeepSeek** and **Z.ai GLM** cache automatically, DeepSeek on a best-effort basis
  ([DeepSeek](https://api-docs.deepseek.com/guides/kv_cache/), [Z.ai](https://docs.z.ai/guides/capabilities/cache)).
  Their price tables list no write premium:
  - DeepSeek Flash's cache-hit input is $0.006 per million tokens against $0.30 for a miss, at peak
    ([pricing](https://api-docs.deepseek.com/quick_start/pricing/)).
  - GLM-5's cached input is $0.20 per million against $1 uncached
    ([pricing](https://docs.z.ai/guides/overview/pricing)).
- **OpenCode:** its serialization order and breakpoints were not documented on 2026-10-22; not rechecked. Treat the
  host and the provider's pricing as separate variables.

## Working rules

AGENTS.md applies in full. In addition, free-tier quota is the binding limit:
- size the sessions per day to it;
- resume across caps;
- write "not shown" for what a cap left unmeasured.
