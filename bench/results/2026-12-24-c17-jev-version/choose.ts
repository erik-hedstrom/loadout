/**
 * C17's choice rule on C1 dev (bench/RESULTS.md, "C17 method"), fixed before the first sweep. No model calls.
 *   npx tsx choose.ts                                   the floors, from C13's three C1 sweeps
 *   npx tsx choose.ts <control> <1.16 run 1> <1.16 run 2>
 * Added 2026-12-26 (F8): a paired test for each run. The registered pairing asks two 1.16.0 runs to agree against one
 * control run, which makes gains and losses unequally likely when nothing differs. The rule still uses it, as registered.
 */
import { join } from 'node:path';
import { readJsonl, RESULTS, splitOf } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const C13 = ['2026-10-16T17-54-45-sweep', '2026-10-16T18-15-07-sweep', '2026-10-16T18-22-14-sweep'].map((d) => join(RESULTS, d));
const MAX_FALLBACKS = 15;
const MEASURES = ['useful loaded when needed', 'quiet when none needed', 'loads that are useful'] as const;

const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C1, 'judge-blind.jsonl')).map((b) => [b.id, b]));
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));

/** As in judge.ts: a rating given with the loaded set in view wins over the blind list. */
function useful(id: string, key: string, unratedUseful: boolean): boolean {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  if (rating) return rating === 'helpful';
  return blind.get(id)!.useful.includes(key) || unratedUseful;
}

function load(dir: string, version: string): SweepRow[] {
  const rows = readJsonl<SweepRow>(join(dir, 'decisions.jsonl'));
  const fallbacks = rows.filter((r) => r.warning?.includes('used keyword ranking')).length;
  if (rows.length !== 300 || new Set(rows.map((r) => r.id)).size !== 300) throw new Error(`${dir}: not 300 distinct requests`);
  if (rows.some((r) => r.raw && r.raw.model !== version)) throw new Error(`${dir}: a row was not answered by ${version}`);
  if (fallbacks > MAX_FALLBACKS) throw new Error(`${dir}: ${fallbacks} keyword fallbacks; not usable for the choice`);
  return rows.filter((r) => splitOf(r.id) === 'dev');
}

const succeeds = (r: SweepRow, unratedUseful: boolean) =>
  blind.get(r.id)!.need === 'none' ? r.loaded.length === 0 : r.loaded.some((p) => useful(r.id, p.key, unratedUseful));

/** [successes, total] per measure. */
function measure(rows: SweepRow[], unratedUseful: boolean): [number, number][] {
  const needed = rows.filter((r) => blind.get(r.id)!.need !== 'none');
  const none = rows.filter((r) => blind.get(r.id)!.need === 'none');
  const loads = rows.flatMap((r) => r.loaded.map((p) => useful(r.id, p.key, unratedUseful)));
  return [
    [needed.filter((r) => succeeds(r, unratedUseful)).length, needed.length],
    [none.filter((r) => succeeds(r, unratedUseful)).length, none.length],
    [loads.filter(Boolean).length, loads.length],
  ];
}

/** Lower 95% Wilson bound, unrounded (lib.ts's wilson() returns text). */
function lower([k, n]: [number, number]): number {
  if (!n) return 0;
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  return (p + (z * z) / (2 * n)) / d - (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
}

/** Exact two-sided sign test. */
function signTest(wins: number, losses: number): number {
  const n = wins + losses;
  let choose = 1, tail = 0;
  for (let i = 0; i <= Math.min(wins, losses); i++) {
    tail += choose;
    choose = (choose * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

const percent = (x: number) => `${(100 * x).toFixed(1)}%`;
const assumptions = [false, true] as const;
const label = (u: boolean) => (u ? 'unrated useful' : 'unrated not useful');
const earlier = C13.map((d) => load(d, 'jev-1.13.0'));
const floors = assumptions.map((u) => MEASURES.map((_, m) => Math.min(...earlier.map((rows) => lower(measure(rows, u)[m]!)))));
assumptions.forEach((u, a) => MEASURES.forEach((name, m) => console.log(`floor | ${name} | ${label(u)} | ${percent(floors[a]![m]!)}`)));

const dirs = process.argv.slice(2);
if (dirs.length) {
  if (dirs.length !== 3) throw new Error('usage: choose.ts <control> <1.16 run 1> <1.16 run 2>');
  const control = new Map(load(dirs[0]!, 'jev-1.13.0').map((r) => [r.id, r]));
  const runs = dirs.slice(1).map((d) => load(d, 'jev-1.16.0'));
  const second = new Map(runs[1]!.map((r) => [r.id, r]));
  /** Failed checks under each assumption about unrated loads. */
  const failed = assumptions.map((u, a) => {
    const failures: string[] = [];
    MEASURES.forEach((name, m) => {
      const [ck, cn] = measure([...control.values()], u)[m]!;
      const cells = runs.map((rows, i) => {
        const [k, n] = measure(rows, u)[m]!;
        if ((n ? k / n : 0) < floors[a]![m]!) failures.push(`${name}, run ${i + 1}, below the floor`);
        return `${percent(k / n)} (${k}/${n})`;
      });
      console.log(`dev | ${name} | ${label(u)} | control ${percent(ck / cn)} (${ck}/${cn}) | 1.16.0 ${cells.join(' / ')}`);
    });
    for (const [name, none] of [[MEASURES[0], false], [MEASURES[1], true]] as const) {
      let wins = 0, losses = 0;
      const alone = runs.map(() => ({ wins: 0, losses: 0 }));
      for (const r of runs[0]!.filter((row) => (blind.get(row.id)!.need === 'none') === none)) {
        const both = [r, second.get(r.id)!].map((row) => succeeds(row, u));
        const before = succeeds(control.get(r.id)!, u);
        if (before && !both[0] && !both[1]) losses++;
        if (!before && both[0] && both[1]) wins++;
        both.forEach((ok, i) => { if (before && !ok) alone[i]!.losses++; if (!before && ok) alone[i]!.wins++; });
      }
      // The registered check. Its p is not printed: two runs against one control run do not gain and lose alike by chance.
      if (losses > wins && signTest(wins, losses) < 0.05) failures.push(`${name}, loses to the control`);
      console.log(`both runs agree | ${name} | ${label(u)} | for 1.16.0 ${wins}, against ${losses}`);
      alone.forEach((r, i) => console.log(`paired, run ${i + 1} alone | ${name} | ${label(u)} | for 1.16.0 ${r.wins}, against ${r.losses}, p = ${signTest(r.wins, r.losses).toFixed(3)}`));
    }
    return failures;
  });
  const all = [...new Set(failed.flat())];
  const worse = all.filter((f) => failed.every((list) => list.includes(f)));
  const unresolved = all.filter((f) => !worse.includes(f));
  console.log(`worse on: ${worse.join('; ') || 'nothing'}`);
  console.log(`unresolved: ${unresolved.join('; ') || 'nothing'}`);
  console.log(`default: ${worse.length ? 'jev-1.13.0' : 'jev-1.16.0'}`);
}
