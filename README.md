# loadout

[![CI](https://github.com/erik-hedstrom/loadout/actions/workflows/ci.yml/badge.svg)](https://github.com/erik-hedstrom/loadout/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

With a lot of skills installed, your coding agent may not see the one that fits
the task, or may not pick it. Codex CLI 0.176.0 and later
[lists only skill names and locations](https://learn.chatgpt.com/docs/build-skills#skill-descriptions-in-codex-cli)
by default. Claude Code
[drops descriptions](https://code.claude.com/docs/en/skills#skill-descriptions-are-cut-short)
once its list is over budget.

loadout is for people who use Claude Code or Codex with a large collection of
skills. It keeps them in a library of its own. On each substantive prompt, a
hook points the agent to the skills predicted to fit, or adds nothing. A clear
winner's full text goes in too, but only while the hook's text stays within
[10,000 bytes](docs/hook.md#when-a-skill-is-too-long); otherwise the agent gets a
pointer to it. The agent can also
[search the library](docs/mcp.md) itself. You keep starting `claude` or `codex`
as usual.

[Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev), a model
from TypeSafe, makes the prediction, so [your prompts go to its API](docs/hook.md#privacy).
A decision cost about $0.0012 in
[C1](bench/RESULTS.md#c1-2026-10-08-new-held-out-requests).

**Not proven:** that the finished work is better. A
[small pilot](bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)
did not show it.

**Measured in Claude Code, on long test prompts that each need a skill:** with 1,204
skills in its own listing, it opened a useful one in 0 of 20 runs on Haiku 5.5 and
0 of 10 on Sonnet 5.6. With loadout, a useful skill was opened or injected in 17 of
20 and 8 of 10. One added instruction to check the listing gave 9 of 20 on Haiku
([E25](bench/RESULTS.md#e25-c-which-skills-reach-the-agent)). How often this happens
in everyday use, and in Codex, is not known. [What is measured](#what-is-measured) ·
[Alternatives](docs/comparison.md)

## Quickstart

Needs Node 22.12+ and the `claude` or `codex` CLI. Jev routing needs a
TypeSafe API key. Without one, `find_tools` still searches locally by keyword
and the hook stays silent on ordinary unnamed tasks apart from a setup warning.
Until the npm package `@erik-hedstrom/loadout` is released, install from
the repository with these commands.

```bash
# 1. Install
git clone https://github.com/erik-hedstrom/loadout && cd loadout
npm ci && npm run build && npm link

# 2. Key and library
loadout init --key-file /path/to/typesafe-key.txt    # or export TYPESAFE_API_KEY
# Optional starter pack: loadout init --pack documents
loadout add https://github.com/obra/superpowers       # or `loadout audit --adopt`: copy the skills you have

# 3. Plugin, for the CLI you use
claude plugin marketplace add erik-hedstrom/loadout && claude plugin install loadout@loadout
codex plugin marketplace add erik-hedstrom/loadout && codex plugin add loadout-codex@loadout   # then trust its hooks in /hooks
```

- **After the release,** step 1 is `npm install -g @erik-hedstrom/loadout`.
  The command is still `loadout`, and the plugins in step 3 find it on `PATH`
  as before. `npx` does not put it on `PATH`, so a hook cannot use it.
- **Before step 2,** `loadout audit` estimates the size of each host's skill
  inventory before listing limits, at four characters per token. Actual
  prompts may omit descriptions or whole entries. For Claude Code it also
  gives the cached price per 1,000 listing tokens and the listing sizes to
  compare with loadout and its Jev calls; depending on the model, the listing's
  size and the session's length, loadout can cost more. It also lists
  configured MCP servers without counting their schemas. It only reads.
- **After step 3,** `loadout doctor` checks the key (one Jev call when Jev
  routing is on and a key is found), library, index and hosts, and prints a
  fix for each gap.
- **To update,** pull and build loadout first, then the plugin, then start new
  sessions: [Claude Code](docs/hook.md#claude-code), [Codex](docs/hook.md#codex-cli).
  Codex runs a new or changed hook only after you trust it again in `/hooks`.
- **Host checks:** Claude Code's Quickstart was walked once in a fresh home, on
  2026-11-03. The Codex plugin's hook is untested in a live model turn
  ([hosts](docs/hosts.md)).

After adoption, [hide the native listings with the printed snippets](docs/library.md#skills)
so loadout's hook and `load_skill` replace them.

Then start `claude` or `codex` as usual. Latency and setup details:
[the hook plugins](docs/hook.md).
In Claude Code, use `claude --debug-file /tmp/loadout-debug.log` and look for
`<skill_relevance>` or `<skill ` in the hook output; prompts no library skill
fits add nothing, so no marker appears
([debug log](https://code.claude.com/docs/en/hooks#debug-hooks)).

**Privacy:** with Jev enabled and a key set, the hook sends prompts in
every project to TypeSafe's Jev API with repository and skill details.
It skips short follow-ups such as "yes" and prompts with no routing candidates.
`"router": "lexical"` in
`~/.loadout/config.json` (under `$LOADOUT_HOME` when set) keeps prompts local.
What is sent, and from where:
[privacy](docs/hook.md#privacy).

## What is measured

All numbers, caveats and negative results: [bench/RESULTS.md](bench/RESULTS.md).

- **Better work: not shown.** In an 8-request, nominally blind pilot with
  Codex (gpt-6.1-sol, 6-minute cap), where the loadout arm got the judge's
  top skill, it won 4, lost 3 and split 1 (Wilson 95%: 22–78%, 14–69%, 2–47%)
  ([pilot](bench/RESULTS.md#is-the-work-better-outcome-pilot-2026-10-07)). On nine sessions
  of one user's real prompts in Claude Code, a blind judge preferred its work to
  work without skills in 4 of 7 decided comparisons on Sonnet 5.6 and 4 of 8 on
  Opus 5.6, counting those where it had shown skills ([C24](bench/RESULTS.md#c24-2026-12-26-on-one-users-real-prompts-half-got-a-helpful-skill-and-better-finished-work-is-not-shown)).
- **Choices, on new held-out requests** (201 in the test split, written by
  gpt-6.1-sol; provenance unverified) against a 1,262-skill library, judged
  by Claude Opus: a useful skill was loaded for 73% (62–81) of the requests
  that need one; 64% (55–72) of loaded skills were useful and 7% (4–13) would
  mislead (95% Wilson intervals; the last two ignore within-request correlation).
  On general business requests it loaded too readily
  ([C1](bench/RESULTS.md#c1-2026-10-08-new-held-out-requests)).
- **Do agents open the skills?** All runs were headless and capped at 4 minutes
  (Claude Code on Sonnet 5.5, also at 8 turns); intervals are Wilson 95%. With
  the Claude Code plugin as it was on 2026-11-03, Claude opened a useful skill in 3 of 10
  sessions (11–60%), and the hook injected a skill's full text in 6 of 10
  (31–83%); whether that text was followed is not shown. Since 2026-12-24 a skill that would
  take the hook's text over 10,000 bytes is pointed to instead
  ([D29](bench/RESULTS.md#d29-2026-12-24-injected-skills-stay-within-the-hosts-hook-cap)).
  An earlier hook-only
  plugin gave 0 of 10 (0–28%), and a settings hook with search 6 of 10
  (31–83%); no difference from either is established
  ([D13](bench/RESULTS.md#the-plugin-with-its-mcp-server-d13-2026-11-03)).
  When the launcher loaded a skill, Claude Code opened one in 9 of 10 sessions
  (60–98%) and Codex (gpt-6.1-sol) in 11 of 11 (74–100%)
  ([RESULTS](bench/RESULTS.md#do-agents-use-what-they-are-given)).
- **Tokens, on older hosts.** In October 2026, 50 skills added 8,049 input
  tokens to the first request in Claude Code 2.1.308 (Haiku) and 4,484 in Codex
  0.163.0 (gpt-6-luna), which still listed descriptions. loadout's search
  tools added 158 in Claude Code, in a setup that is not a matched comparison
  ([B12](bench/RESULTS.md#b12-results-2026-10-28-what-installed-skills-cost-per-request-on-current-hosts)).
  In November 2026, with the same 250 skills on Codex 0.163.0 (gpt-6-luna) and
  the hook and server attached by config, not the plugin, loadout used less
  effective input than the native listing in 16 of 20 paired runs (cached input
  weighted 0.1; median 6,225 tokens per run, range −55,897.8 to +33,997) and
  11,030 more output tokens in total. Jev cost was unrecorded. The quality
  screen passed, but an earlier judge had rated nine of the ten requests as
  needing no skill
  ([C15](bench/RESULTS.md#c15-results-2026-11-04-the-same-library-natively-and-through-loadout-on-codex)).
  Savings on today's defaults are not shown.

How it decides: [DESIGN.md](DESIGN.md). Security model: [SECURITY.md](SECURITY.md).
It works only through official extension points (plugins, hooks, MCP, CLI
flags) and never proxies an agent's API traffic.

## Use

```bash
loadout audit [--adopt]          # estimate installed skills' listing tokens; --adopt copies them to the library
loadout audit --usage            # count which MCP servers Claude Code connected and called, from local transcripts
loadout add <dir|github-url>     # add skills to the library
loadout list [--sources]         # show the library
loadout route "<task>"           # show the decision for a task
loadout setup <host>             # print setup for claude-code, codex, claude-desktop, cursor, opencode
loadout doctor                   # check key, library, index and hosts, with fixes
loadout mcp [--http]             # the library as an MCP server
loadout claude "<task>"          # launch Claude Code with one up-front decision
loadout codex "<task>"           # launch Codex with one up-front decision
```

- [The library](docs/library.md): adding skills and MCP servers, configuration.
- [The hook plugins](docs/hook.md): Claude Code and Codex, WSL, latency, privacy.
- [Library search over MCP](docs/mcp.md): `find_tools` and `load_skill`
  mid-session, a gateway to MCP servers you opt in (untested in a host), and
  setup per host.
- [The launcher](docs/launcher.md): `loadout claude|codex`, one decision per
  session: skills, MCP servers and a model tier. Tier-choice quality is not
  evaluated ([RESULTS](bench/RESULTS.md#threats-to-validity)).
- [Hosts](docs/hosts.md): what was checked in which host.

## Development

```bash
npm test
npm run typecheck
npm run dev -- route "<task>"
```

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). License: Apache-2.0.
