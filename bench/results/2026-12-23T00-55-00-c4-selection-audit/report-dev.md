# Selection audit (dev split)

`decide()` replayed on stored answers for 99 dev requests in 4 runs: bench/results/2026-10-08T13-13-52-sweep, bench/results/2026-10-16T17-54-45-sweep, bench/results/2026-10-16T18-15-07-sweep, bench/results/2026-10-16T18-22-14-sweep. Labels and ratings: bench/results/2026-10-08T13-13-52-sweep. The replay reproduces the stored loads, their order, the offers and the injection flags in all 396 rows (it stops otherwise).

Judge labels: 8 essential, 36 helpful, 55 none. A rating the judge gave with the first run's loads in view overrides its blind list. "Unrated" loads are neither on the blind list nor rated afterwards; they are not counted as harmful. Intervals are 95% Wilson; pooled rows repeat the same requests, so pooled intervals are optimistic.

## Per run

| Run | Loads | Helpful / neutral / misleading / unrated | Needed requests with a useful load | None requests with a load |
|---|---:|---|---|---|
| 1 | 63 | 44 / 18 / 1 / 0 | 64% (28/44, 49–76%) | 24% (13/55, 14–36%) |
| 2 | 68 | 46 / 17 / 1 / 4 | 68% (30/44, 53–80%) | 24% (13/55, 14–36%) |
| 3 | 66 | 47 / 16 / 1 / 2 | 68% (30/44, 53–80%) | 25% (14/55, 16–38%) |
| 4 | 66 | 46 / 16 / 1 / 3 | 68% (30/44, 53–80%) | 24% (13/55, 14–36%) |

Known-useful / all loads: 70% (183/263, 64–75%) with unrated counted not useful, 73% (192/263, 67–78%) counted useful. On the blind list alone: 142/263.

## Loads by rule (pooled)

Exact: P(exact) and share pass. Winner: the close comparison's winner passes on share and expected fit.

| Rule passed | Loads | Helpful | Neutral | Misleading | Unrated | On none requests | Injected | Distinct pairs: helpful / neutral / misleading / unrated |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| exact only | 104 | 78 | 19 | 0 | 7 | 14 | 0 | 23 / 5 / 0 / 5 |
| winner only | 70 | 36 | 28 | 4 | 2 | 32 | 0 | 11 / 8 / 1 / 2 |
| both | 89 | 69 | 20 | 0 | 0 | 20 | 26 | 21 / 5 / 0 / 0 |

Injected loads: 26 (22 helpful, 4 neutral, 0 misleading, 0 unrated); on none requests: 4.

## Needed requests without a useful load (pooled rows)

| Where the useful skill stopped | Helpful | Essential |
|---|---:|---:|
| gate quiet, useful skill shortlisted | 18 | 0 |
| gate quiet, useful skill not shortlisted | 12 | 0 |
| offered, not loaded | 17 | 4 |
| shortlisted, below both load rules | 7 | 0 |
| not shortlisted | 0 | 0 |
| no useful skill left after adjudication | 0 | 0 |

## Business and web (pooled rows; few requests, so counts first)

| Category | Requests (needed) | Loads | Helpful / neutral / misleading / unrated | Needed requests with a useful load | None requests with a load |
|---|---:|---:|---|---|---|
| business | 7 (1) | 11 | 0 / 10 / 0 / 1 | 0% (0/4, 0–49%) | 46% (11/24, 28–65%) |
| web | 8 (7) | 41 | 28 / 8 / 4 / 1 | 54% (15/28, 36–70%) | 100% (4/4, 51–100%) |
| all others | 84 (36) | 211 | 155 / 49 / 0 / 7 | 72% (103/144, 64–78%) | 20% (38/192, 15–26%) |

## Stability across runs

- Same loaded set in every run: 85% (84/99, 76–91%).
- None requests with a load: 12 in every run, 3 in some, of 55. With a load the judge later rated helpful: c1-integrations-04, c1-devops-14.
- Needed requests without a useful load: 14 in every run, 2 in some, of 44.
- Distinct request and skill pairs: 75 (49 helpful, 18 neutral, 1 misleading, 7 unrated); loaded in every run: 58.

