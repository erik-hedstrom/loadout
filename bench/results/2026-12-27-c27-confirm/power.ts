/** C27: how often the study passes, by simulation ($0). The rates are the rule's own on C23's short requests and C1's test split, which helped to choose it. */
import { join } from 'node:path';
import { pairedInterval, readJsonl, RESULTS, rng, splitOf } from '../../lib.js';
import { cutsNeedless, keepsUseful, pair, policyOf, readLabels, score, type Outcome } from '../../score.js';
import type { SweepRow } from '../../sweep.js';
import { RULE } from './plan.js';

/** Requests on which it holds for both rules, only the new one, only today's, neither. */
type Cells = [number, number, number, number];
const random = rng(27), RUNS = 20_000;
const c23 = join(RESULTS, '2026-12-26-c23-confirm'), c1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const sets = [
  { rows: readJsonl<SweepRow>(join(c23, 'short-1.13.0', 'decisions.jsonl')), labels: readLabels(['', '-offers', '-f7'].map((x) => join(c23, `judge-short${x}`))) },
  { rows: readJsonl<SweepRow>(join(c1, 'decisions.jsonl')).filter((r) => splitOf(r.id) === 'test'), labels: readLabels([c1]) },
];
const cells = (among: (o: Outcome) => boolean, test: (o: Outcome) => boolean) => sets
  .map(({ rows, labels }) => pair(score(rows, labels, policyOf()), score(rows, labels, policyOf(JSON.stringify({ promptRule: RULE }))), among, test))
  .reduce<Cells>((sum, p) => [sum[0] + p.both, sum[1] + p.gained, sum[2] + p.lost, sum[3] + p.neither], [0, 0, 0, 0]);
const draw = (rates: Cells, n: number): Cells => {
  const total = rates.reduce((a, b) => a + b), c: Cells = [0, 0, 0, 0];
  for (let j = 0; j < n; j++) {
    let x = random() * total, at = 0;
    while (x >= rates[at]!) x -= rates[at++]!;
    c[at]!++;
  }
  return c;
};
const often = (passes: () => boolean) => { let k = 0; for (let i = 0; i < RUNS; i++) k += Number(passes()); return `${((100 * k) / RUNS).toFixed(0)}%`; };

const helped = (o: Outcome) => o.ratings.includes('helpful');
const useful = cells((o) => o.need !== 'none', helped), needless = cells((o) => o.need === 'none', (o) => o.ratings.length > 0), essential = cells((o) => o.need === 'essential', helped);
const [both, gained, lost, neither] = useful, sum = (c: Cells) => c.reduce((a, b) => a + b), share = sum(essential) / sum(useful);
const losing = (times: number): Cells => [both + lost - times * lost, gained, times * lost, neither];
const mark1 = (c: Cells) => keepsUseful(pairedInterval(...c));
/** The veto too, if essential requests are lost and gained as often as the others. */
const withVeto = (rates: Cells, n: number) => {
  const few = draw(rates, Math.round(n * share)), rest = draw(rates, n - Math.round(n * share));
  return few[1] >= few[2] && mark1(few.map((x, i) => x + rest[i]!) as Cells);
};

console.log(`By both rules / only the new one / only today's / neither. Useful skill shown when needed: ${useful.join(' / ')}; of these, essential: ${essential.join(' / ')}. Something shown when none is needed: ${needless.join(' / ')}.\n`);
console.log('| Requests that need a skill | Rule | At these rates | if it loses none | twice as many | three times as many |\n|---:|---|---|---|---|---|');
for (const n of [260, 230, 200]) {
  console.log(`| ${n} | mark 1 | ${[1, 0, 2, 3].map((times) => often(() => mark1(draw(losing(times), n)))).join(' | ')} |`);
  console.log(`| ${n} | mark 1 and the veto on ${Math.round(n * share)} essential requests, lost as often as the others | ${[1, 0, 2, 3].map((times) => often(() => withVeto(losing(times), n))).join(' | ')} |`);
}
console.log(`\nMark 2 passes at these rates with 340 requests that need none: ${often(() => { const [a, b, c, d] = draw(needless, 340); return cutsNeedless({ both: a, gained: b, lost: c, ...pairedInterval(a, b, c, d) }); })}.`);
