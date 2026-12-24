# Loadout handoff

## Current direction, 2026-12-24

Erik asked for the goals to be updated. The release and recurring loop
instructions further down are historical, and the relaunch stays paused.

**What loadout is for now:** getting the right skill used at the right moment,
from a library larger than the host will show. The first pitch, fewer tokens per
request, is a side effect with historical numbers, not the reason to use it.
**Better finished work is still not shown**, so the next work measures it.

What changed (sources read 2026-12-24):

| Then | Now | Effect |
|---|---|---|
| Hosts listed every description, so a large library cost tokens | [Codex CLI 0.176 and later](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli) lists names and locations only; [Claude Code](https://code.claude.com/docs/en/skills) drops descriptions past its budget | The saving shrinks and the risk of overlooking a skill grows |
| Discovery was assumed | [With 1,000 irrelevant skills added](https://arxiv.org/abs/2610.18522), loaded-skill recall fell from 73.6% to 27.4% | A real problem in that study's setup, at about our library size. Not measured in the stock CLIs |
| More skill use was taken as better work | [A study of 54 library settings](https://arxiv.org/abs/2612.26833) found that stronger routing changed behaviour without significant gains; [curated skills for the task](https://arxiv.org/abs/2602.12670) added 16.6 points | Opening a skill is not an outcome. Which skills are in the library may matter more than the router |
| Per-prompt Jev routing looked new | [Others do it](https://github.com/hussi9/skill-router), and one author [stopped after a week](https://github.com/shimo4228/jev-skill-router): 28 of 539 suggestions were followed | No "first" or "only" claims. What we can offer is honest measurement, one tool for both CLIs, and skills kept out of the host's listing |
| Results came from `jev-1.13.0` | `jev-latest`, our default, is [1.14.0](https://docs.typesafe.ai/models), and TypeSafe [expects to give deprecation notices for 1.13 and 1.14](https://typesafe.ai/blog/jev-1-16) | What users run is not what we measured (C17) |

### Live trials with Jev

Stages 0 to 2 run in order. Stage 3 is designed meanwhile. Jev is cheap (about $0.0012 per
decision in [C1](bench/RESULTS.md#c1-2026-10-08-new-held-out-requests)); the
scarce things are consent and evidence.

| Stage | Question | Starts when | Stop or change course if |
|---|---|---|---|
| 0. Version check (C17) | Does routing hold on a pinned, current Jev? | Now, at most $1 | Quality falls outside the earlier intervals: settle that first |
| 1. Shadow (D26) | On real prompts, how often does a fitting skill exist that the agent does not open? | D25 and D26 are merged, C17 has settled the version, and Erik installs the plugin in repositories he picks | Consequential misses are rare |
| 2. Live (D26) | Are surfaced skills used, and do they help? | Shadow shows misses worth fixing | Suggestions are ignored or mostly noise |
| 3. Outcome study (C18) | Does surfacing a skill improve finished work? | Erik approves its cost | Handing the agent the right skill barely beats the native setup: no router can then help |

Stages 1 and 2 send Erik's real prompts to TypeSafe, so he starts them. Thresholds
are fixed before each stage, in the item that runs it.

## Historical handoff, 2026-11-02 with later study updates

Read this first if you are joining the project, human or agent. Then read
[AGENTS.md](AGENTS.md) (rules), [docs/loop/ORCHESTRATOR.md](docs/loop/ORCHESTRATOR.md)
(how the multi-agent loop runs) and [docs/loop/BACKLOG.md](docs/loop/BACKLOG.md)
(what to do next).

> **After any gap, local state is stale.** The work lives on open PR
> branches, and `main` can look current while it is not. Before acting on
> anything here, follow [ORCHESTRATOR, Iteration protocol, step 1](docs/loop/ORCHESTRATOR.md#iteration-protocol).
> GitHub wins over these files.

## The one-paragraph version

In stock `claude` and `codex`, loadout uses Jev to add the skills predicted to fit
each substantive prompt, and its MCP tools let the agent search the library.
The `loadout claude|codex` launcher instead makes one decision per session:
skills, MCP servers and a model tier. It uses documented extension points. See [README.md](README.md)
for usage and [DESIGN.md](DESIGN.md) for the architecture.

## Where it stands

- **Repo:** https://github.com/erik-hedstrom/loadout, **public** since
  2026-10-12. Everything pushed, and every PR and comment, is public at once.
- **Version:** 0.1.0, not published. The npm name `loadout` is taken; Erik
  chose `@erik-hedstrom/loadout` on 2026-10-31 (the command stays `loadout`).
  A4 (#71) added the package and the release workflow, which acts only on a
  tag Erik pushes ([CONTRIBUTING](CONTRIBUTING.md#releasing)). It has not run.
- **Owner:** Erik Hedström (GitHub `erik-hedstrom`). Commits use
  `63313283+erik-hedstrom@users.noreply.github.com`.
- **Main snapshot (2026-11-02):** `86683d4`. It includes the Claude Code
  plugin carrying the MCP server (D13, #72; re-run completed in #76, compared
  in #79), the npm package and release workflow (A4, E5, #71), review follow-ups (#73), the
  C15 harness and preregistration (#69; the study ran later, #85), the follow-ups
  (#68, #70), A6's paste-ready audit adoption snippets (#66), B12's
  current-host listing harness and results (#67), the C14 A/B harness (#47)
  and its measurement fixes (#64, #65), B11's OpenCode harness (#57) and
  completed replacement pilot (#63), D21's cache-stable request prefix (#59),
  the separate caching track (#60), the production dependency patches (#61)
  and the docs-evidence pass (#62). Current work and review state:
  [BACKLOG](docs/loop/BACKLOG.md).

### What exists

Commands and integration: [README.md](README.md#use),
[hook setup](docs/hook.md) and [search setup](docs/mcp.md).
Router steps: [DESIGN.md](DESIGN.md#router).

### Evidence so far

All numbers, caveats, raw-result links and recorded costs are in
[bench/RESULTS.md](bench/RESULTS.md).

- **Measured:** [B12 on Claude Code 2.1.308 and Codex 0.163.0](bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts),
  [B1's fresh-session listing overhead](bench/RESULTS.md#b1-results-2026-10-07-what-installed-skills-cost-per-request) (historical),
  [C1's held-out skill decisions](bench/RESULTS.md#c1-2026-10-08-new-held-out-requests),
  [C13's repeated router baseline](bench/RESULTS.md#c13-2026-10-16-pure-jev-baseline-on-main),
  and [agent skill use](bench/RESULTS.md#do-agents-use-what-they-are-given).
  [Hook](bench/RESULTS.md#routed-prompts-with-the-library-scan-cache-d11-2026-10-12)
  and [WSL MCP startup](bench/RESULTS.md#mcp-start-up-under-wsl-d17-2026-10-15)
  timings have their recorded scope and limitations.
- **Better work: not shown.** The [eight-request outcome pilot](bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)
  does not establish an improvement. [C14's rerun with the measurement fixes](bench/RESULTS.md#c14-rerun-2026-10-26-codex-luna-with-the-fixes)
  compares loadout with a setup that has no skills: loadout added uncached
  input tokens on all three prompts and won the one prompt where it opened skills.
- **Screened on Codex:** [C15](bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex)
  served the same 250-skill library natively and through loadout. Loadout used
  less effective input in 16 of 20 pairs (median 6,225 tokens per run, the
  fixed native listing cost) and passed the preregistered quality screen on
  ten prompts. Quality retention in general, Jev cost and Claude are not shown.
- **Not shown:** [B7's configured-MCP overhead study](bench/RESULTS.md#b7-method-not-run-yet-what-configured-mcp-servers-cost-per-request)
  has not run; [model-tier choice](bench/RESULTS.md#threats-to-validity)
  is not evaluated. [B11's completed replacement pilot](bench/RESULTS.md#b11-replacement-pilot-2026-10-23-completed-2026-10-26)
  does not establish retained quality or size break-even; the full study is
  not completed.

## Pick up here

0. **Start with the [current order of work](docs/loop/BACKLOG.md#order-of-work-2026-12-24)** (2026-12-24). The list below
   is from November.
1. **The v0.1 ship bar** is in the
   [BACKLOG](docs/loop/BACKLOG.md#v01-ship-bar): a clean npm install, a live
   README walk in stock `claude` and `codex`, C15's headline, and a GIF.
   Items outside it wait until after v0.1.
2. **C15** (the same library natively and through loadout, on Codex) ran
   ([results](bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex),
   #85); the README headline follows from it. The Claude arm waits on a
   tool-less Codex judge (E12), so Claude quality stays not shown until
   cross-model validation.
   [Method](bench/RESULTS.md#c15-method-preregistered);
   [commands](bench/README.md#native-library-comparison-c15).
3. **The npm release** (A4, E5): Erik creates the `npm-release` environment and
   the `NPM_TOKEN` secret and pushes the tag; steps in
   [CONTRIBUTING](CONTRIBUTING.md#releasing).
4. **B11:** the replacement pilot completed. The 792-session full study is
   after v0.1; use its own output folder (never the pilot's).
   [Evidence](bench/RESULTS.md#b11-replacement-pilot-2026-10-23-completed-2026-10-26);
   [commands and handoff](docs/loop/B11-HANDOFF.md).
5. **Prompt caching:** [CACHE-TRACK.md](docs/loop/CACHE-TRACK.md) defines the
   boundary and [BACKLOG section F](docs/loop/BACKLOG.md#f-prompt-caching)
   holds the work queue. Complete cached-session savings remain not shown.

## How the work continues

The work continues as a loop in which Sol (Codex) builds and Claude reviews.
Cloud sessions fill in when local usage runs out. While Codex quota was out
(from 2026-10-31), Claude `worker` subagents built and `pr-reviewer` reviewed;
those PRs (#69 to #73) are marked unverified until a Codex review. The
topology, merge gate, prompts and budgets are in
[docs/loop/ORCHESTRATOR.md](docs/loop/ORCHESTRATOR.md). Shared state lives in
branches, PRs and `docs/loop/BACKLOG.md`.

## Goals for the loop

1. **Discovery that changes the work.** An agent with a large library uses the
   skill that fits, when it fits, and the finished work is better for it. Prove
   or disprove this in the stages above, against a well-kept native setup and
   not only against no skills. Opening a skill does not count as success.
2. **Quiet when nothing fits.** Requests that need no skill get none. Silence is
   part of the product: noise is why people remove tools like this.
3. **Ease of use, in the user's own CLI.** Get from zero to loadout running
   inside `claude` or `codex` in three commands, with no new command to
   start the agent. `loadout doctor` shows what is left to set up.
4. **A strong public portfolio.** The repo should read as serious
   engineering:
   - CI, a license, clean docs, reproducible benchmarks;
   - security reviews done and fixed;
   - honest results, negative ones included.

   The value created should be legible to a hiring manager in 60 seconds.

## Decisions only Erik can make (ask, don't assume)

**Decided:**
- Apache-2.0 (2026-10-07). Stay `erik-hedstrom`, not the considered
  `haesteining` alias.
- **Default CLIs first (2026-10-07, widened 2026-10-12).** loadout plugs into
  the stock `claude` and `codex` CLIs through their own extension points:
  the Claude Code plugin with its prompt hook (D10) and, since D13 (Erik,
  2026-11-01), the MCP search server, the Codex plugin with both, and MCP
  search. The plugin's install text says routed prompts go to TypeSafe.
  Asking people to start their agent through `loadout claude|codex` is a hard
  sell, so the launcher stays for benchmarks and power users, and
  launcher-only work is P2. Alternative hosts such as OpenCode or T3 Code get
  the generic MCP server; competing with them is out of scope. Verified for
  the Claude Code CLI only ([docs/hosts.md](docs/hosts.md)).
- **MCP first (2026-10-13), overtaken 2026-12-24.** MCP token cost led the
  backlog. Claude Code defers MCP tools by default, and Codex does where the
  model supports tool search, so discovery leads and
  B7, B8 and B9 are frozen ([BACKLOG](docs/loop/BACKLOG.md#order-of-work-2026-12-24)).
- **The launch-readiness review (2026-10-13) stays private.**
- **Open PR decisions settled on 2026-10-15.** B7: no ambient plugins (a
  fresh Claude home per run), Erik's personal subscription, and the Codex
  arms keep the real `CODEX_HOME` with the writes the plan prints. D15: the
  stated race scope is accepted.
- **npm name (2026-10-31).** `@erik-hedstrom/loadout`; `loadout` is taken.
  The command name stays `loadout`.
- **Public repo (2026-10-12).** The history was checked first (168 commits,
  without textconv): no key-shaped strings and no personal email, and the
  authors are noreply addresses. The one personal detail is the Windows
  username, in a since-deleted `.vitest/json/output.json`.

1. **After going public.**
   - Turn on private vulnerability reporting. It was off on 2026-10-12,
     although SECURITY.md links to it.
   - If you want one, add a security contact to SECURITY.md.
   - `bench/results/*-overhead` names your installed plugins and skills.
     They are public now; removing them from history would mean rewriting
     it.
   - Check whether Codex automatic review runs on PRs from outside
     contributors, which would spend your plan.
2. **Budgets.**
   - Cloud sessions: add `TYPESAFE_API_KEY` and network access to
     `api.typesafe.ai` and `huggingface.co` to the environment, if they should
     run real-Jev checks (D11).
   - Jev: more credit when the $10 runs out.
3. **Launch channels and timing.** Show HN, Reddit, X, LinkedIn, awesome
   lists. Agents draft; Erik posts.
4. **Study prerequisites and remaining decisions.** See
   [BACKLOG](docs/loop/BACKLOG.md) for C2's run prerequisites and the remaining
   review decisions. Stale cloud branches and worktrees stay until Erik decides whether to keep them.

## Setting up on the new Linux machine

```bash
git clone https://github.com/erik-hedstrom/loadout && cd loadout
npm install && npm run build && npm link          # Node ≥ 22.12 (developed on 24)
loadout init --key-file ~/keys/typesafe.txt       # the key file is NOT in git; keep it safe
sh bench/data/library.sh                          # rebuild the 1,262-skill library the results used (~10 min)
loadout doctor                                    # key, one Jev call, library, index, host setup
npm test && npm run typecheck
npx tsx bench/handwritten.ts                      # 18 hand-written checks against the real library (~$0.02)
```

Then install the agent CLIs (`claude`, `codex`) and redo the end-to-end
checks; see backlog item D1. Everything WSL-specific becomes dormant on a
native machine:
- `wslpath` translation;
- `wsl.exe` in generated configs;
- the Git Bash `//` path protection;
- the Windows working folder in `bench/invoke.ts`.

## Map

| Path | What |
|---|---|
| `src/route.ts` | Retrieval → wide/close Jev questions → `decide()` policy; mentions; lexical fallback |
| `src/launch.ts` | Session materialisation, Claude/Codex args, injection framing, host setup snippets, hook commands |
| `src/mcp.ts` | MCP server (stdio + HTTP), confined skill file reads, gateway |
| `src/hook.ts` | Per-prompt hook logic and session state |
| `src/relay.ts` | MCP transport relay |
| `src/diagnostic.ts` | Fixed-text transport diagnostics |
| `src/audit.ts` | Installed-skill listing and tool overhead audit |
| `src/doctor.ts` | Read-only setup check (`loadout doctor`) |
| `plugins/` | Claude Code and Codex plugins, each with the prompt hook and `loadout mcp` |
| `docs/hosts.md` | What works in which host, verified or not |
| `src/library.ts` | Library scan, safe `add` from dirs/GitHub, confined reads, sources |
| `src/jev.ts`, `src/embed.ts`, `src/prefilter.ts`, `src/retrieve.ts` | Jev client and validation, embeddings, BM25, fusion |
| `src/config.ts`, `src/cli.ts`, `src/repo.ts`, `src/types.ts` | Config, CLI, repo signals, types |
| `test/` | Module suites alongside `loadout.test.ts` (fake Jev client, real stdio MCP canary) |
| `bench/` | Benchmarks: synthetic (`route-bench`, `tune`), realistic (`sweep`, `expand`, `judge`), agents (`invoke`, `outcome`), probes |
| `bench/RESULTS.md` | Every result, with method and caveats |
| `bench/results/*` | Raw rows and judge files (committed, so results are reproducible) |
| `bench/data/` | Tasks, seeds, requests, hand-written cases, `library.sh` |

## Known issues and debt

- **Gateway approvals:** the gateway exposes library servers through one
  generic `call_server_tool`. Native per-tool approvals need `tools/list_changed`.
- **Host verification:** [docs/hosts.md](docs/hosts.md) tracks what is not yet
  verified per host.
- **Outcome evaluation:** the [original pilot](bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)
  used agent-invented inputs and inherited the user's Codex config. Better
  outcomes remain not shown; [C14's rerun](bench/RESULTS.md#c14-rerun-2026-10-26-codex-luna-with-the-fixes) compares only against
  bare, and the Claude arm waits on E12.
- **Router precision on new requests:** lower on C1's held-out requests than
  on v4's, with the numbers in
  [RESULTS](bench/RESULTS.md#c1-2026-10-08-new-held-out-requests), mostly on
  general business requests. Generic skills such as
  `frontend-ui-engineering` load on simple UI work (C4).
- **Tests:** `loadout.test.ts` still mixes modules (E3).
- **MCP start-up in Codex:** from `/mnt/c` through `wsl.exe`, `loadout mcp`
  misses Codex's grace for optional servers, so its tools join mid-session
  ([D17](docs/loop/BACKLOG.md)). The `--windows` TOML now sets
  `required = true`; plugin users have `mcp_optional_startup_grace_ms`
  ([search setup](docs/mcp.md#wsl-startup)).
