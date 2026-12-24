// C20, post hoc: does the score that opens Jev's gate separate C1 requests that need a skill better than
// retrieval's does? Paired DeLong intervals for the difference in AUC, uncorrected. No calls.
//   npx tsx bench/results/2026-12-24-c20-retrieval/auc.mjs
import { join } from 'node:path';
import { readJsonl, RESULTS, splitOf } from '../../lib.ts';

const labels = readJsonl(join(RESULTS, '2026-10-08T13-13-52-sweep', 'judge-blind.jsonl'));
const jev = new Map(readJsonl(join(RESULTS, '2026-12-24T11-57-32-sweep', 'decisions.jsonl')).map((r) => [r.id, r.need]));
const rankings = new Map(readJsonl(join(import.meta.dirname, 'rankings.jsonl')).map((r) => [r.id, r]));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs) => { const m = mean(xs); return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1); };
const wins = (a, b) => (a > b ? 1 : a === b ? 0.5 : 0);
/** Each request's share of won pairs; the mean of either list is the AUC. */
const parts = (need, none, score) => [need.map((p) => mean(none.map((n) => wins(score(p), score(n))))), none.map((n) => mean(need.map((p) => wins(score(p), score(n)))))];

for (const split of ['dev', 'test']) {
  const ids = (wanted) => labels.filter((b) => splitOf(b.id) === split && (b.need !== 'none') === wanted).map((b) => b.id);
  const need = ids(true), none = ids(false);
  const mine = parts(need, none, (id) => jev.get(id));
  for (const [name, list, gate] of [['embeddings', 'embeddings', 'cosine'], ['fusion-cosine', 'fusion', 'cosine'], ['bm25', 'bm25', 'bm25'], ['fusion-bm25', 'fusion', 'bm25']]) {
    const other = parts(need, none, (id) => rankings.get(id)[list][0]?.[gate] ?? 0);
    const [p, n] = mine.map((xs, side) => xs.map((x, i) => x - other[side][i]));
    const half = 1.96 * Math.sqrt(variance(p) / p.length + variance(n) / n.length);
    console.log(`${split} | ${name}: Jev ${mean(mine[0]).toFixed(3)}, retrieval ${mean(other[0]).toFixed(3)}, difference ${mean(p).toFixed(3)} (${(mean(p) - half).toFixed(3)} to ${(mean(p) + half).toFixed(3)})`);
  }
}
