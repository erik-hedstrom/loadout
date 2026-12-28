/** bench/score.ts: the marks a rule or a Jev version has to pass, and labels that are missing. The C23 counts are in prompt-rule.test.ts. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { storedPolicy } from '../bench/need-audit.js';
import { marks, policyOf, readLabels, score, type Outcome, type Rating } from '../bench/score.js';
import type { SweepRow } from '../bench/sweep.js';

const temps: string[] = [];
afterAll(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const labels = (blind: unknown[], verdicts?: unknown[], request = 'Request r') => {
  const dir = mkdtempSync(join(tmpdir(), 'loadout-score-'));
  temps.push(dir);
  const write = (name: string, rows: unknown[]) => writeFileSync(join(dir, name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  write('decisions.jsonl', [{ id: 'r', request }, { id: 'no-answer', request: 'No answer' }]);
  if (blind.length) write('judge-blind.jsonl', blind);
  if (verdicts) write('judge-verdicts.jsonl', verdicts);
  return dir;
};

/** Requests numbered from 0: the first `n` of a side show skills with these ratings, the others show nothing. */
type Group = { need: Outcome['need']; size: number; control: [number, Rating]; now: [number, Rating] };
const side = (groups: Group[], which: 'control' | 'now') => new Map(groups.flatMap((g, i) =>
  Array.from({ length: g.size }, (_, n): [string, Outcome] => [`${i}-${n}`, { need: g.need, ratings: n < g[which][0] ? [g[which][1]] : [], loaded: 0, tokens: 1, stopped: 0 }])));
const run = (change: { helpful?: number; none?: number; essential?: number; bad?: Rating } = {}) => {
  const groups: Group[] = [
    { need: 'helpful', size: 200, control: [140, 'helpful'], now: [change.helpful ?? 140, 'helpful'] },
    { need: 'essential', size: 20, control: [20, 'helpful'], now: [change.essential ?? 20, 'helpful'] },
    { need: 'none', size: 300, control: [90, 'neutral'], now: [change.none ?? 60, change.bad ?? 'neutral'] },
  ];
  return marks(side(groups, 'control'), side(groups, 'now'));
};

describe('the marks', () => {
  it('pass when nothing useful is lost and a third fewer needless lists are shown', () => {
    expect(run()).toMatchObject({ passes: true, shownLoss: false, useful: { both: 160, gained: 0, lost: 0 }, needless: { both: 60, lost: 30 } });
  });

  it.each([
    ['61 needless lists of 90', { none: 61 }, 'needless'],
    ['12 useful ones lost', { helpful: 128 }, 'useful'],
    ['one essential request lost', { essential: 19 }, 'noEssentialLoss'],
    ['misleading skills where there were none', { bad: 'misleading' as const }, 'noMoreMisled'],
  ])('fail with %s', (_what, change, mark) => {
    const { passes, verdict } = run(change);
    expect(passes).toBe(false);
    expect(Object.entries(verdict).filter(([, ok]) => !ok).map(([k]) => k)).toEqual([mark]);
  });

  it('say when a pass is still a loss', () => {
    expect(run({ helpful: 135 })).toMatchObject({ passes: true, shownLoss: true });
  });

  it('compare only the requests that both sides have', () => {
    const [a, b] = [side([{ need: 'helpful', size: 3, control: [3, 'helpful'], now: [3, 'helpful'] }], 'control'), new Map<string, Outcome>()];
    b.set('0-1', a.get('0-1')!);
    expect(marks(a, b).useful).toMatchObject({ both: 1, gained: 0, lost: 0, neither: 0 });
  });
});

