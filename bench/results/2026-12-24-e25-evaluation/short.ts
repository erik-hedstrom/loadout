/**
 * E25 part A: routing on short prompts, from stored answers (no model calls). Policies and rule: METHOD.md.
 *   npx tsx bench/results/2026-12-24-e25-evaluation/short.ts
 */
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../../../src/config.js';
import { capabilityKey } from '../../../src/library.js';
import { decide, policyFrom, type Policy } from '../../../src/route.js';
import { exactSignTest, readJsonl, RESULTS, splitOf, wilson } from '../../lib.js';
import { candidate } from '../../need-audit.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const EVERYDAY = ['2026-12-24T17-40-24-sweep', '2026-12-24T17-39-52-sweep', '2026-12-24T17-40-55-sweep'];
const SEEDS = ['2026-12-24T17-43-10-sweep-seeds', '2026-12-24T17-41-26-sweep-seeds', '2026-12-24T17-45-01-sweep-seeds'];
const MODELS = ['jev-1.13.0', 'jev-1.16.0', 'jev-1.16.0'];

const today = policyFrom(DEFAULT_CONFIG);
const POLICIES: [string, Policy][] = [['today', today], ['gate 0.3', { ...today, need: 0.3 }], ['no gate', { ...today, need: 0 }], ['no gate, exact >= 0.5', { ...today, need: 0, fit: 0.5 }]];

const labels = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C1, 'judge-blind.jsonl')).map((l) => [l.id, l]));
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((x) => [x.id, x.loaded]));
const rate = (id: string, key: string) => {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  return rating ? (rating === 'helpful' ? 'useful' : 'not') : labels.get(id)!.useful.includes(key) ? 'useful' : 'unrated';
};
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

console.log('| Jev, policy | Everyday: something loaded | Everyday: loaded or offered | Seeds, skill needed: useful load (unrated not / also counted) | Seeds, none needed: something loaded | Loads that are useful, unrated not / also counted |');
console.log('|---|---|---|---|---|---|');
const hits: Record<string, Map<string, [boolean, boolean]>> = {}, needless: Record<string, number> = {}, everydayLoads: Record<string, string[]> = {};
for (const [name, policy] of POLICIES) RUNS.forEach((run, i) => {
  const e = [...everyday[i]!.entries()].map(([id, r]) => ({ id, ...replay(r, policy) }));
  const s = new Map(ids.map((id) => [id, replay(seeds[i]!.get(id)!, policy)]));
  const hit = new Map(needed.map((id) => { const r = s.get(id)!.loaded.map((k) => rate(id, k)); return [id, [r.includes('useful'), r.some((x) => x !== 'not')] as [boolean, boolean]]; }));
  const loads = ids.flatMap((id) => s.get(id)!.loaded.map((k) => rate(id, k)));
  const key = `${run}, ${name}`;
  hits[key] = hit; needless[key] = e.filter((x) => x.loaded.length).length; everydayLoads[key] = e.filter((x) => x.loaded.length).map((x) => `${x.id}:${x.loaded.join('+')}`);
  const count = (f: (h: [boolean, boolean]) => boolean) => [...hit.values()].filter(f).length;
  console.log(`| ${key} | ${pc(needless[key]!, 90)} | ${pc(e.filter((x) => x.loaded.length + x.offered.length).length, 90)} | ${pc(count((h) => h[0]), needed.length)} / ${pc(count((h) => h[1]), needed.length)} | ${pc(none.filter((id) => s.get(id)!.loaded.length).length, none.length)} | ${loads.filter((r) => r === 'useful').length} / ${loads.filter((r) => r !== 'not').length} of ${loads.length} |`);
});

console.log('\nRule, against 1.13.0 with today\'s policy (everyday limit: its needless loads plus 5 points):\n');
const control = hits['1.13.0, today']!, limit = needless['1.13.0, today']! + 0.05 * 90;
for (const [name] of POLICIES) {
  const runs = [1, 2].map((r) => `1.16.0 run ${r}, ${name}`);
  const pair = (u: 0 | 1) => { let gain = 0, lose = 0; for (const id of needed) { const now = runs.map((r) => hits[r]!.get(id)![u]), before = control.get(id)![u]; if (now.every(Boolean) && !before) gain++; if (!now.some(Boolean) && before) lose++; } return { gain, lose, p: exactSignTest(gain, lose) }; };
  const quiet = runs.map((r) => needless[r]!), pairs = [pair(0), pair(1)];
  const safe = quiet.every((n) => n <= limit) && pairs.every((x) => !(x.lose > x.gain && x.p < 0.05));
  console.log(`- ${name}: everyday loads ${quiet.join(', ')} (limit ${limit}); useful loads gained/lost ${pairs.map((x) => `${x.gain}/${x.lose} p=${x.p.toFixed(3)}`).join(', unrated also counted ')}. ${safe ? 'Safe' : 'Not safe'} on short prompts.`);
}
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
const longHit = (i: number, policy: Policy) => new Map(needed.map((id) => [id, replay(long[i]!.get(id)!, policy).loaded.map((k) => rate(id, k)).includes('useful')]));
const base = longHit(0, today);
for (const [name, policy] of POLICIES) {
  const runs = [1, 2].map((i) => longHit(i, policy));
  const gain = needed.filter((id) => runs.every((r) => r.get(id)) && !base.get(id)).length, lose = needed.filter((id) => !runs.some((r) => r.get(id)) && base.get(id)).length;
  console.log(`- 1.16.0, ${name}: useful load ${runs.map((r) => pc([...r.values()].filter(Boolean).length, needed.length)).join('; ')} against 1.13.0 today ${pc([...base.values()].filter(Boolean).length, needed.length)}, gained/lost ${gain}/${lose} p=${exactSignTest(gain, lose).toFixed(3)}; something loaded when none needed ${[1, 2].map((i) => none.filter((id) => replay(long[i]!.get(id)!, policy).loaded.length).length).join(', ')} against ${none.filter((id) => replay(long[0]!.get(id)!, today).loaded.length).length} of ${none.length}`);
}
const p50 = (xs: number[], q = 0.5) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * q) - 1]!;
console.log('\nLatency, both Jev requests and local work (ms) p50 / p95, input tokens p50:');
[...everyday, ...seeds].forEach((m, i) => { const r = [...m.values()]; console.log(`- ${[...EVERYDAY, ...SEEDS][i]} ${r[0]!.raw!.model}: ${p50(r.map((x) => x.ms))} / ${p50(r.map((x) => x.ms), 0.95)}; wide ${p50(r.map((x) => x.raw!.wide.ms!))}, close ${p50(r.map((x) => x.raw!.close.ms!))}; tokens ${p50(r.map((x) => x.raw!.wide.inputTokens!))} + ${p50(r.map((x) => x.raw!.close.inputTokens!))}`); });
