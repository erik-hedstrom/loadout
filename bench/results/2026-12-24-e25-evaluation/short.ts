/**
 * E25 part A: routing on short prompts, from stored answers (no model calls). Policies and rule: METHOD.md.
 * Corrected 2026-12-26 (F8): METHOD.md registers the blind labels, but this script let C1's later ratings win over
 * them. The blind labels now decide; the later ratings are a sensitivity check.
 *   npx tsx bench/results/2026-12-24-e25-evaluation/short.ts
 */
import { join } from 'node:path';
import { capabilityKey } from '../../../src/library.js';
import { decide, type Policy } from '../../../src/route.js';
import { exactSignTest, readJsonl, RESULTS, splitOf, wilson } from '../../lib.js';
import { candidate, storedPolicy } from '../../need-audit.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const EVERYDAY = ['2026-12-24T17-40-24-sweep', '2026-12-24T17-39-52-sweep', '2026-12-24T17-40-55-sweep'];
const SEEDS = ['2026-12-24T17-43-10-sweep-seeds', '2026-12-24T17-41-26-sweep-seeds', '2026-12-24T17-45-01-sweep-seeds'];
const MODELS = ['jev-1.13.0', 'jev-1.16.0', 'jev-1.16.0'];

const today = storedPolicy;
const POLICIES: [string, Policy][] = [['today', today], ['gate 0.3', { ...today, need: 0.3 }], ['no gate', { ...today, need: 0 }], ['no gate, exact >= 0.5', { ...today, need: 0, fit: 0.5 }]];

const labels = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C1, 'judge-blind.jsonl')).map((l) => [l.id, l]));
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((x) => [x.id, x.loaded]));
/** Whether a load is useful: by the registered blind labels, then with C1's ratings of what 1.13.0 loaded winning over them, without and with unrated loads. */
const score = (id: string, key: string): Score => {
  const listed = labels.get(id)!.useful.includes(key), rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  return [listed, rating ? rating === 'helpful' : listed, rating ? rating === 'helpful' : true];
};
type Score = [blind: boolean, rated: boolean, ratedOrUnrated: boolean];
/** A request scores when any of its loads does. */
const any = (scores: Score[]) => [0, 1, 2].map((i) => scores.some((x) => x[i])) as Score;
type Hits = Map<string, Score>;
/** Requests that gain and lose against the control, over one run or where both agree, with an exact sign test. */
const versus = (before: Hits, runs: Hits[], i: 0 | 1 | 2) => {
  let gain = 0, lose = 0;
  for (const [id, was] of before) { const now = runs.map((r) => r.get(id)![i]); if (now.every(Boolean) && !was[i]) gain++; if (!now.some(Boolean) && was[i]) lose++; }
  const p = exactSignTest(gain, lose);
  return { gain, lose, p, text: `${gain}/${lose} p=${p < 0.001 ? p.toFixed(5) : p.toFixed(3)}` };
};
const perRun = (before: Hits, runs: Hits[], i: 0 | 1 | 2) => runs.map((r, n) => `run ${n + 1} ${versus(before, [r], i).text}`).join(', ');
const read = (dir: string, model: string) => {
  const rows = new Map(readJsonl<SweepRow>(join(RESULTS, dir, 'decisions.jsonl')).map((r) => [r.id, r]));
  for (const r of rows.values()) if (r.raw?.model !== model) throw new Error(`${dir}: ${r.id} not answered by ${model}`);
  return rows;
};
function replay(row: SweepRow, policy: Policy) {
  const raw = row.raw!;
  const d = decide(raw, new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])])), policy);
  const loaded = d.selected.map((s) => capabilityKey(s.capability));
  if (policy === today && loaded.join() !== row.loaded.map((p) => p.key).join()) throw new Error(`${row.id}: the replay does not reproduce the stored loads`);
  return { loaded, offered: d.suggested.map((s) => capabilityKey(s.capability)), injected: d.selected.some((s) => s.inject) };
}
const pc = (k: number, n: number) => `${k} of ${n} (${Math.round((100 * k) / n)}%, ${wilson(k, n)})`;

const everyday = EVERYDAY.map((d, i) => read(d, MODELS[i]!)), seeds = SEEDS.map((d, i) => read(d, MODELS[i]!));
const ids = [...seeds[0]!.keys()].filter((id) => splitOf(id) === 'test');
const needed = ids.filter((id) => labels.get(id)!.need !== 'none'), none = ids.filter((id) => labels.get(id)!.need === 'none');
const RUNS = ['1.13.0', '1.16.0 run 1', '1.16.0 run 2'];

console.log('| Jev, policy | Everyday: something loaded | Everyday: loaded or offered | Seeds, skill needed: useful load, blind labels | ...later ratings first, unrated not / also counted | Seeds, none needed: something loaded | Loads that are useful: blind labels; later ratings first, unrated not / also counted |');
console.log('|---|---|---|---|---|---|---|');
const hits: Record<string, Hits> = {}, needless: Record<string, number> = {}, everydayLoads: Record<string, string[]> = {};
for (const [name, policy] of POLICIES) RUNS.forEach((run, i) => {
  const e = [...everyday[i]!.entries()].map(([id, r]) => ({ id, ...replay(r, policy) }));
  const s = new Map(ids.map((id) => [id, replay(seeds[i]!.get(id)!, policy)]));
  const hit: Hits = new Map(needed.map((id) => [id, any(s.get(id)!.loaded.map((k) => score(id, k)))]));
  const loads = ids.flatMap((id) => s.get(id)!.loaded.map((k) => score(id, k)));
  const key = `${run}, ${name}`;
  hits[key] = hit; needless[key] = e.filter((x) => x.loaded.length).length; everydayLoads[key] = e.filter((x) => x.loaded.length).map((x) => `${x.id}:${x.loaded.join('+')}`);
  const useful = (i: 0 | 1 | 2) => pc([...hit.values()].filter((h) => h[i]).length, needed.length), usefulLoads = (i: 0 | 1 | 2) => loads.filter((x) => x[i]).length;
  console.log(`| ${key} | ${pc(needless[key]!, 90)} | ${pc(e.filter((x) => x.loaded.length + x.offered.length).length, 90)} | ${useful(0)} | ${useful(1)} / ${useful(2)} | ${pc(none.filter((id) => s.get(id)!.loaded.length).length, none.length)} | ${usefulLoads(0)}; ${usefulLoads(1)} / ${usefulLoads(2)} of ${loads.length} |`);
});

