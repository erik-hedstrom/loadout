/**
 * F7: the paid arms against today's setting, by the rule in METHOD.md. Stored answers, no model calls.
 *   npx tsx bench/results/2026-12-26-f7-jev-tokens/analyse.ts > bench/results/2026-12-26-f7-jev-tokens/report.md
 */
import { join } from 'node:path';
import { capabilityKey } from '../../../src/library.js';
import { decide, NONE } from '../../../src/route.js';
import { exactSignTest, readJsonl, RESULTS } from '../../lib.js';
import { candidate, median, pct, readSweeps, storedPolicy } from '../../need-audit.js';
import type { SweepRow } from '../../sweep.js';

const JUDGED = join(RESULTS, '2026-10-08T13-13-52-sweep'), HERE = import.meta.dirname;
const stored = (d: string) => join(RESULTS, d), paid = (d: string) => join(HERE, d);
const NAMES = {
  control: paid('jev-1.13.0-control'), A: paid('jev-1.13.0-A'), B: paid('jev-1.13.0-B'),
  c17: stored('2026-12-24T11-57-32-sweep'), old1: stored('2026-10-08T13-13-52-sweep'), old2: stored('2026-10-16T17-54-45-sweep'), old3: stored('2026-10-16T18-15-07-sweep'), old4: stored('2026-10-16T18-22-14-sweep'),
  v16a: stored('2026-12-24T11-54-52-sweep'), v16b: stored('2026-12-24T12-00-10-sweep'), A16: paid('jev-1.16.0-A'), B16: paid('jev-1.16.0-B'),
};
type Name = keyof typeof NAMES;
const { labels, runs: list, ids } = readSweeps(join(JUDGED, 'judge-blind.jsonl'), Object.values(NAMES), 'dev');
const runs = Object.fromEntries(Object.keys(NAMES).map((n, i) => [n, list[i]!])) as Record<Name, Map<string, SweepRow>>;
for (const n of ['control', 'A', 'B', 'A16', 'B16'] as const) if (runs[n].size !== ids.length || [...runs[n].values()].some((r) => !r.raw || r.warning)) throw new Error(`${n}: missing rows or fallbacks`);
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(JUDGED, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));
const rate = (id: string, key: string) => {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  if (rating) return rating === 'helpful' ? 'useful' : 'not';
  return labels.get(id)!.useful.includes(key) ? 'useful' : 'unrated';
};
const need = ids.filter((id) => labels.get(id)!.need !== 'none'), none = ids.filter((id) => !need.includes(id));

interface Outcome { loaded: string[]; offered: string[]; injected: number }
const replayed = new Map<string, Outcome>();
const outcome = (n: Name, id: string): Outcome => {
  const cached = replayed.get(n + id);
  if (cached) return cached;
  const row = runs[n].get(id)!, gate = ['v16a', 'v16b', 'A16', 'B16'].includes(n) ? 0.3 : 0.5;
  let o: Outcome = { loaded: row.loaded.map((p) => p.key), offered: row.offered.map((p) => p.key), injected: row.loaded.filter((p) => p.inject).length };
  if (row.raw) {
    const keys = new Map(row.raw.shortlist.map((k) => [k, candidate(row.raw!.sources?.[k])]));
    const d = decide(row.raw, keys, { ...storedPolicy, need: gate });
    const now = { loaded: d.selected.map((s) => capabilityKey(s.capability)), offered: d.suggested.map((s) => capabilityKey(s.capability)), injected: d.selected.filter((s) => s.inject).length };
    if (!['v16a', 'v16b'].includes(n) && now.loaded.join() !== o.loaded.join()) throw new Error(`${n} ${id}: replay differs from the stored loads`);
    o = now;
  }
  replayed.set(n + id, o);
  return o;
};
type Test = (o: Outcome, id: string) => boolean;
const good = (id: string, unrated: boolean) => (k: string) => rate(id, k) === 'useful' || (unrated && rate(id, k) === 'unrated');
const usefulLoad = (u: boolean): Test => (o, id) => o.loaded.some(good(id, u));
const usefulShown = (u: boolean): Test => (o, id) => [...o.loaded, ...o.offered].some(good(id, u));
const loads: Test = (o) => o.loaded.length > 0;
const shows: Test = (o) => o.loaded.length + o.offered.length > 0;
const injects: Test = (o) => o.injected > 0;
const MEASURES: [string, string[], Test][] = [
  ['Useful skill loaded', need, usefulLoad(false)], ['same, unrated counted useful', need, usefulLoad(true)],
  ['Useful skill loaded or offered', need, usefulShown(false)], ['same, unrated counted useful', need, usefulShown(true)],
  ['None needed: something loaded', none, loads], ['None needed: something loaded or offered', none, shows], ['Something injected', ids, injects],
];
const count = (n: Name, on: string[], test: Test) => on.filter((id) => test(outcome(n, id), id)).length;
const signed = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(0)}`;
/** Bonett-Price (2012) adjusted Wald interval, as in bench/retrieval-arms.ts, and the exact sign test. */
const versus = (n: Name, base: Name, on: string[], test: Test) => {
  const gain = on.filter((id) => test(outcome(n, id), id) && !test(outcome(base, id), id)).length, lose = on.filter((id) => !test(outcome(n, id), id) && test(outcome(base, id), id)).length;
  const N = on.length, a = (gain + 1) / (N + 2), b = (lose + 1) / (N + 2), half = 1.96 * Math.sqrt((a + b - (a - b) ** 2) / (N + 2));
  return `${signed((100 * (gain - lose)) / N)} (${signed(100 * (a - b - half))} to ${signed(100 * (a - b + half))}); ${gain} / ${lose}, p = ${exactSignTest(gain, lose).toFixed(2)}`;
};
const out = console.log;
const table = (head: string[], rows: (string | number)[][]) => out(['', `| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''].join('\n'));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const quantile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1]!;
const wide = (n: Name) => mean(ids.map((id) => runs[n].get(id)!.raw!.wide.inputTokens)), close = (n: Name) => mean(ids.map((id) => runs[n].get(id)!.raw!.close.inputTokens));
const tokens = (n: Name) => wide(n) + close(n);