describe('labels', () => {
  /** One request on which Jev finds `a` and `b` an exact fit. */
  const rows = [{
    id: 'r', request: 'Request r', raw: {
      model: 'fake', shortlist: ['a', 'b'], sources: { a: 'skill:a', b: 'skill:b' },
      wide: { pick: { a: 0.5, b: 0.4 }, need: { need_procedure: 1, general_enough: 0 }, tier: {}, inputTokens: 10, ms: 1 },
      close: { pick: { a: 0.5, b: 0.4 }, fit: { a: { 3: 1 }, b: { 3: 1 } }, specific: { a: 1, b: 1 }, inputTokens: 5, ms: 1 },
    },
  }, { id: 'no-answer', request: 'No answer' }, { id: 'no-label', raw: {} }] as unknown as SweepRow[];
  const blind = [{ id: 'r', need: 'helpful', useful: ['a'], note: '' }, { id: 'no-answer', need: 'none', useful: [], note: '' }];
  const rated = (loaded: object[]) => [{ id: 'r', loaded, note: '' }];
  const ratings = (dirs: string[], ratedOnly?: boolean, missing?: Rating) => [...score(rows, readLabels(dirs, ratedOnly), policyOf(), missing)].map(([id, o]) => [id, o.ratings]);

  it('take the first rating, then the blind list, and leave out what has no answer or label', () => {
    const first = labels(blind, rated([{ key: 'b', rating: 'misleading' }])), second = labels([], rated([{ key: 'b', rating: 'helpful' }]));
    expect(ratings([first, second])).toEqual([['r', ['helpful', 'misleading']]]);
    expect(ratings([second, first])).toEqual([['r', ['helpful', 'helpful']]]);
    expect(ratings([labels(blind, rated([{ key: 'a', rating: 'neutral' }]))])).toEqual([['r', ['neutral', undefined]]]);
    expect(ratings([labels(blind)])).toEqual([['r', ['helpful', undefined]]]);
  });

  it('count a skill nobody rated as asked, and the blind list as no rating when it was rated too', () => {
    const dir = labels(blind, [...rated([]), ...rated([])]);
    expect(ratings([dir], false, 'misleading')).toEqual([['r', ['helpful', 'misleading']]]);
    expect(ratings([dir], true, 'misleading')).toEqual([['r', ['misleading', 'misleading']]]);
    expect(ratings([dir], true, 'helpful')).toEqual([['r', ['helpful', 'helpful']]]);
  });

  it('are refused while a rating that is missing has not been asked for twice', () => {
    const once = rated([{ key: 'a', rating: 'helpful' }]);
    expect(() => ratings([labels(blind)], true, 'helpful')).toThrow(/ratings are not finished: a for r/);
    expect(() => ratings([labels(blind, once)], true, 'helpful')).toThrow(/ratings are not finished: b for r/);
    expect(ratings([labels(blind, [...once, ...rated([{ key: 'b', rating: 'neutral' }])])], true)).toEqual([['r', ['helpful', 'neutral']]]);
    expect(ratings([labels(blind, [...once, ...rated([])])], true, 'misleading')).toEqual([['r', ['helpful', 'misleading']]]);
  });

  it('hold only for the text that was labelled, not for another form with the same id', () => {
    expect(() => ratings([labels(blind, undefined, 'The long form of request r')])).toThrow(/r is not the request that was labelled/);
    expect(() => ratings([labels(blind), labels([], [], 'The long form of request r')])).toThrow(/two texts for r/);
  });

  it('refuse a folder without blind labels, a repeated request and a misspelled policy value', () => {
    expect(() => readLabels([labels([], [])])).toThrow(/judge-blind/);
    expect(() => score([rows[0]!, rows[0]!], readLabels([labels(blind)]), policyOf())).toThrow(/duplicate/);
    for (const [bad, named] of [['{"promptrule":{}}', /promptrule/], ['{"promptRule":{"none":0.2,"Fit":0.6}}', /promptRule\.Fit/], ['{"promptRule":{"fit":0.6}}', /without both/], ['{"inject":{"shares":1}}', /inject\.shares/]] as const) expect(() => policyOf(bad)).toThrow(named);
    expect(policyOf('{"need":0.4,"inject":{"share":0.9}}')).toEqual({ ...storedPolicy, need: 0.4, inject: { ...storedPolicy.inject, share: 0.9 } });
  });
});