## Loads not known to be useful, one line per request and skill

| Request | Judge: need | Skill | Rating | Rule passed | Runs |
|---|---|---|---|---|---:|
| c1-web-04 | none | content-creation | neutral | both | 4/4 |
| c1-web-04 | none | draft-content | neutral | exact only | 4/4 |
| c1-web-03 | helpful | debug | unrated | exact only | 1/4 |
| c1-web-22 | helpful | collect-user-input | misleading | winner only | 4/4 |
| c1-backend-09 | none | security-and-hardening | neutral | winner only | 4/4 |
| c1-integrations-04 | none | systematic-debugging | unrated | exact only | 2/4 |
| c1-integrations-07 | none | migration | neutral | both | 4/4 |
| c1-integrations-07 | none | planning-and-task-breakdown | neutral | exact only | 4/4 |
| c1-integrations-12 | helpful | architecture | neutral | winner only | 4/4 |
| c1-business-07 | none | process-optimization | neutral | winner only | 4/4 |
| c1-business-17 | none | consciousness-council | neutral | winner only | 2/4 |
| c1-business-22 | none | org-planning | unrated | winner only | 1/4 |
| c1-business-25 | none | consciousness-council | neutral | winner only | 4/4 |
| c1-data-03 | helpful | report-builder | unrated | exact only | 1/4 |
| c1-data-11 | none | metrics-review | neutral | both | 4/4 |
| c1-data-11 | none | analyze | neutral | exact only | 3/4 |
| c1-data-16 | none | analyze | neutral | both | 4/4 |
| c1-ml-09 | helpful | aeon | neutral | winner only | 2/4 |
| c1-devops-08 | none | risk-assessment | unrated | winner only | 1/4 |
| c1-devops-08 | none | doubt-driven-development | unrated | exact only | 1/4 |
| c1-devops-12 | helpful | documentation | neutral | exact only | 4/4 |
| c1-debug-02 | helpful | investigate-first | unrated | exact only | 2/4 |
| c1-debug-05 | helpful | debug | neutral | exact only | 4/4 |
| c1-everyday-10 | none | draft-response | neutral | winner only | 4/4 |
| c1-writing-04 | none | draft-content | neutral | both | 4/4 |
| c1-writing-07 | none | draft-content | neutral | winner only | 4/4 |

## Counterfactual: load only when the skill's own `specific` ≥ 0.5

Rule and criteria were fixed before this table was computed; this audit tries no other value.

| | Current | With the rule |
|---|---|---|
| Needed requests with a useful load | 67% (118/176, 60–74%) | 67% (118/176, 60–74%) |
| None requests with a load | 24% (53/220, 19–30%) | 24% (53/220, 19–30%) |
| Useful loads, unrated counted not useful | 70% (183/263, 64–75%) | 69% (182/262, 64–75%) |
| Useful loads, unrated counted useful | 73% (192/263, 67–78%) | 73% (191/262, 67–78%) |
| Injected loads | 26 | 26 |

| Effect | |
|---|---|
| Loads removed | 1 of 263 |
| … by rating | 1 helpful, 0 neutral, 0 misleading, 0 unrated |
| … by rule passed | 1 exact only, 0 winner only, 0 both |

Per request, over the runs (the fraction is how many runs changed):

- Benefit: 0 requests. A none request loads nothing in more runs and loses no known-useful load.
- Harm: 0 requests. A request keeps no known-useful load in more runs.
- Without the precedence of harm, on the blind need label alone: benefit 0, harm 0.
- Useful loads removed from essential requests: 0.
- Known-useful pairs removed in some run: (c1-debug-02 systematic-debugging).
- AUC of `specific` for known-useful against neutral or misleading loads, one mean per request and skill: 0.611 (49 against 19; medians 0.91 and 0.88).

| Condition for a later fresh evaluation | Met |
|---|---|
| No known-useful load removed from an essential request | yes |
| Harm in at most 1 request | yes |
| Benefit exceeds harm, exact sign test p < 0.05 (p = 1.000) | no |
| Load precision rises with unrated counted not useful and counted useful | no |

**NO-GO**: the rule does not earn a fresh evaluation on this evidence.
