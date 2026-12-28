# C27 method (written 2026-12-27, before any request is written, labelled or routed)

**Question.** On requests nobody has tuned on, does the prompt rule of C26 (`promptRule` with `none` 0.2 and `fit` 0.6, "P60" below) show as many
useful skills as today's rule and fewer needless ones? If it passes, P60 becomes the default for prompts. It was chosen after about 110 tried
rules, on requests used before, test splits included, so those cannot confirm it.

**Status:** run on 2026-12-28, from 01:40 to 02:21 because Erik moved the start forward. **It failed** mark 1 and the veto on essential requests, so today's rule stays
([scores](scores.md), [result](../../RESULTS.md#c27-2026-12-28-the-stricter-prompt-rule-loses-useful-skills-on-600-new-requests-so-it-stays-off)). Below is the plan as it was before the run. Nothing is chosen or tuned on these requests, whatever the outcome.

**The library, changed on 2026-12-28 before any request was written.** Erik took 578 of its 1,262 skills out, because his projects do not need them: Google Cloud, .NET, Azure, Lark, video and
image generation, Obsidian, `lllllllama/rigorpilot-skills`, and K-Dense's science skills except `experimental-design` and `arbor`. That leaves 684 ([library.tsv](library.tsv), with the
commit of each), of which the router and the judge see the 656 that are not manual-only. Of the 191 requests in C23's short set and C1 that needed a skill, 177 still have one from the judge's blind list. The plan below is unchanged.

## Requests

- **Writer.** Codex (`gpt-6.2-sol`, medium effort), with C23's prompts, caller and isolation ([generate.ts](generate.ts),
  [limits](../2026-12-26-c23-confirm/METHOD.md#requests)). It sees nothing of the library and none of the earlier sets. For a category's second and later calls
  it is shown the requests it wrote for that category.
- **Ids first.** [plan.ts](plan.ts) gives every request an id before it is written, and uses only ids that `splitOf` puts in the test split.
- **Rounds.** At most 1,200 are asked for, in three rounds of 600, 300 and 300. A call that returns more is cut to the number asked for, and one that returns fewer is
  accepted. Round 1 has 120 everyday requests (E25's six themes) and 480 in C1's 17 categories. It
  leans towards the categories that needed a skill most often in C23 and C1, and rounds 2 and 3 use only those. The next round is written only if the labels so far cannot
  fill the sample below: fewer than 260 requests that need a skill, or too few that need none outside the everyday themes, which only round 1 has. Categories are never
  changed after routing has begun.
- **One form.** The short form with C23's mix of lengths: a quarter under 15 words, half 20 to 45, the rest 45 to 80.
- **Near-duplicates** of anything routed earlier (v4, C1, the synthetic tasks, E25, C23) or already kept are removed by C23's
  [similar.ts](../2026-12-26-c23-confirm/similar.ts) and its thresholds. So is a request with a key-like string in it, because the routed rows are stored redacted and would
  no longer match the labelled text.
- **Labels before routing.** `judge.ts --pass blind` with `claude-opus-5-6` says for each request whether it needs a skill, and which ones help. Claude wrote none of
  the requests. Its catalog holds skills only, as in the prompt hook, and no manual-only ones, because the router cannot pick them.
- **Sample** ([plan.ts](plan.ts) `sample`), by a hash of the id: 260 that need a skill; 340 that need none, of them 100 from the everyday themes. If the everyday themes have fewer
  than 100, others fill the gap. If after round 3 the others have too few, more everyday requests do. The mix is chosen, so the
  results are rates among requests that need a skill and among requests that do not. They say nothing about how common either is.

| Requests that need a skill | What happens |
|---|---|
| 260 or more | 260 are routed |
| 200 to 259 after round 3 | all are routed, and the lower chance of passing is stated |
| fewer than 200 after round 3 | stop and tell Erik. No mark is loosened |

If fewer than 340 need none after round 3, all of them are routed and the number is stated.

## Routing and ratings

- Each of the 600 is routed once on `jev-1.13.0` and once on `jev-1.16.0` with [prompts.ts](prompts.ts) on the real library's skills, from the `main` of that day. It always
  asks both Jev requests and stores both answers. The rules are then replayed on them.
- **One setup.** Labels, both versions and ratings must see the same library: each step stores a hash of the skills' names, origins, descriptions and openings, and the next one refuses
  another. `prompts.ts` also stops on an empty library, on other retrieval settings than the defaults, on changed or uncommitted code in `src/`, on a request that cannot be
  embedded, and when either of Jev's two answers comes from another version than it asked for.
- **Failures.** A start that leaves requests without a Jev answer ends with an error, and a second one asks once more for each of them. What is still
  missing is left out and counted. On 1.13.0 that is a request whose 1.13.0 answer is missing; in the comparison with 1.16.0, one that lacks either. The union for the ratings is only
  made when both versions are finished.
- **Ratings**, after routing: one list per request with everything any arm shows and everything the blind pass named, in an order from a hash. The judge rates each skill once: helpful,
  neutral or misleading (`judge.ts --pass rate`). It is not told the label, the blind list, or which arm or version showed what. Only these ratings count; being on the blind list does not.
- A skill keeps its first valid rating. One that an answer left out, or rated twice, is asked for once more, alone. What is still missing is scored twice, as misleading and as helpful, for both rules alike. Marks and vetoes must pass both times.

## Arms

| Arm | Jev | Rule | Role |
|---|---|---|---|
| today | 1.13.0 | what loadout ships | control |
| P60 | 1.13.0 | need at least 0.5, "no skill needed" at most 0.2, at most 3 skills with a fit of at least 0.60 ([in full](../../RESULTS.md#c26-2026-12-27-a-stricter-rule-for-prompts-shows-fewer-needless-skills-on-old-requests-not-confirmed-off-by-default)) | **primary comparison**, on the same Jev answers as the control |
| B50 | 1.13.0 | P60 with a fit of at least 0.70 | information |
| P60, need 0.4 | 1.16.0 | P60 with a need score of at least 0.4 | read only if the primary comparison passes |

## Marks

Paired per request, 95% intervals (Newcombe's method 10, `pairedInterval` in `bench/lib.ts`). [bench/score.ts](../../score.ts) computes them.

| | Measure | Passes when |
|---|---|---|
| 1 | A helpful skill is shown when one is needed | the interval excludes a loss of 5 points |
| 2 | Something is shown when none is needed | on at least a third fewer requests, and the interval is below zero |
| Veto | "Essential" requests with a helpful skill shown | P60 serves fewer of them than today. A net count on purpose: one lost and one gained cancel out, and the result names both |
| Veto | Requests with a misleading skill shown | they rise and the interval lies above zero |

- **Pass:** both marks, no veto, under both ways of scoring missing ratings.
- **A pass that is still a loss.** Mark 1 tolerates a small one: with 180 served by both, 0 only by P60, 7 only by today's rule and 73 by neither, the interval is -4.8 to -0.7 points and passes. If the
  whole interval is below zero, the result is published as a loss, and Erik decides before the default changes.
- **Fail:** today's rule stays, the result goes into RESULTS, and nothing is retuned on these requests.
- **Claims.** A pass supports "fewer needless skills, fewer Jev tokens, and no more than 5 points fewer useful skills". It says nothing about the finished work.

**Chance of passing** ([power.ts](power.ts), [output](power.txt); 20,000 simulated studies, at P60's rates on C23's short requests and C1's test split: 4 useful ones gained and 4 lost of 146). Those requests
helped to choose the rule, so the first column is optimistic. Mark 2 passes in practically every run. On the stored requests P60 loses none of the 16 essential ones, but that veto allows no net loss at
all. The second row of each pair shows what happens if essential requests are lost as often as the others.

| Requests that need a skill | | At those rates | if P60 loses none | twice as many | three times as many |
|---:|---|---:|---:|---:|---:|
| 260 | mark 1 | 91% | 100% | 26% | 2% |
| | with the essential veto | 64% | 100% | 16% | 1% |
| 230 | mark 1 | 88% | 100% | 24% | 2% |
| | with the essential veto | 64% | 100% | 15% | 1% |
| 200 | mark 1 | 84% | 100% | 22% | 2% |
| | with the essential veto | 62% | 100% | 15% | 1% |

So the chance is about 64% to 91% if the rule is as good as it looked and the new requests are like the old ones, and a failure is not proof that P60 is worse. These rates come from the library of 1,262 skills;
what they are with 684 is not known, because Jev was never asked about that one. The interval says whether a loss is shown. The veto on misleading skills is
not simulated: P60 showed them on far fewer requests in every stored set.

## Beside the marks

- **For information:** B50, and the arms on 1.13.0 by need group, for the everyday themes and by length (`study.ts aside`). It prints nothing about 1.16.0 unless asked.
- **1.16.0**, only if the primary comparison passes: P60 with need 0.4 on 1.16.0 against today's rule on 1.13.0, with the same marks. A pass is not enough to move the default. C13's synthetic libraries of
  5,000 and 20,000 skills must also show something on at most 3 of the 20 test tasks that need nothing, at each of the two sizes, with P60 and need 0.4 on 1.16.0 (`study.ts synthetic`). A task
  without an answer counts as one where something is shown. That run is a separate part of the budget. The version is Erik's decision.
  - The libraries can be rebuilt: a copy of their source files is kept on Erik's laptop, not in git. The keyword arm, which needs no Jev, gives the stored top ten on 180 of 180 test rows checked
    (130 at 1,000 skills, 25 each at 5,000 and 20,000; 2026-12-27).
- **Erik's own prompts from C24** (44), on both versions with the wide answer stored ([prompts.ts](prompts.ts)), then labelled and rated by the same two passes, in a private folder laid out like this one. Descriptive: these prompts helped to
  choose P60. The text, the answers and the judge's notes stay in that folder. Only ids, counts and skill names are published.

## Caps and stopping

| Part | Expected | Cap |
|---|---|---|
| 600 requests on both versions, about 34 million tokens | $1.44 at $0.042 per million; $1.08 until 2026-12-31, while 1.16.0 costs half | $1.88 |
| C24's 44 prompts on both versions | $0.11 | $0.12 |
| Optional: the synthetic check, 260 tasks on 1.16.0 | $0.25 to $0.31 | $0.35 |
| Claude, up to 1,200 labels and 600 ratings, one call at a time | $9 to $45 at list price, on the subscription | $45: $28 for the labels, $14 for the ratings, $1.50 for each on C24's prompts |
| Codex, up to 53 calls | quota, not priced | 1,200 requests |

- **Jev.** Every call is written down when it starts and when it ends (`jev-calls.jsonl`, [bench/spend.ts](../../spend.ts)), so failed decisions, retries and stopped runs count. A call that
  gave no token count is estimated at 25,000 tokens, more than any stored so far, and 1.16.0 is counted at the full price. No request starts once the cap is reached, so it is passed by
  one request at most, and in the synthetic run by the three in progress.
- **Claude.** `judge.ts --max-usd` does the same with the list price that Claude Code reports per call (`judge-cost.jsonl`), written down before the answer is checked. A call that gave no
  price, also one with a usable answer, is estimated at $1.
- **At a cap** the work stops with an error and Erik is told. The scripts refuse to sample with a label missing, to rate with a route missing, and to score with a rating missing that has not
  been asked for twice. On a usage limit the work also stops, and goes on later from the stored rows. The synthetic run cannot go on: it has one start, and another needs Erik.
- Mains power is checked before each run. Nothing heavy runs on the laptop from 23:00 to 08:00 unless Erik asks for that run: on 2026-12-28 he asked for this one from 01:57 the same night.
- The judge prints how many skills are in its catalog. It must be the real library without its manual-only skills. In F7 one pass ran on an empty library.

## Limits known in advance

- Requests written by a model are not real prompts. The library is one user's.
- One judge, a Claude model, gives both the need label and the ratings.
- Each request is the first of a session. In a real session a skill is listed once.
- Skills that a prompt names itself are added by the hook whatever the rule says, and are not in these counts.

## Commands

All in one clone of `main` made inside WSL, where the library is. Git there sees a checkout made by Windows as changed, which `prompts.ts` refuses. The exception is `generate.ts`: it needs a
signed-in Codex, which on 2026-12-27 only Windows had. It then runs in a Windows checkout of the same commit, and its `raw/` is copied into the clone. Free unless marked.

```bash
D=bench/results/2026-12-27-c27-confirm
npx tsx $D/generate.ts 1                                                                # Codex quota
npx tsx $D/study.ts select
npx tsx bench/judge.ts $D/labels --pass blind --model claude-opus-5-6 --max-usd 28      # Claude quota
npx tsx $D/study.ts sample                                                              # or: generate.ts 2, select, judge, sample
npx tsx $D/prompts.ts --model jev-1.13.0                                                # paid; again if it says requests are left
npx tsx $D/prompts.ts --model jev-1.16.0                                                # paid; again if it says requests are left
npx tsx $D/study.ts union
npx tsx bench/judge.ts $D/ratings --blind-from $D/labels --pass rate --model claude-opus-5-6 --max-usd 14   # Claude quota

P60='{"promptRule":{"none":0.2,"fit":0.6}}'
npx tsx bench/score.ts $D/jev-1.13.0 --policy "$P60" --against $D/jev-1.13.0 --labels $D/labels --labels $D/ratings --rated-only
npx tsx $D/study.ts aside

# C24's prompts, beside the study. PRIVATE is C24's folder, outside the repository.
npx tsx $D/prompts.ts --private $PRIVATE --model jev-1.13.0                             # paid; the same for jev-1.16.0; again if it says requests are left
npx tsx bench/judge.ts $PRIVATE/c27/labels --pass blind --model claude-opus-5-6 --max-usd 1.5   # Claude quota
STUDY_DATA=$PRIVATE/c27 npx tsx $D/study.ts union
npx tsx bench/judge.ts $PRIVATE/c27/ratings --blind-from $PRIVATE/c27/labels --pass rate --model claude-opus-5-6 --max-usd 1.5
STUDY_DATA=$PRIVATE/c27 npx tsx $D/study.ts aside

# Only if the primary comparison passes:
npx tsx bench/score.ts $D/jev-1.16.0 --policy '{"promptRule":{"none":0.2,"fit":0.6},"need":0.4}' --against $D/jev-1.13.0 --labels $D/labels --labels $D/ratings --rated-only
npx tsx $D/study.ts aside jev-1.16.0
npx tsx bench/route-bench.ts --arms loadout --sizes 5000,20000 --split test --model jev-1.16.0 --max-usd 0.35   # paid, optional, needs data/corpus.jsonl and popular.jsonl
npx tsx $D/study.ts synthetic bench/results/<that run>
```

The free steps were run on a copy of C23's rows before this was committed. `aside` and `score.ts` gave C26's counts for them, `select` removed a planted near-duplicate, and `sample` was tried on made-up labels. `prompts.ts` and the judge's two passes have run only in tests, against stand-ins. The generator has not run.
