# C23 method (written 2026-12-26, before any of its paid runs)

**Question.** On requests nobody has tuned on, can loadout's default move from `jev-1.13.0` with a need
gate of 0.5 to `jev-1.16.0` with a need gate of 0.3 without becoming worse? The candidate was fixed by
C21; [#107](https://github.com/erik-hedstrom/loadout/pull/107) holds the change. Nothing is tuned here, so
the dev/test split has no role and every request counts. This study does not change the default.

**What a switch would buy.** Not quality: C21 found no gain. `jev-1.16.0` costs half until 2026-12-31 and
the same afterwards, for the same tokens. It is the version with a guaranteed lifetime. So the burden of
proof is on the candidate: "not shown to be worse" is not enough, the data must exclude a loss
larger than the margins below.

## Requests

- **Writer.** Codex (`codex-cli` 0.180.0, `gpt-6.2-sol`, described as the "fast, go-to model", medium
  effort). C1 used `gpt-6.1-sol` at high effort. It runs in an empty temporary folder without user config, rules, plugins, web
  search or the list of installed skills, and is shown nothing of the library or of earlier requests.
  Limits: the CLI has no switch for the user's global `AGENTS.md` (general engineering rules that name
  three skills), so that text is in its context; and an exec tool stays on (backlog E12). The script counts tool use.
- **300 seeded requests**, by C1's process: the same 17 categories, glosses and counts, and
  the same prompt with one line changed, the length (below). Then the unchanged [expand.ts](../../expand.ts)
  prompt writes the full-length form of each.
- **60 everyday requests**, 10 in each of E25's six themes, with E25's prompt unchanged: ordinary
  work that needs no documented procedure, special format or named product.
- **Near-duplicates** are removed before any routing, by [similar.ts](similar.ts): at least 0.40 of the content words
  shared (Jaccard), or a cosine of at least 0.85 between local bge-small embeddings, against the v4 and C1 seeds and expansions, the
  gold tasks, E25's everyday requests, and the requests already kept. Codex writes about 15% spares, which replace removed
  ones in order. On C1's seeds against v4's these thresholds would have removed about 2%.

## Which form decides

**The short form decides.** People type short prompts: E25 A took this up because C1's full-length
requests have a median of 100 words, and Erik's own prompts have a median of roughly 25 to 45 words (his figure, not measured here).
C1's seeds (median 17 words, longest 31) are shorter than that, so the length line asks for
a quarter under 15 words, half between 20 and 45, and the rest between 45 and 80.

**The full-length form guards.** The losses C21 saw (injections 9 and 8 against 18 of 84, useful loads or
offers 61 and 60 against 67 of 84) were on full-length requests only. Routing all 300 in both forms would pass the cap,
so 140 of the 300, the first by a hash of the id, are also routed full-length in both arms.

## Arms and runs

| Run | Requests | Expected Jev cost |
|---|---:|---:|
| `jev-1.13.0`, short (control, gate 0.5) | 360 | $0.42 |
| `jev-1.16.0`, short (candidate, gate 0.3) | 360 | $0.21 |
| `jev-1.13.0`, full-length | 140 | $0.17 |
| `jev-1.16.0`, full-length | 140 | $0.08 |
| `jev-1.16.0`, short, again | what is left, at least 50, first by hash | $0.03 or more |

- The real library (1,262 skills), `bench/sweep.ts`, main at 4c506bb, on WSL, concurrency 2. The gate is applied
  offline with `decide()` on the stored answers; every other policy value is the shipped one.
- **Keyword fallbacks** (slow or failed Jev) are rerun once and the count is reported. A request that
  still has no answer in one arm is left out of the comparison in both.
- The second 1.16.0 run only measures how much answers vary. It never enters the rule.

## Labels

- `bench/judge.ts`, Claude backend, `claude-opus-5-6`, one call at a time. Claude did not write the requests. The blind
  pass labels all 360 short requests, and separately the 140 full-length ones, because an expansion can
  need other skills than its seed.
- **The judge does not see which system chose what.** Its second pass gets one alphabetical list per request with
  everything any run loaded. A third pass does the same for skills that were only offered and are still unrated, so that
  "loaded or offered" does not depend on guesses. A rating wins over the blind list, as in C17.
- "Needs a skill" is the blind label, for the 300. The 60 everyday requests count as needing none by
  construction; the result without those the judge disagrees on is reported.
- What stays unrated is counted twice, as not useful and as useful.

## Decision rule

Paired per request, first 1.16.0 run against 1.13.0. Intervals are 95% for a paired difference (Newcombe's method 10,
[stats.ts](stats.ts)). **The switch is supported only if checks 1 to 4 all pass, each under
both countings, and the guard does not veto.** Otherwise the result is "do not switch".

| | Short form | Passes when |
|---|---|---|
| 1 | Skill needed: a useful skill is loaded | the interval excludes a loss of 10 points |
| 2 | None needed, the 60 everyday requests included: something is loaded | the interval excludes 7.5 points more |
| 3 | Skill needed: a useful skill is loaded or offered | the interval excludes a loss of 10 points |
| 4 | Skill needed: a useful skill is injected | the interval excludes a loss of 10 points |
| 5 | Guard, full-length, skill needed: 1, 3 and 4 again | none loses requests by a one-sided sign test at p < 0.05 |

The guard is one-sided because C21 named the direction. Its ratings count unrated skills as not useful; the other counting is reported. The margins are judgements: in C21, 10 points is about a
sixth of the useful loads, and the injections there fell by 11 points. All checks must pass, so testing several
does not make a wrong switch more likely.

**Power** ([power.ts](power.ts), [output](power.txt); 20,000 simulated studies at C21's rates, assuming 43% need a skill):

- If the versions are equal, the whole rule passes 62% of the time (check 1 95%, 2 86%, 3 90%, 4 88%, guard 96%).
  **A failed rule is therefore not proof that 1.16.0 is worse**; the output says whether a loss is shown.
- If the short form lost what the full-length form lost in C21, the rule would pass 1% of the time. If only the
  full-length form does, the guard vetoes 69% of the time and the rule still passes 20%.
- If useful loads really fall by 10 points, check 1 passes 3% of the time; by 5 points, 34%.

[score.ts](score.ts) computes the rule. It was run once before this commit, on C1's stored answers, and gives C21's
published counts. Other gates and everything under "Beside the rule" are exploratory.

## Caps and stopping

- Jev: $1.00 in total. No run starts that could pass $0.97 with what the finished ones cost.
- Claude: $9 at list price (subscription quota). On a usage limit the judging stops; `judge.ts` resumes from its rows.
- Codex: quota only, not priced.
- Mains power is checked before each batch, and everything stops by 05:00.

## Limits known in advance

- Requests written by a model are not real prompts. The library is one user's.
- Whether better or worse loads change the finished work is not measured.
- One judge rates everything. A list with more skills in it may make each look less needed; that affects both arms alike.