console.log('\nRule, against 1.13.0 with today\'s policy (everyday limit: its needless loads plus 5 points):\n');
const control = hits['1.13.0, today']!, limit = needless['1.13.0, today']! + 0.05 * 90;
const later: string[] = [];
for (const [name] of POLICIES) {
  const runs = [1, 2].map((r) => `1.16.0 run ${r}, ${name}`), now = runs.map((r) => hits[r]!);
  const quiet = runs.map((r) => needless[r]!), within = quiet.every((n) => n <= limit), worse = (i: 0 | 1 | 2) => { const x = versus(control, now, i); return x.lose > x.gain && x.p < 0.05; };
  const verdict = (ok: boolean) => `${ok ? 'Safe' : 'Not safe'} on short prompts.`;
  console.log(`- ${name}: everyday loads ${quiet.join(', ')} (limit ${limit}); useful loads gained/lost, both runs agreeing ${versus(control, now, 0).text}. ${verdict(within && !worse(0))} Each run alone: ${perRun(control, now, 0)}.`);
  later.push(`- ${name}: useful loads gained/lost ${versus(control, now, 1).text}, unrated also counted ${versus(control, now, 2).text}. ${verdict(within && !worse(1) && !worse(2))} Each run alone: ${perRun(control, now, 1)}; unrated also counted ${perRun(control, now, 2)}.`);
}
console.log('\nBoth runs agreeing is the registered test. Two runs must agree against one control run, so gains and losses are not equally likely when nothing differs; a run alone does not have that problem.');
console.log("\nSensitivity check, not registered: the same rule with C1's later ratings, which cover only what 1.13.0 loaded, winning over the blind labels. This was reported as the result until 2026-12-26.\n");
console.log(later.join('\n'));
console.log('\nEveryday loads by skill (prompts it was loaded on):');
for (const key of ['1.13.0, today', '1.16.0 run 1, today', '1.16.0 run 1, gate 0.3', '1.16.0 run 1, no gate, exact >= 0.5']) {
  const by = new Map<string, number>();
  for (const k of everydayLoads[key]!.flatMap((x) => x.split(':')[1]!.split('+'))) by.set(k, (by.get(k) ?? 0) + 1);
  console.log(`- ${key}: ${[...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
const groups = new Map([...everyday[0]!.values()].map((r) => [r.id, r.category]));
for (const key of ['1.13.0, today', '1.16.0 run 1, gate 0.3']) {
  const by = new Map<string, number>();
  for (const x of everydayLoads[key]!) by.set(groups.get(x.split(':')[0]!)!, (by.get(groups.get(x.split(':')[0]!)!) ?? 0) + 1);
  console.log(`- ${key}, by theme: ${[...by].map(([k, n]) => `${k} ${n}`).join('; ')}`);
}

console.log('\nThe same policies on the full-length C1 test requests, from C17\'s stored sweeps:\n');
const long = ['2026-12-24T11-57-32-sweep', '2026-12-24T11-54-52-sweep', '2026-12-24T12-00-10-sweep'].map((d, i) => read(d, MODELS[i]!));
const longHit = (i: number, policy: Policy): Hits => new Map(needed.map((id) => [id, any(replay(long[i]!.get(id)!, policy).loaded.map((k) => score(id, k)))]));
const base = longHit(0, today);
for (const [name, policy] of POLICIES) {
  const runs = [1, 2].map((i) => longHit(i, policy)), loaded = (h: Hits, i: 0 | 1) => pc([...h.values()].filter((x) => x[i]).length, needed.length);
  const scored = (i: 0 | 1) => `useful load ${runs.map((r) => loaded(r, i)).join('; ')} against 1.13.0 today ${loaded(base, i)}, gained/lost, both runs agreeing ${versus(base, runs, i).text}, ${perRun(base, runs, i)}`;
  console.log(`- 1.16.0, ${name}: ${scored(0)}. Later ratings first: ${scored(1)}. Something loaded when none needed ${[1, 2].map((i) => none.filter((id) => replay(long[i]!.get(id)!, policy).loaded.length).length).join(', ')} against ${none.filter((id) => replay(long[0]!.get(id)!, today).loaded.length).length} of ${none.length}`);
}
const p50 = (xs: number[], q = 0.5) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * q) - 1]!;
console.log('\nLatency, both Jev requests and local work (ms) p50 / p95, input tokens p50:');
[...everyday, ...seeds].forEach((m, i) => { const r = [...m.values()]; console.log(`- ${[...EVERYDAY, ...SEEDS][i]} ${r[0]!.raw!.model}: ${p50(r.map((x) => x.ms))} / ${p50(r.map((x) => x.ms), 0.95)}; wide ${p50(r.map((x) => x.raw!.wide.ms!))}, close ${p50(r.map((x) => x.raw!.close.ms!))}; tokens ${p50(r.map((x) => x.raw!.wide.inputTokens!))} + ${p50(r.map((x) => x.raw!.close.inputTokens!))}`); });