out('# F7: the paid arms, C1 dev\n');
out(`${ids.length} requests, ${need.length} need a skill, ${none.length} do not. Control: 200 candidates, 300 characters each, 8 reread. A: 80, 300, 4. B: 100, 150, 4.`);
const same = (part: 'wide' | 'close') => ids.filter((id) => runs.control.get(id)!.raw![part].inputTokens === runs.c17.get(id)!.raw![part].inputTokens).length;
out(`Validity check: today's 1.13.0 control sent the same number of wide tokens as C17's run on ${same('wide')} of ${ids.length} requests, and of close tokens on ${same('close')} (the reread skills depend on Jev's answer).`);

out('\n## Tokens, cost and latency');
table(['', 'Wide', 'Close', 'Together', 'Against control', '$ per 1,000 prompts at $0.042', 'at $0.021', 'Routing p50, ms', 'p95, ms'], (['control', 'A', 'B', 'A16', 'B16'] as const).map((n) => {
  const ms = ids.map((id) => runs[n].get(id)!.ms), base = tokens(n.endsWith('16') ? 'v16a' : 'control');
  return [n.endsWith('16') ? `1.16.0 ${n[0]}` : `1.13.0 ${n}`, wide(n).toFixed(0), close(n).toFixed(0), tokens(n).toFixed(0), `${signed(100 * (tokens(n) / base - 1))}%`, (tokens(n) * 0.042 / 1000).toFixed(3), (tokens(n) * 0.021 / 1000).toFixed(3), quantile(ms, 0.5), quantile(ms, 0.95)];
}));
out(`Measured per candidate, from the control and A (candidates 81 to 200): ${((wide('control') - wide('A')) / 120).toFixed(1)} tokens. The rest of the wide request is then about ${(wide('A') - 80 * (wide('control') - wide('A')) / 120).toFixed(0)} tokens, if the first 80 are as long.`);

for (const [title, base, arms] of [['jev-1.13.0, gate 0.5', ['control'], ['A', 'B']], ['jev-1.16.0, gate 0.3; the control is C17\'s two stored runs', ['v16a', 'v16b'], ['A16', 'B16']]] as const) {
  out(`\n## ${title}`);
  table(['', 'n', ...base.map((b) => (base.length > 1 ? `Control, run ${b === 'v16a' ? 1 : 2}` : 'Control')), ...arms.map((a) => a[0]!)], [
    ...MEASURES.map(([name, on, test]) => [name, on.length, ...[...base, ...arms].map((n) => pct(count(n, on, test), on.length))]),
    ['Skills loaded: all / useful / unrated', '', ...[...base, ...arms].map((n) => { const r = ids.flatMap((id) => outcome(n, id).loaded.map((k) => rate(id, k))); return `${r.length} / ${r.filter((x) => x === 'useful').length} / ${r.filter((x) => x === 'unrated').length}`; })],
    ['Skills offered: all / useful / unrated', '', ...[...base, ...arms].map((n) => { const r = ids.flatMap((id) => outcome(n, id).offered.map((k) => rate(id, k))); return `${r.length} / ${r.filter((x) => x === 'useful').length} / ${r.filter((x) => x === 'unrated').length}`; })],
    ['Same loaded set as the (first) control', ids.length, ...[...base, ...arms].map((n) => pct(ids.filter((id) => [...outcome(n, id).loaded].sort().join() === [...outcome(base[0], id).loaded].sort().join()).length, ids.length))],
  ]);
  out('Paired with the control, in points: difference (95% interval); requests gained / lost, exact sign test.');
  table(['', ...arms.flatMap((a) => base.map((b, i) => `${a[0]} against control${base.length > 1 ? ` run ${i + 1}` : ''}`))], MEASURES.map(([name, on, test]) => [name, ...arms.flatMap((a) => base.map((b) => versus(a, b, on, test)))]));
}

