/**
 * Power for the C18 design (bench/RESULTS.md, "C18 method"): `npx tsx bench/c18-power.ts`.
 * The spread between tasks comes from public SkillsBench runs of Claude Code, three per task and arm
 * (bench/data/skillsbench-passes.jsonl: passes without and with the task's skills).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEntry } from './lib.js';

const RUNS = 3;
const Z95 = 1.959964;

export interface Spread {
  /** Mean over tasks of pass rate with skills minus without. */
  gain: number;
  /** Variance of that difference between tasks, run-to-run noise removed. */
  between: number;
  /** Run-to-run variance of one run per arm, both arms summed. */
  perRun: number;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Method of moments over [passes without, passes with], out of RUNS each. */
export function spread(passes: [number, number][]): Spread {
  const noise = (x: number): number => (x * (RUNS - x)) / (RUNS * (RUNS - 1));
  const diffs = passes.map(([without, withSkill]) => (withSkill - without) / RUNS);
  const gain = mean(diffs);
  const total = diffs.reduce((sum, d) => sum + (d - gain) ** 2, 0) / (diffs.length - 1);
  const perRun = mean(passes.map(([without, withSkill]) => noise(without) + noise(withSkill)));
  return { gain, perRun, between: total - perRun / RUNS };
}

/**
 * How a gap between the direct and native arms is spread over tasks. No public run has both arms, so two extremes:
 * `some`: the native arm loses a task's whole skill gain on some tasks and nothing on the rest;
 * `even`: it loses the same share of the gain on every task.
 */
export type Shape = 'some' | 'even';

/** Standard error of the mean gap over `tasks`, with `runs` per task and arm. */
export function standardError(s: Spread, gap: number, shape: Shape, tasks: number, runs: number): number {
  const lost = gap / s.gain;
  const between = shape === 'some' ? lost * (s.between + s.gain ** 2) - gap ** 2 : lost ** 2 * s.between;
  return Math.sqrt((between + s.perRun / runs) / tasks);
}

// Abramowitz and Stegun 26.2.17, error below 1e-7.
export function normalCdf(x: number): number {
  if (x < 0) return 1 - normalCdf(-x);
  const t = 1 / (1 + 0.2316419 * x);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return 1 - (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * poly;
}

/** Chance that the 95% interval of the gap lies wholly above 0. */
export const powerAboveZero = (gap: number, se: number): number => normalCdf(gap / se - Z95);

/** Chance that the 95% interval of the gap lies wholly below `limit`. */
export const powerBelow = (gap: number, se: number, limit: number): number => normalCdf((limit - gap) / se - Z95);

/** Chance that the measured gap is 0 or less. */
export const stopsEarly = (gap: number, se: number): number => normalCdf(-gap / se);

export function loadSpreads(): Record<'opus' | 'haiku', Spread> {
  const rows = readFileSync(join(import.meta.dirname, 'data/skillsbench-passes.jsonl'), 'utf8').trim().split('\n')
    .map((line) => JSON.parse(line) as { opus?: [number, number]; haiku?: [number, number] });
  return {
    opus: spread(rows.flatMap((r) => (r.opus ? [r.opus] : []))),
    haiku: spread(rows.flatMap((r) => (r.haiku ? [r.haiku] : []))),
  };
}

function main(): void {
  const spreads = loadSpreads();
  console.log(spreads);
  const range = (f: (s: Spread, shape: Shape) => number): string => {
    const all = Object.values(spreads).flatMap((s) => [f(s, 'some'), f(s, 'even')]).map((p) => Math.round(p * 100));
    return `${Math.min(...all)}-${Math.max(...all)}%`;
  };
  for (const tasks of [83, 60]) {
    for (const runs of [1, 3, 5]) {
      const above = [0.05, 0.1, 0.15]
        .map((gap) => `${gap * 100} pts ${range((s, shape) => powerAboveZero(gap, standardError(s, gap, shape, tasks, runs)))}`);
      const below = [0, 0.02]
        .map((gap) => `${gap * 100} pts ${range((s, shape) => powerBelow(gap, standardError(s, gap, shape, tasks, runs), 0.05))}`);
      const stops = range((s, shape) => stopsEarly(0.1, standardError(s, 0.1, shape, tasks, runs)));
      // A gap as large as the whole gain is the comparison of the direct arm with no skills.
      const assay = range((s, shape) => powerAboveZero(s.gain, standardError(s, s.gain, shape, tasks, runs)));
      console.log(`${tasks} tasks, ${runs} runs: above 0 at ${above.join(', ')}; below 5 pts at ${below.join(', ')}; ` +
        `0 or less at 10 pts ${stops}; skills against none ${assay}`);
    }
  }
}

if (isEntry(import.meta.url)) main();
