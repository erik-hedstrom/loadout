/** C27: how often the marks pass, by simulation ($0). The rates are the rule's own on C23's short requests and C1's test split, which helped to choose it. */
import { join } from 'node:path';
import { pairedInterval, readJsonl, RESULTS, rng, splitOf } from '../../lib.js';
import { pair, policyOf, readLabels, score, type Outcome } from '../../score.js';
import type { SweepRow } from '../../sweep.js';
import { RULE } from './plan.js';

type Cells = [number, number, number, number];
const random = rng(27), RUNS = 20_000;
const c23 = join(RESULTS, '2026-12-26-c23-confirm'), c1 = join(RESULTS, '2026-10-08T13-13-52-sweep');
const sets = [
  { rows: readJsonl<SweepRow>(join(c23, 'short-1.13.0', 'decisions.jsonl')), labels: readLabels(['', '-offers', '-f7'].map((x) => join(c23, `judge-short${x}`))) },
  { rows: readJsonl<SweepRow>(join(c1, 'decisions.jsonl')).filter((r) => splitOf(r.id) === 'test'), labels: readLabels([c1]) },
];
/** Requests on which it holds for both rules, only the new one, only today's, neither. */
const cells = (among: (o: Outcome) => boolean, test: (o: Outcome) => boolean) => sets
  .map(({ rows, labels }) => pair(score(rows, labels, policyOf()), score(rows, labels, policyOf(JSON.stringify({ promptRule: RULE }))), among, test))
  .reduce<Cells>((sum, p) => [sum[0] + p.both, sum[1] + p.gained, sum[2] + p.lost, sum[3] + p.neither], [0, 0, 0, 0]);
const passes = (rates: Cells, n: number, ok: (c: Cells) => boolean) => {
  const total = rates.reduce((a, b) => a + b);
  let k = 0;
  for (let i = 0; i < RUNS; i++) {
    const c: Cells = [0, 0, 0, 0];
    for (let j = 0; j < n; j++) {
      let x = random() * total, at = 0;
      while (x >= rates[at]!) x -= rates[at++]!;
      c[at]!++;
    }
    k += Number(ok(c));
  }
  return `${((100 * k) / RUNS).toFixed(0)}%`;
};

const useful = cells((o) => o.need !== 'none', (o) => o.ratings.includes('helpful')), needless = cells((o) => o.need === 'none', (o) => o.ratings.length > 0);
const [both, gained, lost, neither] = useful;
const losing = (times: number): Cells => [both + lost - times * lost, gained, times * lost, neither];
console.log(`Useful skill shown when needed, by both / only the new rule / only today's / neither: ${useful.join(' / ')}. Something shown when none is needed: ${needless.join(' / ')}.\n`);
console.log('| Requests that need a skill | Mark 1 passes at these rates | if it loses none | twice as many | three times as many |\n|---:|---|---|---|---|');
for (const n of [260, 230, 200]) console.log(`| ${n} | ${[1, 0, 2, 3].map((times) => passes(losing(times), n, (c) => pairedInterval(...c).low > -0.05)).join(' | ')} |`);
console.log(`\nMark 2 passes at these rates with 340 requests that need none: ${passes(needless, 340, (c) => 3 * (c[0] + c[1]) <= 2 * (c[0] + c[2]) && pairedInterval(...c).high < 0)}.`);
