/**
 * After the choice: why does 1.16.0 load less? C1 dev only, from stored answers, no model calls.
 * Describes where the useful skill is lost and how well the scores separate; it tries no other threshold.
 *   npx tsx diagnose.ts <sweep dir>...
 */
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../../../src/config.js';
import { closeOrder, fitOf, needScore } from '../../../src/route.js';
import { readJsonl, RESULTS, splitOf } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';

const C1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C1, 'judge-blind.jsonl')).map((b) => [b.id, b]));
const ratings = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(C1, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));
const useful = (id: string, key: string) => {
  const rating = ratings.get(id)?.find((l) => l.key === key)?.rating;
  return rating ? rating === 'helpful' : blind.get(id)!.useful.includes(key);
};
/** P(a positive scores above a negative): threshold-free, 0.5 is chance. */
const auc = (pos: number[], neg: number[]) =>
  pos.reduce((t, p) => t + neg.reduce((s, n) => s + (p > n ? 1 : p === n ? 0.5 : 0), 0), 0) / (pos.length * neg.length);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

console.log('| Sweep | Version | Needed | Useful skill shortlisted | ...and need gate open | ...and loaded | Need score: AUC, median needed / not | P(exact), shortlisted: AUC, median useful / not |');
console.log('|---|---|---:|---:|---:|---:|---|---|');
for (const dir of process.argv.slice(2)) {
  const rows = readJsonl<SweepRow>(join(dir, 'decisions.jsonl')).filter((r) => splitOf(r.id) === 'dev');
  const needed = rows.filter((r) => blind.get(r.id)!.need !== 'none');
  // The rows' shortlist carries library keys, in closeOrder; raw carries option keys in wide order.
  const candidates = (r: SweepRow) => {
    const order = closeOrder(r.raw!);
    if (order.length !== r.shortlist.length) throw new Error(`${r.id}: shortlist and raw answers differ`);
    return r.shortlist.map((p, i) => ({ useful: useful(r.id, p.key), exact: fitOf(r.raw!.close.fit[order[i]!] ?? {}, 'exact') }));
  };
  const listed = needed.filter((r) => candidates(r).some((c) => c.useful));
  const open = listed.filter((r) => needScore(r.raw!) >= DEFAULT_CONFIG.needThreshold);
  const loaded = open.filter((r) => r.loaded.some((p) => useful(r.id, p.key)));
  const need = (none: boolean) => rows.filter((r) => (blind.get(r.id)!.need === 'none') === none).map((r) => needScore(r.raw!));
  const exact = (u: boolean) => needed.flatMap(candidates).filter((c) => c.useful === u).map((c) => c.exact);
  const cell = (pos: number[], neg: number[]) => `${auc(pos, neg).toFixed(3)}, ${median(pos).toFixed(2)} / ${median(neg).toFixed(2)}`;
  console.log(`| ${dir.split('/').pop()} | ${rows[0]!.raw!.model} | ${needed.length} | ${listed.length} | ${open.length} | ${loaded.length} | ${cell(need(false), need(true))} | ${cell(exact(true), exact(false))} |`);
}
