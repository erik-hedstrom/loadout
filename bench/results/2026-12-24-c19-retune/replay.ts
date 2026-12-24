/**
 * C19: does a policy tuned for jev-1.16.0 recover the useful loads it loses? C1 dev only, stored answers, no model
 * calls. Policies, choice and recovery test are fixed in bench/RESULTS.md, "C19 method". From the repository root:
 *   npx tsx bench/results/2026-12-24-c19-retune/replay.ts            today's thresholds only: checks the replay
 *   npx tsx bench/results/2026-12-24-c19-retune/replay.ts --changed  every policy
 */
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../../../src/config.js';
import { capabilityKey } from '../../../src/library.js';
import { decide, policyFrom, type Policy } from '../../../src/route.js';
import { exactSignTest, readJsonl, RESULTS, rng, sample } from '../../lib.js';
import { candidate, pct, readSweeps } from '../../need-audit.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const SWEEPS = ['2026-12-24T11-57-32-sweep', '2026-12-24T11-54-52-sweep', '2026-12-24T12-00-10-sweep'].map((d) => join(RESULTS, d));
const VERSIONS = ['jev-1.13.0', 'jev-1.16.0', 'jev-1.16.0'];
/** C17's floors for "loads that are useful", by counting (its choice.txt). */
const PRECISION_FLOOR = [0.558, 0.620];
const USEFUL_MARGIN = 2;
const DRAWS = 2000, LEFT_OUT = 20;

const today = policyFrom(DEFAULT_CONFIG);
/** In the order the choice breaks ties: the need gate alone first, then less change before more. */
const changed: Policy[] = [0.8, 0.65, 0.5].flatMap((fit) => [0.4, 0.3, 0].map((need) => ({ ...today, fit, need })));
const policies = process.argv.includes('--changed') ? [today, ...changed] : [today];
const name = (p: Policy) => `need ≥ ${p.need}, exact ≥ ${p.fit}${p === today ? ' (today)' : ''}`;

const { labels, runs, ids } = readSweeps(join(C1, 'judge-blind.jsonl'), SWEEPS, 'dev');
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));
/** As in judge.ts: a rating given with the loaded set in view wins over the blind list. */
const rate = (id: string, key: string): 'useful' | 'not' | 'unrated' => {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  if (rating) return rating === 'helpful' ? 'useful' : 'not';
  return labels.get(id)!.useful.includes(key) ? 'useful' : 'unrated';
};

interface Outcome { id: string; needed: boolean; loaded: ReturnType<typeof rate>[]; shown: ReturnType<typeof rate>[]; keys: string[] }
function replay(row: SweepRow, policy: Policy): Outcome {
  const raw = row.raw!;
  const stored = new Set(row.shortlist.map((p) => p.key));
  const keys = new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])]));
  // route() drops manual-only skills after Jev answers; a row still holding one could load it under a lower cutoff.
  if (stored.size !== keys.size || [...keys.values()].some((c) => !stored.has(capabilityKey(c)))) throw new Error(`${row.id}: shortlist and raw answers differ`);
  const d = decide(raw, keys, policy);
  const loaded = d.selected.map((s) => capabilityKey(s.capability));
  const offered = d.suggested.map((s) => capabilityKey(s.capability));
  return { id: row.id, needed: labels.get(row.id)!.need !== 'none', keys: loaded, loaded: loaded.map((k) => rate(row.id, k)), shown: [...loaded, ...offered].map((k) => rate(row.id, k)) };
}

runs.forEach((run, i) => ids.forEach((id) => {
  if (run.get(id)!.raw?.model !== VERSIONS[i]) throw new Error(`${id}: not answered by ${VERSIONS[i]}`);
}));
const control = ids.map((id) => replay(runs[0]!.get(id)!, today));
const results = policies.map((policy) => ({ policy, runs: [1, 2].map((i) => ids.map((id) => replay(runs[i]!.get(id)!, policy))) }));
const same = [control, ...results[0]!.runs].map((outcomes, i) =>
  outcomes.filter((o) => o.keys.join('\n') === runs[i]!.get(o.id)!.loaded.map((p) => p.key).join('\n')).length);
console.log(`Replay with today's thresholds reproduces the stored loads, in order: ${same.join(' / ')} of ${ids.length} (control, 1.16.0 run 1, run 2).\n`);
if (same.some((n) => n !== ids.length)) throw new Error('the replay does not reproduce the stored loads');

