# C5 method (written 2026-12-28, before any request for it is written, labelled or routed)

**Question.** In [C27](../../RESULTS.md#c27-2026-12-28-the-stricter-prompt-rule-loses-useful-skills-on-600-new-requests-so-it-stays-off) no useful skill reached Jev on 63 of 260 requests
that need one, because the local search left it out of the 200 candidates. Does asking Jev about the whole library show useful skills more often, without more needless ones?

**Status:** not run. The caps below wait for Erik.

## What is tested

- **Whole library.** `maxCandidates` goes from 200 to 1,000. The first request is the one sent today, with the best 200 of the local search. The rest go in further requests of up to 200 at the
  same time, with descriptions cut at 120 characters instead of 300. `mergePicks()` makes one distribution of the answers: all requests share the option "no skill needed", so a skill counts by how
  many times likelier it was than that. The best 8 go to the close request, as today. For 656 skills that is four wide requests instead of one.
- **A limit of 0.5.** Nothing is shown when the merged answer gives "no skill needed" more than half: Jev then thinks it likelier than not. In the study only `bench/score.ts` knows this limit (`noneLimit`).
  It goes into the product if it passes.

**How it was chosen.** On 123 of C23's requests, which earlier studies had used ([dev.md](dev.md), $0.56). Two description lengths and three limits were looked at, and before that ten
limits on each of Jev's two answers for the short length. 0.5 is not the best of them there: 0.3 keeps the same useful skills and shows fewer needless ones. It was taken because it has a meaning of its own, and C27 showed what a
limit chosen for its score is worth on new requests. Local alternatives were looked at first: keywords, embeddings, both, and both with the opening of each skill's instructions put the useful skills of C1 and C23 among
the 200 about as often as today (within 5 requests of 60 on C23's short form, and not better on every set).

## Requests

- **New ones.** Codex (`gpt-6.2-sol`, medium effort) writes them with C23's prompts and caller. It is shown nothing of the library. [plan.ts](plan.ts) gives each an id in the test split before it is written. Round 1 asks for
  330 in the five categories that needed a skill most often in C27 and 72 everyday ones (E25's six themes); round 2, only if too few need a skill, for 135 more.
- **C27's unused ones.** 250 requests were written and labelled for C27 and never routed: 21 need a skill, 229 do not. Their labels are used as they are, from the same judge and library.
- **Near-duplicates** of anything routed or kept earlier are removed, with C23's thresholds.
- **Labels before routing,** and ratings after it without saying which arm showed what: `judge.ts --pass blind` and `--pass rate` with `claude-opus-5-6`, as in C27.
- **Sample,** by a hash of the id: 180 that need a skill, and 250 that need none, of them 60 everyday. With fewer than 180 after round 2 all are routed; with fewer than 140 the study stops.

The categories are chosen, so the results are rates among requests that need a skill and among requests that do not, and mostly about documents, apps, web pages, media and data.

## Arms

Every request goes through `route()` twice, with 200 and with 1,000 candidates. Identical questions are asked once, so both arms rest on the same first answer. The rules are then replayed.

| Arm | Role |
|---|---|
| today | control |
| whole library, limit 0.5 | **primary comparison** |
| whole library without the limit; today's 200 with the limit | information: which half does what |

## Marks

Paired per request, 95% intervals (`pairedInterval` in `bench/lib.ts`).

| | Measure | Passes when |
|---|---|---|
| 1 | A helpful skill is shown when one is needed | the interval lies above zero |
| 2 | Something is shown when none is needed | the interval excludes a rise of 5 points |
| Veto | "Essential" requests with a helpful skill shown | fewer than today, as a net count |
| Veto | Requests with a misleading skill shown | they rise and the interval lies above zero |

- **Pass:** both marks, no veto, with missing ratings counted as misleading and as helpful. Then both changes become the default.
- **Fail:** the default stays, the result goes into RESULTS, and nothing is retuned on these requests. If mark 1 passes and mark 2 does not, Erik gets the trade-off to decide on.
- **Cost, tokens and quality together** (Erik, 2026-12-28: "The benchmarks should be a combination of cost reduction, token usage and quality."): the result gives Jev's tokens and dollars per prompt, the time of the
  wide step and the number of skills shown beside the marks. The expected price is $0.0022 of Jev per prompt instead of $0.0011. Claude's tokens, the bill and the finished work need the trial with Claude Code that comes after this.

**Chance of passing** ([dev.md](dev.md)): mark 1 about 94%, or 50% with one gain fewer and two losses per 63; mark 2 about 78%, or 50% with one more needless list per 60. These rates come from the requests
the design was chosen on.

## Caps

| Part | Expected | Cap |
|---|---|---|
| Jev, 430 requests, about 63,000 tokens each | $1.14 | $1.30 |
| Claude, about 390 labels and 430 ratings at list price, on the subscription | $4 | $8: $3 for the labels, $5 for the ratings |
| Codex, 18 calls in round 1 and 6 in round 2 | quota, not priced | 537 requests |

At a cap the work stops and Erik is told. Every call is written down as it starts and as it ends (`spend.ts`). Nothing heavy runs from 23:00 to 08:00, and mains power is checked before each run.

## Limits known in advance

- Requests written by a model. One user's library of 684 skills. One judge for need and ratings. Each request is the first of its session.
- The judge labels from the whole catalogue, so a skill the local search leaves out can count as useful. That is the point, but it also means that the judge's view of what helps decides mark 1.
- Libraries of more than 1,000 skills still lose what the local search ranks below that.
- The method was written after C27's misses were known, which is why the categories lean towards apps and web pages.

## Commands

`generate` runs on Windows, where Codex is signed in; the rest in a clone inside WSL, where the library is.

```bash
D=bench/results/2026-12-28-c5-whole-library
npx tsx $D/study.ts generate 1                                                        # Codex quota
npx tsx $D/study.ts select
npx tsx bench/judge.ts $D/labels --pass blind --model claude-opus-5-6 --max-usd 3     # Claude quota
npx tsx $D/study.ts sample                                                            # or: generate 2, select, judge, sample
npx tsx $D/study.ts route                                                             # paid; again if it says some are left
npx tsx $D/study.ts union
npx tsx bench/judge.ts $D/ratings --blind-from $D/labels --pass rate --model claude-opus-5-6 --max-usd 5   # Claude quota
npx tsx $D/study.ts score
```
