/** C23: how often the rule passes, by simulation (no model calls, $0). Rates: C21's stored comparison (check.md). */
import { rng } from '../../lib.js';
import { lossP, MARGIN, pairedInterval } from './stats.js';

const random = rng(23), RUNS = 20_000;
/** Counts for n requests where both succeed, only the candidate, only the control. */
const draw = (n: number, both: number, gain: number, lose: number) => {
  const c = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { const u = random(); c[u < both ? 0 : u < both + gain ? 1 : u < both + gain + lose ? 2 : 3]!++; }
  return c as [number, number, number, number];
};
const noLoss = (n: number, r: number[]) => pairedInterval(...draw(n, r[0]!, r[1]!, r[2]!)).low > -MARGIN.useful;
const noExtra = (n: number, r: number[]) => pairedInterval(...draw(n, r[0]!, r[1]!, r[2]!)).high < MARGIN.needless;
const noVeto = (n: number, r: number[]) => { const [, g, l] = draw(n, r[0]!, r[1]!, r[2]!); return lossP(g, l) >= 0.05; };

// [both, only 1.16.0, only 1.13.0]. "Equal" splits C21's discordant share evenly; "as in C21" keeps its full-length losses.
const SHORT = { load: [0.53, 0.05, 0.05], needless: [0.17, 0.07, 0.07], shown: [0.62, 0.06, 0.06], inject: [0.10, 0.06, 0.06] };
const FULL_EQUAL = { load: [0.66, 0.04, 0.04], shown: [0.74, 0.035, 0.035], inject: [0.11, 0.05, 0.05] };
const C21 = { load: [0.67, 0.03, 0.05], shown: [0.73, 0.0, 0.07], inject: [0.10, 0.01, 0.09] };
/** Planned sizes, or the ones given: power.ts <need> <none> <full-length need>. */
const [NEED, NONE, FULL_NEED] = (process.argv.length > 4 ? process.argv.slice(2).map(Number) : [128, 172 + 60, 60]) as [number, number, number];
const share = (f: () => boolean) => { let k = 0; for (let i = 0; i < RUNS; i++) if (f()) k++; return `${((100 * k) / RUNS).toFixed(0)}%`; };

// The interval itself: how often it covers the true difference.
for (const [name, n, r] of [['equal', NEED, SHORT.load], ['lost injections', NEED, C21.inject]] as const) console.log(`coverage of the 95% interval, ${name}: ${share(() => { const i = pairedInterval(...draw(n, r[0]!, r[1]!, r[2]!)), d = r[1]! - r[2]!; return i.low <= d && d <= i.high; })}`);
console.log(`\nIf the two are equal, each check passes: useful load ${share(() => noLoss(NEED, SHORT.load))}, needless ${share(() => noExtra(NONE, SHORT.needless))}, loaded or offered ${share(() => noLoss(NEED, SHORT.shown))}, injected ${share(() => noLoss(NEED, SHORT.inject))}, full-length guard ${share(() => noVeto(FULL_NEED, FULL_EQUAL.load) && noVeto(FULL_NEED, FULL_EQUAL.shown) && noVeto(FULL_NEED, FULL_EQUAL.inject))}`);
const all = (s: typeof SHORT, f: typeof C21) => share(() => noLoss(NEED, s.load) && noExtra(NONE, s.needless) && noLoss(NEED, s.shown) && noLoss(NEED, s.inject) && noVeto(FULL_NEED, f.load) && noVeto(FULL_NEED, f.shown) && noVeto(FULL_NEED, f.inject));
console.log(`If equal everywhere, the whole rule passes: ${all(SHORT, FULL_EQUAL)}`);
console.log(`If short is equal and full-length loses as in C21: rule passes ${all(SHORT, C21)}; the guard alone vetoes ${share(() => !(noVeto(FULL_NEED, C21.load) && noVeto(FULL_NEED, C21.shown) && noVeto(FULL_NEED, C21.inject)))}`);
console.log(`If short loses as full-length did in C21: rule passes ${all({ ...C21, needless: SHORT.needless }, C21)}; injection check alone passes ${share(() => noLoss(NEED, C21.inject))}, loaded or offered ${share(() => noLoss(NEED, C21.shown))}`);
for (const loss of [0.05, 0.10]) console.log(`If useful loads fall by ${loss * 100} points: that check passes ${share(() => noLoss(NEED, [0.53, 0.05, 0.05 + loss]))}`);
