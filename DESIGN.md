# loadout — design

## Problem

An agent can only use a skill it notices, and the hosts show less of a large
collection than they hold. Codex CLI 0.176.0 and later
[lists names and locations only](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli)
by default, and its docs advise naming the skill yourself when only its
description matches the task. Claude Code
[drops descriptions](https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short)
past a budget, starting with the skills used least.

**loadout aims to put the skill that fits in front of the agent when it is
needed, and to stay quiet when none fits,** from a library larger than the host
will show. **Better finished work is not shown**
([pilot](bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)).

On long test prompts that each need a skill, Claude Code with 1,204 skills in its own
listing opened a useful one in 0 of 20 runs on Haiku 5.5 and 0 of 10 on Sonnet 5.6; with
loadout, one was opened or injected in 17 of 20 and 8 of 10. One added instruction to check
the listing gave 9 of 20 on Haiku
([E25](bench/RESULTS.md#e25-c-which-skills-reach-the-agent)). How often this happens in
everyday use, and in Codex, is not known.

Two studies by others, on their own setups (read 2026-12-24), cut both ways:
- [Discovery can fail at scale](https://arxiv.org/abs/2610.18522). With 1,000
  irrelevant skills added to benchmark tasks, the share of relevant skills that
  agents loaded fell from 73.6% to 27.4%. On a 10-task subset, masking the
  irrelevant descriptions largely restored it, so the result may not carry over
  to a list of names.
- [More skill use is not better work](https://arxiv.org/abs/2612.26833). Skill
  libraries improved results significantly in 9 of 54 settings, and
  strengthening the routing of existing libraries changed what agents did
  without significant gains.

The library also stays out of the host's listing, so the listing does not grow
with it. Token results, from older host versions, are in the
[README](README.md#what-is-measured).

[Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev) picks a
deliberately over-inclusive shortlist of skills per substantive prompt in stock
Claude Code and Codex, and the agent makes the final call. The launcher instead
makes one decision per session: skills, MCP servers and a model tier.
Tier-choice quality is not evaluated
([RESULTS](bench/RESULTS.md#threats-to-validity)).

How this differs from native skill loading, other prompt routers, tool search,
MCP gateways, model routers and skills directories: [docs/comparison.md](docs/comparison.md).

## Non-goals

- **No traffic interception.** loadout never sits between a CLI and its model
  provider, never forwards a CLI's auth headers, and never depends on private
  request formats. It uses only documented extension points (CLI flags,
  plugins, MCP, hooks). (Contrast: [jev-router](https://github.com/gargpratyush/jev-router) routes
  per turn through a loopback proxy on `ANTHROPIC_BASE_URL`.)
- **No per-turn tool swapping.** Tool definitions sit at the front of the
  prompt cache, so changing them per turn invalidates the cache.

## Architecture

```mermaid
flowchart TB
    subgraph host["Host integration"]
        CH["Claude Code plugin<br/>loadout hook claude + loadout mcp"]
        XH["Codex plugin<br/>loadout hook codex + loadout mcp"]
        LA["Launcher<br/>loadout claude / codex"]
        RT["loadout route<br/>prints the decision, launches nothing"]
    end

    MS["Search server: loadout mcp<br/>find_tools, load_skill, gateway"]

    LIB[("Library<br/>scanLibrary")]

    subgraph routing["Routing: route() in src/route.ts"]
        GATE{"Jev client?"}
        RET["Retrieve<br/>BM25, plus embeddings when available"]
        JEV["Jev SystemOneClient<br/>wide request, then close request"]
        DEC["decide()<br/>load, offer, inject or stay quiet"]
        LEX["Lexical router<br/>keyword match, no offers"]
        MEN["withMentions()<br/>skills the task names, loaded and injected"]
        GATE -->|"yes"| RET
        GATE -->|"no"| LEX
        RET --> JEV
        JEV -->|"Jev fails"| LEX
        JEV --> DEC
        JEV -->|"model tier"| MEN
        DEC --> MEN
        LEX --> MEN
    end

    subgraph out["Output"]
        HC["Hook context<br/>skill_relevance list of skills that fit"]
        LC["Launcher prompt<br/>skill_relevance note"]
        INJ["Injected SKILL.md text<br/>named skills and clear winners"]
        LSN["Launcher session only<br/>loaded skills, MCP servers, model tier"]
        DR["Decision report<br/>stdout for route, stderr for launchers"]
        NOTE["Notes and warnings<br/>the key, the library and fallbacks"]
        FSR["find_tools result<br/>ranked skills and gateway servers, or a note that nothing fits"]
        LS["load_skill result<br/>one skill's SKILL.md, or one of its files"]
        GW["Gateway: server_tools, call_server_tool<br/>library servers marked gateway: true; not over --http"]
    end

    host -->|"prompt or task + repo signals"| routing
    LA -->|"attaches it when search is on (default)"| MS
    XH -->|"bundled .mcp.json"| MS
    CH -->|"bundled .mcp.json"| MS
    MS -->|"find_tools: goal and keywords + repo signals"| routing
    MS -->|"load_skill"| LS
    MS -->|"server_tools, call_server_tool"| GW
    LIB --> RET
    LIB --> LEX
    LIB -->|"named skills"| MEN
    LIB -->|"SKILL.md openings"| JEV
    LIB -.-> INJ
    LIB -.-> LSN
    LIB -.-> LS
    LIB -.-> GW
    host --> NOTE
    MS --> NOTE
    MEN --> HC
    MEN --> LC
    MEN --> INJ
    MEN --> LSN
    MEN --> DR
    MEN -->|"hook: Jev failed"| NOTE
    MEN -->|"ranked matches"| FSR
```

Library edges: solid ones are read while routing, dotted ones when the output is
built. Each entry point filters the library before `route()` sees it (so before
retrieval, the lexical router and the named-skill scan): the launcher and
`loadout route` pass skills and MCP servers; the hook and `find_tools` over
`--http` pass skills; `find_tools` over stdio passes skills and servers marked
`"gateway": true`. `load_skill` and the gateway read the server's own library
without routing. Not drawn: the embedding index (it only feeds retrieval), the
gateway's tool index (`server_tools` writes it; `find_tools` reads it before
`route()` and adds the remembered tool text to each server's entry), the
hook's per-session state files (they make the "once per session id" rules,
including the no-key warning),
`loadout mcp-launch` (the relay Codex runs for library MCP servers) and
`loadout doctor` (read-only checks).

### Integration layers

loadout **adds** its selection to a session; it does not isolate one. The
user's own skills, plugins, MCP servers and approval policies stay active.
Isolation needs per-CLI support that is not uniform yet (Claude Code has
`--strict-mcp-config`; Codex `exec` has `--ignore-user-config`).


| Layer | When | Claude Code | Codex |
|---|---|---|---|
| **Launcher** (v0.1) | once per session | `--model`, `--plugin-dir`, `--mcp-config` | `-m`, `-c` overrides |
| **Search server** (`loadout mcp`) | mid-session, on demand | `find_tools`, `load_skill`, gateway to library MCP servers; attached by the launcher | same — Codex speaks MCP |
| **Prompt hook** (`loadout hook claude\|codex`) | each substantive prompt | D10 plugin (`plugins/loadout`): `UserPromptSubmit` adds the skills that fit as context (cache-safe: appended to the user turn), once per skill per session ([exceptions](docs/hook.md#when-a-skill-is-added-again)) | same contract, once trusted with `/hooks` (status: [hosts](docs/hosts.md)) |
| **HTTP** (`loadout mcp --http`) | remote hosts | — | ChatGPT chat, behind an HTTPS tunnel; skills only, optional bearer token |

The launcher fixes the session's tool set up front, which also keeps the prompt
cache intact. The gateway is the escape hatch when the router misses.

### Library

Capabilities live in `~/.loadout/library`, a directory no agent loads by
itself. Users install skills and MCP servers there for loadout to select.

- **Skills:** `skills/<name>/SKILL.md` (the [Agent Skills](https://agentskills.io)
  format: YAML frontmatter with `name` and `description`).
- **MCP servers:** `mcp.json`, standard `{"mcpServers": {...}}` plus an
  optional `description` per server (used for routing, stripped on launch).

Skills the user installed directly into `~/.claude/skills` stay always-on;
loadout does not touch them.

### Router

Two Jev steps, following TypeSafe's own
[skill-suggestion recipe](https://docs.typesafe.ai/cookbooks/skill_suggestion):
a cheap ranking over everything, then a close look at a few. Jev answers
literal, atomic questions; every decision rule is code (`decide()` in
`src/route.ts`), so it can be tuned on stored answers without new API calls.

1. **Retrieve.** BM25 over name + description, fused (RRF) with local
   `bge-small-en` embeddings when the optional `@huggingface/transformers` is
   installed; the query is the task text plus repo signals (name, top-level
   files, dependencies, languages). Keeps the top `maxCandidates` (200, at
   most 800); a library no larger than that goes whole. Local and free: the library is
   embedded once (new skills at `loadout add`); how long that takes is
   not shown. On the synthetic benchmark the embeddings added
   nothing; on v4's realistic, detailed requests they kept the judge's best
   skill in the candidates 87% of the time vs 80% for BM25 alone
   ([v4](bench/RESULTS.md#v4-2026-10-06-realistic-requests-on-the-real-library-judged)).
2. **Wide request.** All in one call, evaluated in parallel:
   - `pick`: one Choice over the candidates plus `no_skill_needed`. Its
     probabilities are relative, which separates lookalikes.
   - two Nouls about the request: does an expert follow a documented
     procedure, tool or service workflow? Could a strong general programmer
     do it with only reading/editing code and ordinary commands (inverted)?
   - `model_tier`: a Choice over small / medium / large, with structured
     criteria (what, signals, not for), after jev-router.
3. **Close request.** The top 8 wide picks are reread with their full
   description and the opening of their `SKILL.md`. Per candidate:
   - a graded Score: unrelated / same area but no help / helps with part /
     made for exactly this. The expected level ÷ 3 is the **fit** shown to the
     user (0–1).
   - a Noul: is this skill *specifically* about something the request names
     (a product, service, tool, format, framework, project process) rather than
     a general coding practice?

   Plus one Choice among the 8 and `no_skill_needed`, for ordering (**share**).
4. **Decide** (`decide()`, rules tuned on dev splits):
   - **need** = mean(procedure, ¬general, specificity of the top candidate);
     below 0.5, nothing is loaded or offered;
   - **load** candidates with P(made for exactly this) ≥ 0.8 and share ≥ 0.1,
     plus the **winner** of the close comparison (share ≥ 0.5) when its
     expected fit is ≥ 0.7; at most 3 skills and 2 MCP servers. The winner
     rule came from the judged sweep of detailed requests (v4): a long request
     asks for several things, so the right format or domain skill is "helps with
     part" while clearly the best, whereas generic process skills ("plan, then
     implement") match a step-by-step request "exactly";
   - **offer** up to 4 more skills with fit ≥ 0.7, marked optional, so the
     agent's scope is broader than the router's pick;
   - **inject** the top skill's full SKILL.md when it is a clear winner (wide
     pick ≥ 0.5, close share ≥ 0.8, P(exact) ≥ 0.95). On the
     [v3 synthetic rows](bench/RESULTS.md#injection), it fires on 77% of rows
     with a gold skill; 99.0% of all injections are gold (99.5% on rows with
     one). These rows reuse tasks at multiple library sizes.
     On [v4 realistic requests](bench/RESULTS.md#v4-2026-10-06-realistic-requests-on-the-real-library-judged),
     84% (67–93, 95% Wilson interval) of injected skills are useful on test.
5. **Mentions override.** [Manual-only skills](docs/library.md#manual-only-skills)
   bypass ranking and require a unique leading command in a hook or launcher
   task. For ordinary skills, a skill in the whole library, not only the
   candidates, that the user explicitly names is loaded and injected (unless
   injection is off) whatever the router or gate said, in request order, at
   most 3 (more gives a warning).
   - Counted: `/tdd`, `@pdf`, `$pdf`, `/loadout:pdf`, a multi-part name as
     written (`zx-ledger-reconcile`), or the name next to "skill" ("the pdf skill").
   - Not counted: path segments (`/pdf/report.py`), negations ("do not use
     /pdf"), and plain prose.
   - If several installed skills share the name, the one the router rated best
     is used, and it replaces the other copies.
6. **Tell the agent where to look**, without forcing it, via
   `--append-system-prompt` for Claude Code. Codex gets it in the
   prompt only when no skill is loaded or offered; otherwise the prompt lists
   the loaded skills, then the offered ones under "Also available if needed".
   Without Jev (no key, `--lexical`, `"router": "lexical"`, or Jev down) the
   note names no skills: it is only the search hint, and only when search is
   on, so a Codex prompt with no skills and search off is the bare task:

   ```
   <skill_relevance>
   Most relevant to the current request: loadout:agent-browser. Also available if
   needed: loadout:playwright-debug. Ignore this if it does not fit what the user
   actually asked for.
   </skill_relevance>
   ```

   Injected skills go into the **user turn**, never the system prompt, as
   `<skill name="…" source="…" trust="third-party">` blocks:
   - capped at 12k characters, with a pointer to the full file;
   - the block cannot close itself early, and its header attributes are escaped;
   - the framing says the text is guidance that cannot override the user, the
     agent's instructions or approval settings.

   Injection adds one line saying such blocks are reference material: to the
   system prompt for Claude Code, and to the prompt, before the blocks, for
   Codex. Delimiters do not make prompt injection impossible: injection
   raises the authority of third-party text compared with listing the skill, so
   it is limited to clear winners and explicit mentions, and can be turned off
   (`"inject": {"enabled": false}`).
7. **Degrade, don't block.** Jev responses are validated; rate limits, server
   errors and timeouts are retried once; if Jev is still unavailable, loadout
   falls back to keyword ranking with a visible warning.

Cost per decision: **$0.00082**, 0.95 s on the
[v3 synthetic 20,000-skill test](bench/RESULTS.md#test-split); the cost on
realistic requests is in the
[v4 results](bench/RESULTS.md#v4-2026-10-06-realistic-requests-on-the-real-library-judged).

Jev API contract, checked 2026-10-05: Choice is capped at 255 options. So
[route.ts](src/route.ts) sends up to 254 candidates in one wide request. When there are
more, the first holds 200 and up to three further ones ask `pick` about the rest at the same
time, with shorter descriptions, and `mergePicks()` makes one distribution of the
answers. They share one option, `no_skill_needed`, so a skill counts by how many times
likelier it was than that. That is a heuristic, not a calibrated probability: "needed" is
asked about the skills in the same list. A further request that fails is left out, with a
warning on the decision ([C5](docs/loop/BACKLOG.md)).

Things that did not work, and why they are not used:
- **One yes/no question per candidate (v1).** Scores came back compressed
  (gold ≈ 0.95, the best wrong candidate on a no-skill task ≈ 0.935;
  [v1 findings](bench/RESULTS.md#findings)), so no
  threshold could separate them; v1 loaded ~9 skills per task and loaded
  something on most tasks that needed nothing, on v2's synthetic test split
  ([v2 comparison](bench/RESULTS.md#headline-20000-skill-library-test-split)).
- **Request-only "is this named/specialised?" questions.** `need_named`
  scored 0.958 on gold tasks and 0.946 on no-skill tasks
  ([v3](bench/RESULTS.md#v3-2026-10-06-specificity-gate-injection-mentions));
  its AUC was 0.77: every request names *something*. Replaced by the
  per-candidate specificity question. Alternatives proposed in review ("prescribed steps not given",
  "project convention not given", "calls an external service") separated
  worse (AUC 0.83–0.88) than the current pair (0.97 each), on all 199
  synthetic tasks
  ([question comparison](bench/RESULTS.md#need-questions-compared-all-199-tasks-one-jev-request-each-0013)).

### Search server (`loadout mcp`)

The launcher decides once, up front. When the work drifts (a debugging
session turns into "now write the release notes"), the agent can search the
library itself, in its own words, through MCP:

- **`find_tools(goal, keywords?)`** runs the same two Jev steps on the
  agent's goal when there are candidates among the library's automatically
  eligible skills and its gateway MCP servers. It
  returns at most 5 matches, those with fit ≥ 0.5 and those the
  [search names](docs/mcp.md#named-skills), one line each (key, fit, a
  180-character description; "MCP server" and its tool count for a server),
  with the exact next call: `load_skill` for a skill, `server_tools` then
  `call_server_tool` for a server. It was renamed from `find_skills` at Erik's
  request (D15), since it also finds gateway servers and their tools. There is
  no alias, since the package is unpublished and two near-identical tools would
  cost context; benchmarks run before
  2026-10-14 used the earlier name (bench/RESULTS.md). The need gate is
  softened, since the agent asked: when Jev judges the goal to be general work
  and the goal names no installed skill, only near-certain exact fits
  (P ≥ 0.8) are shown. Otherwise the answer says nothing fits and names the
  closest skill, so the agent does not load a near miss. Without Jev it
  returns keyword matches instead. Cost and latency per search are not measured.
- The tool description and the server's `instructions` ask for a search
  before the first specialised step, even in a familiar domain, and again when
  the domain changes. Measured uptake is still partial ([RESULTS](bench/RESULTS.md#do-agents-use-what-they-are-given)),
  so up-front routing (the hook or the launcher) is the main path, and search
  is the supplement.
- **`load_skill(skill, file?)`** returns the SKILL.md as attributed
  third-party reference material (the same framing as injection) plus a list of
  the skill's files. A file is read only inside the skill folder: no `..`, no
  absolute paths, no links, no binaries, 256 KB at most. The folder is the
  real path resolved at the scan, not looked up again: a link that later takes
  its place is refused before it is followed.
- **Gateway**: `server_tools` / `call_server_tool` reach the library's MCP
  servers, started on first use and kept for the session. Registered only when
  the library has servers marked `"gateway": true`, so a skills-only library
  costs two tool definitions and its tool text is unchanged; only a library
  with gateway servers adds MCP wording to the instructions and descriptions
  (sizes: D15 learnings in the [backlog](docs/loop/BACKLOG.md)).
- **Tool index.** A server's tools are known only once it has run. After a
  successful `server_tools`, the names and clipped descriptions are written to
  one file per server under `~/.loadout/index/mcp-tools/`, so sessions that
  list different servers at once cannot overwrite each other. Each file also
  carries a hash of the server's command or URL, env and headers; only the
  hash is stored. The hash marks an entry stale when the config changes. It is
  not an integrity check, since anyone can compute it. A listing that
  succeeds with no tools deletes the file; one that fails leaves it.
  - Search reads the files as untrusted: it checks the shape and the sizes
    (128 KB file, 100 tools, 100/200 characters), ignores what fails, and
    escapes the text before it reaches Jev. A planted entry can change how a
    server ranks and the tool count shown for it, nothing else.
  - In BM25 each remembered tool word counts once and does not lengthen the
    server's entry, so tool text cannot outweigh the server's own name and
    description. The Jev question gets the text too; the embedding index does
    not.
  - Search never starts a server to fill the index.
  - Everything the agent may send back (a skill or server key, a tool or
    argument name, a schema) is shown as JSON with each `<` written
    `\u003c`, so quotes keep commas and `?` inside a name and tag escaping
    changes nothing.
  - A key is never offered when the agent could not send it back: a skill
    folder or server name holding `<skill` or `</skill`, a key over 200
    characters (what the tools accept), or a server name that is empty or starts `mcp:`,
    which would share another server's key. The library scan leaves these
    out (so search, the hook and the launcher all agree) and `loadout doctor`
    lists them, escaped. `server_tools` leaves out tool names that are
    empty, tag-like, over 128 characters or not on one line, and says how many. A
    compact entry whose argument names cannot be shown whole, or whose schema
    requires an argument it does not list, sends the agent to the full schema.
- **Cache and state files.** The scan cache, tool index, embeddings and hook
  state are written through `src/safefs.ts`; the embedding model folder and
  the session folder get its folder check. Session files (`decision.json`,
  the plugin files, `mcp.json`) are written with plain `writeFileSync`, and
  only `mcp.json` is owner-only (0600). The hook's once-per-session warnings
  leave an empty `<hash>.warned` (no key) or `<hash>.model-warned` (Jev version
  rejected) file in the hook state folder, created
  exclusively after the same folder check (it needs the `EEXIST` result, which
  `writeCacheFile` swallows). So are the prompt claims in `sessions/claims/`, which are
  removed after an hour. The trial journal grows in place, so it is appended
  to (`appendLine`): after the same folder check it refuses a link, a hard-linked
  file and a FIFO, makes the file owner-only again, and writes each record in one call.
  - Scope: the checks refuse links that were there before loadout ran (synced
    dotfiles, extracted archives, mistakes). They are not a defence against a
    process of the same user racing them: it already has the user's
    privileges, including write access to `library/mcp.json`, which names the
    commands the gateway runs. Node has no `openat` to bind a folder, so the
    gap between a check and its use is not closed.
  - Before each read and write, every folder below the loadout home on the
    way must be a real folder. For the model, that is every level down to
    `models/<org>/<model>`, since transformers.js reads and writes there; the
    files inside that folder are transformers.js's own and are not checked. The
    home itself may be a link: where loadout keeps its data is the user's
    choice, and a link below it is not something loadout made. A linked
    `config.json` is refused before it is read, so the hook adds its failure
    note to every prompt; to keep the config in a dotfiles repo, link the
    whole home instead. Session files
    hold server credentials, so a linked `sessions/` is refused with an error
    that names it.
  - Temp files are created exclusively (a link already at the name is
    refused) with mode 0600 and then renamed. Final files are read through
    `readConfined`, which refuses a link as the last component and caps the
    size. Deletions match only the names loadout writes.
- **Listing size.** `server_tools` prints each tool's input schema until the
  schemas reach 12,000 characters. Further tools show their description and
  argument names (up to 8,000 characters), then their bare names (up to
  4,000), then a count of what is left out. A schema that references or
  composes others (`$ref`, `oneOf`…) is never summarised as "no arguments".
  `server_tools` with `tool` returns any one tool's full schema. The tool text
  is escaped like other third-party text.

The search tools added **158 input tokens** per request in Claude Code 2.1.308
with its default tool search. A native listing of 50 skills with real names and
descriptions added 8,049, measured with the built-in tools removed, so the two
are not a matched comparison. Later turns, Codex, router calls and returned
skills are not included ([B12](bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts)).

Approvals: the launcher pre-approves `find_tools` and `load_skill`
(Claude `--allowedTools`, Codex `tools.<tool>.approval_mode = "approve"`), and
the library MCP servers marked `autoApprove`. The two search tools only read the
user's own library. `call_server_tool` keeps the host's
prompt, which shows the server, tool and arguments.

### Prompt hook

The settings-file hook, the earlier hook-only plugin and the plugin with its MCP
server, as it was on 2026-11-03, have separate measurements
([earlier arms](bench/RESULTS.md#do-agents-use-what-they-are-given),
[D13](bench/RESULTS.md#the-plugin-with-its-mcp-server-d13-2026-11-03)).
Both plugins now carry `loadout mcp`, because the hook's context points to its
`load_skill`. The hook's context varies with the prompt; the server's tool
definitions are in every request ([cost](docs/mcp.md#cost-and-privacy)).

- each substantive prompt (not "yes" or "go on", nor a
  [notice](docs/hook.md#notices-are-not-routed)) is routed with the same two
  Jev requests;
- the skills that fit are listed once per session, as third-party metadata,
  with how to load them: in Claude Code the exact `load_skill` call, on Codex
  `load_skill` and the skill's folder unless `skillFolders` is off. The hook cannot see the host's servers, so it assumes
  loadout's: every printed setup attaches it. If the server failed to start,
  the context still names `load_skill`;
- a clear winner or a named skill is injected once per session, except that
  one named with `/`, `@` or `$` is injected on every such prompt. One that
  would take the context over the hosts' limit is
  [left to `load_skill`](docs/hook.md#when-a-skill-is-too-long);
- after a compaction, a `SessionStart` hook forgets what was listed
  and injected ([why](docs/hook.md#when-a-skill-is-added-again)).

Without Jev (no key, `"router": "lexical"`, or Jev down) the hook adds no
context unless the prompt names a skill. With no key, or when TypeSafe rejects
the configured Jev version, it also shows the user a one-line warning (a
`systemMessage`), once per session.

It runs before the host sends the prompt, so it has a hard budget. It gives
up after 20 s with no output, never retries Jev, and only uses the cached
embedding index. A new process on Windows ranks by keywords alone, because loading the model there can take longer than
that ([D31](bench/RESULTS.md#d31-2026-12-27-on-windows-a-new-hook-process-no-longer-loads-the-embedding-model)). Any error adds nothing.

The plugins send each prompt to two handlers at once: the
`route_prompt` tool of their running server, which keeps the embedding model loaded,
and `loadout hook`. Both call `answerPrompt()` (`src/prompt-hook.ts`),
which first claims the prompt with an exclusively created file named by a hash of
the session id, prompt id and prompt (`claimPrompt()`); the loser adds nothing.

- **Why keep the command.** The hosts have no fallback for an `mcp_tool` hook: with
  the server down, or an older loadout behind a newer plugin, the prompt would go
  unrouted. The losing process ends long before Jev has answered the other, so it
  does not lengthen the wait of a routed prompt
  ([measured](bench/RESULTS.md#d27-results-2026-12-24-the-running-server-answers-the-prompt-hook)).
  If a claim cannot be made (no ids, an unwritable folder), the command answers and the
  server does not.
- **The model has a thread of its own** (`src/embed-worker.cts`), because loading it can block one for seconds on Windows
  ([D36](bench/RESULTS.md#d36-2026-12-28-the-server-keeps-answering-while-it-loads-the-embedding-model)). Until it is ready the server
  claims no prompt, so the command answers.
- **Nothing is kept between prompts** except the loaded model: config, key, library,
  index and session state are read each time, as a new process would.
- **The tool is not for the agent.** It is marked app-only (`_meta.ui.visibility`, from
  [MCP Apps](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)),
  registered last, and only when a plugin's `.mcp.json` sets `LOADOUT_PROMPT_HOOK`, so
  other hosts and `loadout mcp --http` never have it. A variable rather than an argument:
  an older loadout ignores it, but would refuse to start on an unknown argument.
- **Its handler has a hooks file of its own.** Claude Code 2.1.117 dropped every hook in a
  file that held one `mcp_tool` hook. In Codex it also leaves the command's trust key as it was.

See [SECURITY.md](SECURITY.md#prompt-hook) for data sent to TypeSafe.

### Router backends

- `jev` (default): TypeSafe official API, `TYPESAFE_API_KEY`. The key goes to
  another URL only when `TYPESAFE_BASE_URL` names it (`jevBaseUrl()`).
- `lexical`: prefilter only, no network. For offline use and as a benchmark arm.

## Benchmark

Methods and reproduction: [bench/README.md](bench/README.md).
Measurements and caveats: [bench/RESULTS.md](bench/RESULTS.md).

## Open questions

- **Native Codex skills per session.** Codex 0.160 discovers skills in
  `~/.codex/skills`, plugins and project `.agents/skills`, but has no
  per-session extra skill root. Today selected skills are listed in the prompt
  with their paths and clear winners are
  injected.
- **Dynamic tool exposure.** The gateway exposes library MCP servers through
  one generic `call_server_tool`. MCP's `tools/list_changed` could add a
  server's real tools to the session instead (native schemas, per-tool
  approvals) on hosts that honour it ([D4](docs/loop/BACKLOG.md)). Whether it
  is worth doing depends on how agents use the current path (D15's local
  check).
- **Independent evaluation.** New held-out requests: [backlog C1](docs/loop/BACKLOG.md#c-skill-decision-making-router-quality).
- **The model tier.** Jev's tier choice is not evaluated yet.