out('\n## How much an identical rerun moves\n');
out('Stored 1.13.0 runs of the same setting, paired with today\'s control. The October runs still ranked manual-only skills. Each cell: requests; gained / lost.');
table(['', 'n', 'C17', 'C1', 'C13, 1', 'C13, 2', 'C13, 3'], MEASURES.map(([name, on, test]) => [name, on.length, ...(['c17', 'old1', 'old2', 'old3', 'old4'] as const).map((n) => `${count(n, on, test)}; ${versus(n, 'control', on, test).split('; ')[1]!.split(',')[0]}`)]));
out(`Today's control: ${MEASURES.map(([, on, test]) => count('control', on, test)).join(', ')}.`);

out('\n## Decision (METHOD.md)\n');
const passes = (n: Name) => {
  const less = (test: Test) => count(n, need, test) - count('control', need, test);
  const checks: [string, boolean][] = [
    [`useful loads ${less(usefulLoad(false))} and ${less(usefulLoad(true))}`, less(usefulLoad(false)) >= -2 && less(usefulLoad(true)) >= -2],
    [`useful loaded or offered ${less(usefulShown(false))} and ${less(usefulShown(true))}`, less(usefulShown(false)) >= -2 && less(usefulShown(true)) >= -2],
    [`needless loads ${count(n, none, loads) - count('control', none, loads)}`, count(n, none, loads) - count('control', none, loads) <= 2],
    [`tokens ${signed(100 * (tokens(n) / tokens('control') - 1))}%`, tokens(n) <= 0.6 * tokens('control')],
  ];
  out(`- ${n}: ${checks.map(([t, ok]) => `${t} (${ok ? 'holds' : 'FAILS'})`).join('; ')} → **${checks.every(([, ok]) => ok) ? 'passes' : 'fails'}**`);
  return checks.every(([, ok]) => ok);
};
const a = passes('A'), b = passes('B');
const proposed = b && (!a || count('B', need, usefulLoad(false)) >= count('A', need, usefulLoad(false))) ? 'B' : a ? 'A' : undefined;
out(`- Proposed for confirmation: **${proposed ?? 'none'}**`);
for (const n of ['A16', 'B16'] as const) { const d = count(n, need, usefulLoad(false)) - Math.min(count('v16a', need, usefulLoad(false)), count('v16b', need, usefulLoad(false))); out(`- 1.16.0, ${n[0]}: useful loads against the lower stored run ${signed(d)}${d < -2 ? ' (WARNING)' : ''}`); }

out('\n## Requests that change on 1.13.0\n');
for (const n of ['A', 'B'] as const) for (const [name, test] of [['useful load', usefulLoad(false)], ['useful load or offer', usefulShown(false)]] as const) for (const id of need) {
  const now = test(outcome(n, id), id), before = test(outcome('control', id), id);
  if (now !== before) out(`- ${n}, ${name} ${now ? 'gained' : 'lost'}: ${id}; control [${outcome('control', id).loaded.join(', ')}], ${n} [${outcome(n, id).loaded.join(', ')}]`);
}

out('\n## Not an arm: no close request when the wide one favours "no skill needed"\n');
out('Replayed on the paid rows. Needs a small rule in code. Tokens are the arm\'s own, less its skipped close requests.');
table(['', '`no_skill_needed` at least', 'Skipped', 'Useful load or offer lost', 'Needless load or offer removed', 'Tokens per prompt'], (['control', 'A', 'B', 'A16', 'B16'] as const).flatMap((n) => [0.5, 0.8].map((p) => {
  const skip = ids.filter((id) => (runs[n].get(id)!.raw!.wide.pick[NONE] ?? 0) >= p);
  return [n.endsWith('16') ? `1.16.0 ${n[0]}` : `1.13.0 ${n}`, p, pct(skip.length, ids.length), skip.filter((id) => need.includes(id) && usefulShown(false)(outcome(n, id), id)).length, skip.filter((id) => none.includes(id) && shows(outcome(n, id), id)).length, (tokens(n) - skip.reduce((t, id) => t + runs[n].get(id)!.raw!.close.inputTokens, 0) / ids.length).toFixed(0)];
})));

out('\n## Spend\n');
const spend = readJsonl<{ model: string; inputTokens: number | null; usd: number }>(join(HERE, 'spend.jsonl'));
for (const m of ['jev-1.13.0', 'jev-1.16.0']) { const s = spend.filter((r) => r.model === m); out(`- ${m}: ${s.length} requests, ${s.reduce((t, r) => t + (r.inputTokens ?? 0), 0)} input tokens, $${s.reduce((t, r) => t + r.usd, 0).toFixed(4)}; without a usage report: ${s.filter((r) => r.inputTokens === null).length}`); }
