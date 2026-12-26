/**
 * C21: does E25's case for jev-1.16.0 with a need gate of 0.3 hold when someone tries to refute it? Stored answers, no
 * model calls. It replays the answers with its own copy of the rule, so that a mistake in decide() or in E25's short.ts
 * would show, and so that a later change of defaults cannot change this output. From the repository root:
 *   npx tsx bench/results/2026-12-24-c21-default/check.ts
 * Corrected 2026-12-26 (F8): the tests are per run. Asking two 1.16.0 runs to agree against one control run makes gains
 * and losses unequally likely when nothing differs, so that count is only described. Rows with the blind labels alone,
 * which E25 registered, were added; the others let C1's ratings of what 1.13.0 loaded win over them.
 */
import { join } from 'node:path';
import { exactSignTest, readJsonl, RESULTS, splitOf, wilson } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C1, 'judge-blind.jsonl')).map((l) => [l.id, l]));
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));
const rate = (id: string, key: string): 'useful' | 'not' | 'unrated' => {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  return rating ? (rating === 'helpful' ? 'useful' : 'not') : blind.get(id)!.useful.includes(key) ? 'useful' : 'unrated';
};

type Rows = Map<string, SweepRow>;
interface Outcome { loaded: string[]; offered: string[]; injected: boolean }
/** The shipped rule at 9200812, written out again. Only the gate varies. */
function replay(row: SweepRow, gate: number): Outcome {
  const { wide, close, shortlist, sources } = row.raw!;
  const level = (k: string, n: number) => close.fit[k]?.[n] ?? 0, share = (k: string) => close.pick[k] ?? 0;
  const exact = (k: string) => level(k, 3), expected = (k: string) => (level(k, 1) + 2 * level(k, 2) + 3 * level(k, 3)) / 3;
  const order = shortlist.map((k, i) => ({ k, i })).sort((a, b) => share(b.k) - share(a.k) || expected(b.k) - expected(a.k) || a.i - b.i).map(({ k }) => k);
  const need = (wide.need.need_procedure! + 1 - wide.need.general_enough! + close.specific![order[0]!]!) / 3;
  if (need < gate) return { loaded: [], offered: [], injected: false };
  const load = order.filter((k) => (exact(k) >= 0.8 && share(k) >= 0.1) || (share(k) >= 0.5 && expected(k) >= 0.7)).slice(0, 3), top = load[0];
  const key = (k: string) => sources![k]!.slice('skill:'.length);
  return {
    loaded: load.map(key), offered: order.filter((k) => !load.includes(k) && expected(k) >= 0.7).slice(0, 4).map(key),
    injected: top !== undefined && share(top) >= 0.8 && exact(top) >= 0.95 && (wide.pick[top] ?? 0) >= 0.5,
  };
}

const read = (dir: string, model: string): Rows => {
  const rows: Rows = new Map(readJsonl<SweepRow>(join(RESULTS, dir, 'decisions.jsonl')).map((r) => [r.id, r]));
  for (const r of rows.values()) {
    if (r.raw?.model !== model) throw new Error(`${dir}: ${r.id} not answered by ${model}`);
    if (replay(r, 0.5).loaded.join() !== r.loaded.map((p) => p.key).join()) throw new Error(`${dir}: ${r.id} does not replay to the stored loads`);
  }
  return rows;
};
/** Control on 1.13.0, then the two runs of 1.16.0. */
const three = (dirs: string[]) => dirs.map((d, i) => read(d, i ? 'jev-1.16.0' : 'jev-1.13.0'));
const everyday = three(['2026-12-24T17-40-24-sweep', '2026-12-24T17-39-52-sweep', '2026-12-24T17-40-55-sweep']);
const seeds = three(['2026-12-24T17-43-10-sweep-seeds', '2026-12-24T17-41-26-sweep-seeds', '2026-12-24T17-45-01-sweep-seeds']);
const full = three(['2026-12-24T11-57-32-sweep', '2026-12-24T11-54-52-sweep', '2026-12-24T12-00-10-sweep']);
console.log(`Replay at gate 0.5 gives the stored loads, in order, for all ${[...everyday, ...seeds, ...full].reduce((n, r) => n + r.size, 0)} stored decisions.\n`);

type Test = (id: string, o: Outcome) => boolean;
const loads: Test = (_, o) => o.loaded.length > 0;
const shows: Test = (_, o) => o.loaded.length + o.offered.length > 0;
const injects: Test = (_, o) => o.injected;
const usefulLoad: Test = (id, o) => o.loaded.some((k) => rate(id, k) === 'useful');
const usefulLoadUnrated: Test = (id, o) => o.loaded.some((k) => rate(id, k) !== 'not');
const usefulLoadBlind: Test = (id, o) => o.loaded.some((k) => blind.get(id)!.useful.includes(k));
const usefulShownBlind: Test = (id, o) => [...o.loaded, ...o.offered].some((k) => blind.get(id)!.useful.includes(k));
const usefulShown: Test = (id, o) => [...o.loaded, ...o.offered].some((k) => rate(id, k) === 'useful');
const usefulShownUnrated: Test = (id, o) => [...o.loaded, ...o.offered].some((k) => rate(id, k) !== 'not');

