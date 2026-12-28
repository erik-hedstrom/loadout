/** What today's policy and C26's rule for prompts show on stored Jev answers: the counts RESULTS gives for C23, C26 and C27. */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readJsonl } from '../bench/lib.js';
import { storedPolicy } from '../bench/need-audit.js';
import { readLabels, score, shown as show, totals, type Scored } from '../bench/score.js';
import type { RawRouting } from '../src/types.js';

const RESULTS = join(import.meta.dirname, '../bench/results');
const C23 = join(RESULTS, '2026-12-26-c23-confirm'), C27 = join(RESULTS, '2026-12-27-c27-confirm');
const P60: Scored = { ...storedPolicy, promptRule: { none: 0.2, fit: 0.6 } };

describe('on stored Jev answers', () => {
  it.each<['short' | 'full', string, string, Scored, object]>([
    ['short', '1.13.0', 'today', storedPolicy, { useful: 41, needless: 105, shown: 315, injected: 18, injectedHelpful: 12, stops: 0 }],
    ['short', '1.13.0', 'promptRule', P60, { useful: 42, needless: 52, shown: 162, injected: 18, injectedHelpful: 12, stops: 247 }],
    ['full', '1.13.0', 'today', storedPolicy, { useful: 22, needless: 38, shown: 131, injected: 7, injectedHelpful: 7, stops: 0 }],
    ['full', '1.13.0', 'promptRule', P60, { useful: 22, needless: 17, shown: 70, injected: 7, injectedHelpful: 7, stops: 91 }],
    ['short', '1.16.0', 'promptRule', P60, { useful: 39, needless: 39, shown: 135, injected: 11, injectedHelpful: 10, stops: 238 }],
    ['full', '1.16.0', 'promptRule', P60, { useful: 20, needless: 15, shown: 59, injected: 4, injectedHelpful: 4, stops: 83 }],
  ])('C23 %s %s, %s', (form, model, _name, policy, expected) => {
    const labels = readLabels(['', '-offers', '-f7'].map((pass) => join(C23, `judge-${form}${pass}`)));
    const [needed, none] = form === 'short' ? [63, 297] : [30, 110];
    expect(totals(score(readJsonl(join(C23, `${form}-${model}/decisions.jsonl`)), labels, policy))).toMatchObject({ needed, none, ...expected });
  });

  it.each<[string, Scored, object]>([
    ['today', storedPolicy, { useful: 132, essentialServed: 21, needless: 98, shown: 563, misleading: 79, misled: 70, injected: 40, stops: 0 }],
    ['promptRule', P60, { useful: 120, essentialServed: 20, needless: 41, shown: 287, misleading: 19, misled: 17, injected: 39, stops: 394 }],
  ])('C27 1.13.0, %s', (_name, policy, expected) => {
    const labels = readLabels([join(C27, 'labels'), join(C27, 'ratings')], true);
    expect(totals(score(readJsonl(join(C27, 'jev-1.13.0/decisions.jsonl')), labels, policy))).toMatchObject({ needed: 260, none: 340, unrated: 0, ...expected });
  });

  it.each([
    ['2026-10-16T18-14-42-popular+bm25+hybrid+loadout', { 1000: [102, 1], 5000: [102, 1], 20000: [101, 1] }],
    ['2026-10-16T18-24-39-popular+bm25+hybrid+loadout', { 1000: [104, 1], 5000: [102, 1], 20000: [99, 1] }],
  ])('synthetic tasks, test split, %s: the right skill shown, and a skill shown where none exists', (dir, expected) => {
    const got: Record<number, [number, number]> = {};
    for (const r of readJsonl<{ split: string; size: number; gold: string[]; raw?: RawRouting }>(join(RESULTS, dir, 'rows.jsonl'))) {
      if (r.split !== 'test' || !r.raw) continue;
      const shown = show(r.raw, P60).keys, at = (got[r.size] ??= [0, 0]);
      if (r.gold.length) at[0] += Number(r.gold.every((g) => shown.includes(g)));
      else at[1] += Number(shown.length > 0);
    }
    expect(got).toEqual(expected);
  });
});