const isUseful = (r: string, unratedUseful: boolean) => r === 'useful' || (unratedUseful && r === 'unrated');
const hit = (o: Outcome, u: boolean) => o.loaded.some((r) => isUseful(r, u));
const count = (outcomes: Outcome[], test: (o: Outcome) => boolean) => outcomes.filter(test).length;
const usefulLoads = (outcomes: Outcome[], u: boolean) => count(outcomes, (o) => o.needed && hit(o, u));
const needless = (outcomes: Outcome[]) => count(outcomes, (o) => !o.needed && o.loaded.length > 0);
const needed = count(control, (o) => o.needed), none = ids.length - needed;

type Result = (typeof results)[number];
/** The preregistered choice on a subset of requests, unrated loads counted as not useful unless `u`. */
function choose(keep: Set<string>, u = false): Result {
  const cut = (outcomes: Outcome[]) => outcomes.filter((o) => keep.has(o.id));
  const limit = needless(cut(control));
  let best: Result | undefined, most = -1;
  for (const r of results) {
    const total = r.runs.reduce((t, run) => t + usefulLoads(cut(run), u), 0);
    // Today's policy stays available when a subset leaves nothing within the limit.
    if (r.policy !== today && r.runs.some((run) => needless(cut(run)) > limit)) continue;
    if (total > most) [best, most] = [r, total];
  }
  return best!;
}
/** C17's pairing: a request counts when both 1.16.0 runs agree against the reference, whose own runs must agree too. */
function paired(runsNow: Outcome[][], reference: Outcome[][], ok: (o: Outcome) => boolean, on: (o: Outcome) => boolean): [number, number] {
  let gain = 0, lose = 0;
  control.forEach((c, i) => {
    if (!on(c)) return;
    const now = runsNow.map((run) => ok(run[i]!)), before = reference.map((run) => ok(run[i]!));
    if (now.every(Boolean) && !before.some(Boolean)) gain++;
    if (!now.some(Boolean) && before.every(Boolean)) lose++;
  });
  return [gain, lose];
}
const versus = ([gain, lose]: [number, number]) => `${gain} / ${lose} (p = ${exactSignTest(gain, lose).toFixed(3)})`;
const precision = (outcomes: Outcome[], u: boolean): [number, number] => {
  const loads = outcomes.flatMap((o) => o.loaded);
  return [loads.filter((r) => isUseful(r, u)).length, loads.length];
};

const rowsFor = (label: string, outcomes: Outcome[]) => {
  const unrated = outcomes.flatMap((o) => o.loaded).filter((r) => r === 'unrated').length;
  return `| ${label} | ${pct(usefulLoads(outcomes, false), needed)} | ${pct(usefulLoads(outcomes, true), needed)} | ${pct(count(outcomes, (o) => o.needed && o.shown.some((r) => r === 'useful')), needed)} | ${pct(needless(outcomes), none)} | ${pct(...precision(outcomes, false))} | ${pct(...precision(outcomes, true))} | ${unrated} |`;
};
console.log('| Policy, run | Useful load, unrated not useful | Useful load, unrated useful | Useful loaded or offered | Loads when none needed | Loads that are useful, unrated not | ...unrated useful | Unrated loads |');
console.log('|---|---|---|---|---|---|---|---:|');
console.log(rowsFor('1.13.0 control', control));
for (const r of results) r.runs.forEach((run, i) => console.log(rowsFor(`${name(r.policy)}, run ${i + 1}`, run)));

console.log('\nPaired per request, both 1.16.0 runs agreeing: gain / lose (exact sign test). "None needed" counts fewer loads as a gain.\n');
console.log('| Policy | Useful load against control, unrated not / useful | Useful load against today on 1.16.0, unrated not / useful | None needed, against control |');
console.log('|---|---|---|---|');
const quiet = (o: Outcome) => o.loaded.length === 0;
for (const r of results) {
  const against = (reference: Outcome[][]) => [false, true].map((u) => versus(paired(r.runs, reference, (o) => hit(o, u), (o) => o.needed))).join('; ');
  console.log(`| ${name(r.policy)} | ${against([control])} | ${r.policy === today ? '—' : against(results[0]!.runs)} | ${versus(paired(r.runs, [control], quiet, (o) => !o.needed))} |`);
}