function line(label: string, runs: Rows[], ids: string[], test: Test) {
  const [before, ...after] = runs.map((rows, i) => new Set(ids.filter((id) => test(id, replay(rows.get(id)!, i ? 0.3 : 0.5)))));
  const pair = (now: Set<string>[]) => {
    const gain = ids.filter((id) => now.every((r) => r.has(id)) && !before!.has(id)).length, lose = ids.filter((id) => !now.some((r) => r.has(id)) && before!.has(id)).length;
    return { counts: `${gain} / ${lose}`, p: exactSignTest(gain, lose).toFixed(3) };
  };
  const count = (s: Set<string>) => `${s.size} (${wilson(s.size, ids.length)})`;
  console.log(`| ${label} | ${ids.length} | ${count(before!)} | ${after.map(count).join('; ')} | ${after.map((r) => pair([r])).map((x) => `${x.counts}, p = ${x.p}`).join('; ')} | ${pair(after).counts} |`);
}
console.log('jev-1.13.0 at gate 0.5 against jev-1.16.0 at gate 0.3. Gained / lost: exact sign test for each run, not corrected for the number of rows. The runs share one control, so their tests are not independent.\n');
console.log('| | Requests | 1.13.0 | 1.16.0, run 1; run 2 | Gained / lost, run 1; run 2 | Gained / lost, both runs agreeing (description) |');
console.log('|---|---:|---|---|---|---|');
const all = [...everyday[0]!.keys()];
line('Everyday: loads', everyday, all, loads);
line('Everyday, the 60 written for E25: loads', everyday, all.filter((id) => !/^t1\d\d/.test(id)), loads);
line('Everyday: loads or offers', everyday, all, shows);
line('Everyday: injects', everyday, all, injects);
const part = (split: 'dev' | 'test', needed: boolean) => [...full[0]!.keys()].filter((id) => splitOf(id) === split && (blind.get(id)!.need !== 'none') === needed);
for (const split of ['test', 'dev'] as const) for (const [name, runs] of [['Short', seeds], ['Full-length', full]] as const) {
  const needed = part(split, true), none = part(split, false), at = `${name}, ${split}`;
  line(`${at}, skill needed: useful load`, runs, needed, usefulLoad);
  line(`${at}, skill needed: useful load, unrated counted`, runs, needed, usefulLoadUnrated);
  line(`${at}, skill needed: useful load, blind labels only`, runs, needed, usefulLoadBlind);
  line(`${at}, skill needed: useful skill loaded or offered`, runs, needed, usefulShown);
  line(`${at}, skill needed: useful skill loaded or offered, unrated counted`, runs, needed, usefulShownUnrated);
  line(`${at}, skill needed: useful skill loaded or offered, blind labels only`, runs, needed, usefulShownBlind);
  line(`${at}, skill needed: injects`, runs, needed, injects);
  line(`${at}, none needed: loads`, runs, none, loads);
}

// E25 C gave these prompts to agents, on 1.13.0 with the gate at 0.5. This is only what the router would hand them.
const agents = readJsonl<{ id: string }>(join(RESULTS, '2026-12-24-e25-evaluation', 'rows-c-haiku-loadout.jsonl')).map((r) => r.id).filter((id) => blind.get(id)!.need !== 'none');
line('E25 C prompts, skill needed: useful skill loaded or offered', full, agents, usefulShown);
line('E25 C prompts, skill needed: injects', full, agents, injects);

console.log('\nWhat a config gets that sets only one of the two values (loads; 1.16.0 as run 1, run 2):\n');
console.log('| Version, gate | Everyday: loads, of 90 | Everyday: loads or offers | Short, test, skill needed: useful load, of 84 | Full-length, test, skill needed: useful load, of 84 |');
console.log('|---|---|---|---|---|');
const needed = part('test', true);
for (const [name, runs, gate] of [['1.13.0, 0.5 (the defaults at 9200812)', [0], 0.5], ['1.13.0, 0.3', [0], 0.3], ['1.16.0, 0.5', [1, 2], 0.5], ['1.16.0, 0.3 (the candidate)', [1, 2], 0.3]] as const) {
  const cell = (set: Rows[], ids: string[], test: Test) => runs.map((i) => ids.filter((id) => test(id, replay(set[i]!.get(id)!, gate))).length).join(', ');
  console.log(`| ${name} | ${cell(everyday, all, loads)} | ${cell(everyday, all, shows)} | ${cell(seeds, needed, usefulLoad)} | ${cell(full, needed, usefulLoad)} |`);
}
const v14 = read('2026-12-24T11-59-35-sweep', 'jev-1.14.0');
const dev = (rows: Rows, gate: number, ids: string[], test: Test) => ids.filter((id) => test(id, replay(rows.get(id)!, gate))).length;
console.log('\n`jev-latest` meant 1.14.0 on 2026-12-24. Its only stored answers are full-length dev requests: useful load of 44 that need a skill, loads on 55 that need none.\n');
for (const [name, rows, gate] of [['1.13.0, 0.5', full[0]!, 0.5], ['1.14.0, 0.5', v14, 0.5], ['1.14.0, 0.3', v14, 0.3]] as const) {
  console.log(`- ${name}: ${dev(rows, gate, part('dev', true), usefulLoad)}, ${dev(rows, gate, part('dev', false), loads)}`);
}
