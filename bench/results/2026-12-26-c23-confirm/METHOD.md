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

## Corrections (dated)

- 2026-12-26, before any routing (which began at 01:50): Codex wrote the short requests of a batch first, so taking them in order and
  leaving the last ones as spares would have dropped the longest. `study.ts select` now takes them by a hash of the text.
- 2026-12-26, 02:12: the paid part had finished (routing 01:50 to 01:58, judging 01:56 to 02:11) when the instruction arrived to
  hold paid Jev calls until Codex's reviews of the merged pull requests have landed. Nothing was started after it. The rows are
  kept, and describe main at 4c506bb only.
- 2026-12-26, after the results: the judge gives a skill to 61 of the 300 requests (20%), not the assumed 43%, and to 30 of the 140
  full-length ones. With those sizes the whole rule passes 25% of the time if the versions are equal,
  in a simulation that draws every check on its own, at C21's rates
  ([power-actual.txt](power-actual.txt), `power.ts 61 299 30`), so a failure of check 4 or a silent guard says little.
  Checks 1, 3 and 4 share their requests and can only rise or fall together in part, so the real figure is probably higher. The same holds for the table under "Power".
- `replay.ts` decides from Jev's answers and leaves out skills the request names itself. One request, c23-ml-07, names scikit-learn, and both versions
  inject it. So the row "none needed: something injected" in `scores.md` counts 7 and 4, and the hook would have injected on 8 and 5. No check uses that row.
- `score.ts` prints "a loss is shown" when one check's interval lies wholly on the wrong side of zero under every counting. Here that is
  check 2, by 0.1 point; its two-sided sign test gives p = 0.065. Read it as borderline.

## F7 arm (planned and run 2026-12-26)

**Question.** Do 80 candidates and 4 reread skills, F7's arm A (`agent/f7-jev-tokens`, its
`bench/results/2026-12-26-f7-jev-tokens/METHOD.md`), hold on requests F7 was not chosen on? `jev-1.13.0`, gate 0.5, all else as shipped.

- **Requests:** the 360 short and the 140 full-length ones. About 6.5M tokens, $0.27.
- **Control:** the stored 1.13.0 rows, if routing is unchanged on the main it runs from (next section).
- **Ratings:** the plan was to route this before the second judge pass. That pass has run, so whatever F7 loads or offers that nobody has
  rated gets one more pass, with the same judge and prompt. Being rated apart from the earlier skills is a limit.
- **Rule** ([score-f7.ts](score-f7.ts)): checks 1 to 4 on the short form with the same margins and both countings, no one-sided sign-test loss
  on the full-length form, and at least 40% fewer tokens. Passing supports proposing the change; it changes no default.
- The control's scores were known when this was written; no F7 answer on these requests was.
- With 61 requests that need a skill, one or two lost requests more than gained can fail a check. A failure is not proof of a loss.
- **Result: does not pass** ([scores-f7.md](scores-f7.md)). The `SAME` case applied, on `main` at 9da50a0. Afterwards, not planned:
  [f7-losses.ts](f7-losses.ts) traces each loss to its place in the retrieval order.
- **The rating pass ran twice.** The first ran where loadout's library was empty, so the judge saw skill names and no descriptions or catalog.
  A review found it. The pass was repeated with the 1,262 skills, and only the repeat is kept. Two of the 15 ratings changed, neither to or
  from helpful, so no count did.

## Is the control still valid?

F7's arm had to run from the `main` that holds the review fixes, and the stored rows are its control only if that `main` sends Jev the same text and decides the same.

[same-routing.ts](same-routing.ts) checks this for $0. It scans the real library and compares each skill's key, name, description, excerpt and
eligibility for routing. Then it runs `route()` on the 500 requests with the stored 1.13.0 answers in place of the network, and compares every
request body the client would send and every decision. [routing-4c506bb.json](routing-4c506bb.json) holds the hashes for 4c506bb, where all 500
stored shortlists, loads and offers are reproduced. It does not cover `bench/sweep.ts` itself (F7's two options are its only change) or a change on Jev's side.
It says `DIFFERENT` after one character is cut from the description limit in `src/route.ts`.

`main` at 9da50a0 against 4c506bb, before F7's arm ran (2026-12-26, 13:58):

```
policy and limits: same
library: 1262 and 1262 capabilities, 0 differ
wide: 0 of 500 requests differ
close: 0 of 500 requests differ
decision: 0 of 500 requests differ
SAME: the stored rows remain valid.
```

Commands, in a checkout with the library (routing ran on WSL):

```bash
D=bench/results/2026-12-26-c23-confirm
npx tsx $D/same-routing.ts write /tmp/new-main.json && npx tsx $D/same-routing.ts compare $D/routing-4c506bb.json /tmp/new-main.json

CAP=1.30 bash $D/route.sh short-f7 jev-1.13.0 short.jsonl 0.042 0.21 --max-candidates 80 --shortlist 4
CAP=1.30 bash $D/route.sh full-f7 jev-1.13.0 full.jsonl 0.042 0.09 --max-candidates 80 --shortlist 4

npx tsx $D/study.ts f7 short
npx tsx bench/judge.ts $D/judge-short-f7 --blind-from $D/judge-short --model claude-opus-5-6 --requests $D/short.jsonl
npx tsx $D/study.ts f7 full
npx tsx bench/judge.ts $D/judge-full-f7 --blind-from $D/judge-full --model claude-opus-5-6 --requests $D/expand/requests.jsonl

npx tsx $D/score.ts > $D/scores.md      # C23, free
npx tsx $D/score-f7.ts > $D/scores-f7.md
npx tsx $D/f7-losses.ts > $D/f7-losses.md
```

Spent: Jev $0.958 on C23 and $0.276 on F7's arm, of a ceiling of $1.40. No run had a keyword fallback.
