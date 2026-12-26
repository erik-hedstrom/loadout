# F7: fewer Jev tokens per routed prompt

Written 2026-12-26, after the offline part and before any paid call. Corrections are
appended below with a date.

## Question

A routed prompt costs about 28,000 Jev input tokens. How many of them can go without
losing the useful skills loadout finds?

## Seen before this was written

- [offline.md](offline.md), from [offline.ts](offline.ts): C1 dev only (99 requests, 44
  need a skill), answers stored by C1, C13 and C17, no Jev calls. The arms below were
  chosen with it in view, so they are not a blind choice.
- While checking file formats, token totals of whole stored sweeps (C1 test included) and
  one stored row, `c1-web-02`, were printed. No C1 test result was read or used.

TypeSafe's [models page](https://docs.typesafe.ai/models) (read 2026-12-26): input is
billed per token, output is free, the state is read once per request, 429 is the only rate
rule given. No page in its `llms-full.txt` names a price for cached input, a batch
discount or a tokenizer. So the only way to pay less is to send less.

## Rule for the arms (at most two)

Both keep retrieval, the two requests and the policy.

- **Reread skills (both arms):** the smallest shortlist at which, in C17's 1.13.0 run
  (gate 0.5) and both 1.16.0 runs (gate 0.3), no request loses its useful load or its
  last useful load-or-offer in replay. That is **4** (now 8); 3 loses one in a run of 1.16.0.
- **A, settings only:** the smallest of 25, 40, 60, 80, 100 and 150 candidates at which
  no stored run, of five on 1.13.0 and two on 1.16.0, loses more than one request's
  useful load to the cut. That is **80** (now 200).
- **B, one constant as well:** the smallest number at which no 1.13.0 run loses any
  useful load, **100**, with each description in the wide request clipped at 150
  characters instead of 300. Half is a judgement: stored answers cannot show what a
  shorter text loses, which is why it is worth a paid arm.

Estimated tokens per prompt: control 28,100, A about 12,800, B about 11,000.

Not chosen, and why:
- 60 candidates: 2 or 3 of 30 useful loads sit below the cut.
- Leaving out the close request when the wide one favours "no skill needed" at 0.5 or
  more: a new rule in code. It would have skipped 29 of 99 with no useful skill lost. It
  is replayed on the paid rows at no cost, as a description only.
- Sending each reread skill's text once instead of three times: it rewrites every close
  question, so nothing stored says what it does.
- Dropping the hook's unused `model_tier` question: about 265 tokens, 1%.
- Dropping the `trust` label per candidate: it is part of the third-party framing.

## Paid runs

C1 dev's 99 requests, the real library in WSL (1,262 skills, 31 manual-only), empty
repository as in every C1 sweep, today's policy. [run.ts](run.ts) runs the arms of a
request one after the other in a rotating order, two requests at a time.

| Version | Arms | Estimated |
|---|---|---:|
| `jev-1.13.0`, gate 0.5 | control, A, B | $0.216 |
| `jev-1.16.0`, gate 0.3 | A, B | $0.050 |

The control for 1.16.0 is C17's two stored runs with the gate replayed at 0.3. That holds
only if today's 1.13.0 control sends the same number of tokens per request as C17's
1.13.0 run did; if it does not, the 1.16.0 comparison is dropped or given its own control
within the cap.

**Cap: $0.40 for everything**, counted from reported usage at the published prices
($0.042 and $0.021 per million). The script stops at $0.38.

## Measures

Ratings as in C17 and C19: the 2026-10-08 judge's adjudication, then its blind list;
anything else is unrated and counted twice, as not useful and as useful.

- requests that need a skill with a useful skill loaded, and loaded or offered (of 44);
- requests that need none with something loaded (of 55);
- offers, injections;
- tokens per prompt, cost per 1,000 prompts at both prices, latency.

Arms are compared with the control on the same requests: gained and lost, exact sign test,
Bonett-Price 95% interval. The stored 1.13.0 runs against today's control show how much an
identical rerun moves.

## Decision

On `jev-1.13.0`, an arm **passes on dev** if all hold:

1. useful loads at least the control's less 2, under both countings (C19's margin);
2. useful loaded or offered at least the control's less 2, under both countings;
3. needless loads at most the control's plus 2;
4. at least 40% fewer tokens.

If both pass, B is proposed only if its useful loads (unrated not useful) are at least
A's; otherwise A, the smaller change. 1.16.0 does not decide; a drop there of more than 2
below the lower stored run is reported as a warning.

A pass earns a confirmation on fresh requests and a prepared change, not a new default. If
neither passes, the result is negative and is recorded as such.

## Limits

- 44 requests cannot show that nothing is lost. A margin of 2 is about 5 points, and the
  interval will be wider than that.
- The arms were chosen on these requests, so dev flatters them.
- Ratings favour what 1.13.0 loaded in October.
- B is clipped after escaping, in the runner; the real change would clip first. This
  matters only for descriptions with `<` or `>` near the cut.
- One library, long single prompts, an empty repository. Section 5 of offline.md checks
  the ranks with three made-up repositories, not Jev's answers.
- C1 has no sessions, so repeated prompts are not counted.
- C1 test stays closed.

## Corrections (dated)

- 2026-12-26, after the paid runs: section 6 of offline.md was added (keywords without
  embeddings, smaller libraries). It changes no arm and no rule.
- 2026-12-26, after the paid runs: B used 11,824 tokens, not the estimated 11,000. The
  estimate priced descriptions at the average characters per token of the whole request.
- 2026-12-26: one more decision, on the dev request `c1-web-03`, checked the new
  `--max-candidates` and `--shortlist` options of `bench/sweep.ts`: 12,579 tokens, $0.0005. It
  is not in spend.jsonl. It ran without `--model`, and the machine's stored config still names
  an alias, so `jev-1.14.0` answered. Pass `--model`.
- 2026-12-26, after a review: **the 1.16.0 comparison does not meet its condition above.** Today's 1.13.0 control sent the same
  number of tokens as C17's run in the wide request on all 99 requests, but in both requests together on 64. The close
  request follows from Jev's own answer to the wide one, so equal wide tokens still suggest unchanged input, but
  that is not the condition written before the runs. The comparison is kept as exploratory; it chose no arm.