if (policies.length > 1) {
  const all = new Set(ids);
  const chosen = choose(all);
  console.log(`\nChosen: ${name(chosen.policy)}. Counting unrated loads as useful would choose: ${name(choose(all, true).policy)}.`);
  const failures = [false, true].map((u, c) => {
    const failed: string[] = [];
    chosen.runs.forEach((run, i) => {
      if (usefulLoads(run, u) < usefulLoads(control, u) - USEFUL_MARGIN) failed.push(`1 (useful loads, run ${i + 1})`);
      if (needless(run) > needless(control)) failed.push(`3 (loads when none needed, run ${i + 1})`);
      const [k, n] = precision(run, u);
      if (k / n < PRECISION_FLOOR[c]!) failed.push(`4 (loads that are useful, run ${i + 1})`);
    });
    const [gain, lose] = paired(chosen.runs, results[0]!.runs, (o) => hit(o, u), (o) => o.needed);
    if (!(gain > lose && exactSignTest(gain, lose) < 0.05)) failed.push('2 (gain over today)');
    console.log(`Recovery conditions failed, unrated ${u ? 'useful' : 'not useful'}: ${failed.join(', ') || 'none'}.`);
    return failed.length;
  });
  console.log(`Result: ${failures.every((n) => !n) ? 'recovered' : failures.some((n) => !n) ? 'unresolved' : 'no policy recovers it'}.`);

  const tally = (picks: Result[]) => results.map((r) => ({ r, n: picks.filter((p) => p === r).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)
    .map(({ r, n }) => `${name(r.policy)}: ${n}`).join('; ');
  console.log(`\nChosen with one request left out (${ids.length} times): ${tally(ids.map((id) => choose(new Set(ids.filter((x) => x !== id)))))}.`);

  const random = rng(19);
  const picks: Result[] = [];
  const held = { chosen: 0, today: 0, control: 0, needed: 0, chosenLoads: 0, todayLoads: 0, controlLoads: 0, none: 0 };
  for (let i = 0; i < DRAWS; i++) {
    const out = new Set(sample(ids, LEFT_OUT, random));
    const pick = choose(new Set(ids.filter((id) => !out.has(id))));
    picks.push(pick);
    const cut = (outcomes: Outcome[]) => outcomes.filter((o) => out.has(o.id));
    const mean = (r: Result, f: (o: Outcome[]) => number) => r.runs.reduce((t, run) => t + f(cut(run)), 0) / r.runs.length;
    held.chosen += mean(pick, (o) => usefulLoads(o, false));
    held.today += mean(results[0]!, (o) => usefulLoads(o, false));
    held.control += usefulLoads(cut(control), false);
    held.needed += count(cut(control), (o) => o.needed);
    held.chosenLoads += mean(pick, needless);
    held.todayLoads += mean(results[0]!, needless);
    held.controlLoads += needless(cut(control));
    held.none += count(cut(control), (o) => !o.needed);
  }
  console.log(`Chosen with ${LEFT_OUT} random requests left out (${DRAWS} draws): ${tally(picks)}.`);
  const share = (k: number, n: number) => `${((100 * k) / n).toFixed(1)}%`;
  console.log(`On the ${LEFT_OUT} left out, chosen / today on 1.16.0 / control: useful load ${share(held.chosen, held.needed)} / ${share(held.today, held.needed)} / ${share(held.control, held.needed)}; loads when none needed ${share(held.chosenLoads, held.none)} / ${share(held.todayLoads, held.none)} / ${share(held.controlLoads, held.none)}.`);

  // Added after the result was seen; descriptive, and it changes nothing above.
  console.log('\nAfter the choice: what the gate also held back, and 1.13.0 under the same policies.\n');
  console.log('| Sweep, policy | Useful load, unrated not useful | Loads when none needed | Loaded or offered when none needed | Skills loaded / offered per request |');
  console.log('|---|---|---|---|---|');
  runs.forEach((run, i) => [today, changed[2]!, chosen.policy].forEach((policy) => {
    const outcomes = ids.map((id) => replay(run.get(id)!, policy));
    const perRequest = (f: (o: Outcome) => number) => (outcomes.reduce((t, o) => t + f(o), 0) / ids.length).toFixed(2);
    console.log(`| ${VERSIONS[i]}${i ? ` run ${i}` : ''}, ${name(policy)} | ${pct(usefulLoads(outcomes, false), needed)} | ${pct(needless(outcomes), none)} | ${pct(count(outcomes, (o) => !o.needed && o.shown.length > 0), none)} | ${perRequest((o) => o.loaded.length)} / ${perRequest((o) => o.shown.length - o.loaded.length)} |`);
  }));
}
