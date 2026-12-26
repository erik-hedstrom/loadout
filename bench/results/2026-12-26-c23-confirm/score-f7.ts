/**
 * The F7 arm (80 candidates, 4 reread skills) against the shipped router, both on jev-1.13.0 with gate 0.5. Rule: METHOD.md, "F7 arm".
 *   npx tsx bench/results/2026-12-26-c23-confirm/score-f7.ts [study folder]
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readJsonl, wilson } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';
import { ARMS, outcome, type Outcome } from './replay.js';
import { lossP, MARGIN, pairedInterval } from './stats.js';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : import.meta.dirname, arm = ARMS[0]!;
const read = (dir: string) => new Map(readJsonl<SweepRow>(join(ROOT, dir, 'decisions.jsonl')).filter((r) => r.raw).map((r) => {
  if (r.raw!.model !== arm.model || outcome(r, arm.gate).loaded.join() !== r.loaded.map((p) => p.key).join()) throw new Error(`${dir}: ${r.id} has another model or does not replay`);
  return [r.id, r] as const;
}));
const pts = (x: number) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`, pc = (k: number, n: number) => `${k} of ${n} (${wilson(k, n)})`;
let passed = true;
console.log('# F7 arm\n\n| | Shipped | 80 candidates, 4 reread | Gained / lost | Difference in points (95%) | |\n|---|---|---|---|---|---|');
for (const form of ['short', 'full'] as const) {
  if (!existsSync(join(ROOT, `${form}-f7`))) { console.log(`| ${form}: not run | | | | | |`); continue; }
  const runs = [read(existsSync(join(ROOT, `${form}-1.13.0-again`)) ? `${form}-1.13.0-again` : `${form}-1.13.0`), read(`${form}-f7`)] as const;
  const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(ROOT, `judge-${form}`, 'judge-blind.jsonl')).map((l) => [l.id, l]));
  const ratings = new Map<string, string>();
  // The earlier passes win: a skill is rated again only if nobody had rated it.
  for (const x of ['-f7', '-offers', '']) { const f = join(ROOT, `judge-${form}${x}`, 'judge-verdicts.jsonl'); if (existsSync(f)) for (const v of readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(f)) for (const l of v.loaded) ratings.set(`${v.id} ${l.key}`, l.rating); }
  const useful = (id: string, k: string, generous: boolean) => { const r = ratings.get(`${id} ${k}`); return r ? r === 'helpful' : blind.get(id)!.useful.includes(k) || generous; };
  const ids = [...runs[1].keys()].filter((id) => runs[0].has(id) && blind.has(id));
  const everyday = (id: string) => id.startsWith('c23-e-'), need = ids.filter((id) => !everyday(id) && blind.get(id)!.need !== 'none'), none = ids.filter((id) => everyday(id) || blind.get(id)!.need === 'none');
  const line = (label: string, set: string[], test: (id: string, o: Outcome) => boolean, kind: 'useful' | 'needless') => {
    let both = 0, gained = 0, lost = 0, neither = 0;
    for (const id of set) { const [x, y] = runs.map((r) => test(id, outcome(r.get(id)!, arm.gate))); if (x && y) both++; else if (y) gained++; else if (x) lost++; else neither++; }
    const i = pairedInterval(both, gained, lost, neither), p = lossP(gained, lost);
    const ok = form === 'full' ? kind === 'needless' || p >= 0.05 : kind === 'useful' ? i.low > -MARGIN.useful : i.high < MARGIN.needless;
    passed &&= ok;
    console.log(`| ${form}: ${label} | ${pc(both + lost, set.length)} | ${pc(both + gained, set.length)} | ${gained} / ${lost} | ${pts(i.diff)} (${pts(i.low)} to ${pts(i.high)}) | ${ok ? 'pass' : 'fail'} |`);
  };
  for (const generous of [false, true]) {
    const how = generous ? ', unrated counted as useful' : '';
    line(`useful skill loaded${how}`, need, (id, o) => o.loaded.some((k) => useful(id, k, generous)), 'useful');
    line(`useful skill loaded or offered${how}`, need, (id, o) => [...o.loaded, ...o.offered].some((k) => useful(id, k, generous)), 'useful');
    line(`useful skill injected${how}`, need, (id, o) => o.injected !== undefined && useful(id, o.injected, generous), 'useful');
  }
  line('none needed: something loaded', none, (_, o) => o.loaded.length > 0, 'needless');
  const mean = (r: Map<string, SweepRow>) => ids.reduce((s, id) => s + r.get(id)!.raw!.wide.inputTokens! + r.get(id)!.raw!.close.inputTokens!, 0) / ids.length, [x, y] = runs.map(mean);
  console.log(`| ${form}: Jev tokens per decision | ${x!.toFixed(0)} | ${y!.toFixed(0)} | | ${(100 * (y! / x! - 1)).toFixed(0)}% | |`);
}
console.log(`\n**F7 rule: ${passed ? 'passes' : 'does not pass'}.**`);
