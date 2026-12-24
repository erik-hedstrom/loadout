import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { splitOf } from '../bench/lib.js';
import { chooseRule, difference, score, select, type Ranking } from '../bench/retrieval-arms.js';

describe('cutoffs matched to Jev on dev', () => {
  const dev = [
    { scores: [0.9, 0.8, 0.2], none: false },
    { scores: [0.7, 0.6, 0.5], none: true },
    { scores: [0.4, 0.3, 0.1], none: true },
  ];
  it('opens on as many none requests as Jev, then fills up to its number of loads', () => {
    const rule = chooseRule(dev, 1, 3);
    expect(rule).toEqual({ open: 0.4, extra: 0.6 });
    expect(dev.map((d) => select(d.scores, rule))).toEqual([[0, 1], [0], []]);
  });
  it('stays quiet on every none request when Jev did, and adds no second skill beyond its number of loads', () => {
    const rule = chooseRule(dev, 0, 0);
    expect(rule).toEqual({ open: 0.7, extra: Infinity });
    expect(dev.map((d) => select(d.scores, rule))).toEqual([[0], [], []]);
    expect(select([], { open: 0, extra: 0 })).toEqual([]);
  });
});

describe('bounds over unrated skills', () => {
  const rate = (key: string) => ({ good: 'helpful', bad: 'neutral' })[key] ?? 'unrated';
  it.each([
    [['good'], ['bad'], [1, 1]],
    [['good'], ['new'], [0, 1]],
    [['new'], ['good'], [-1, 0]],
    [['new'], ['other'], [-1, 1]],
    // The same unrated skill in both arms cannot count for one and against the other.
    [['new'], ['new'], [0, 0]],
    [['good', 'new'], ['new'], [0, 1]],
    [[], ['bad'], [0, 0]],
  ])('%j against %j is %j', (jev, other, expected) => {
    expect(difference(jev, other, rate)).toEqual(expected);
  });
});

describe('score', () => {
  const root = mkdtempSync(join(tmpdir(), 'loadout-retrieval-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  it('chooses on dev, reports test, and keeps unrated loads apart', () => {
    const ids = (split: 'dev' | 'test') => Array.from({ length: 100 }, (_, i) => `r${i}`).filter((id) => splitOf(id) === split).slice(0, 2);
    const [needDev, noneDev] = ids('dev'), [needTest, noneTest] = ids('test');
    const all = [needDev!, noneDev!, needTest!, noneTest!];
    const needs = (id: string) => id === needDev || id === needTest;
    const jsonl = (name: string, rows: unknown[]) => writeFileSync(join(root, name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const pick = (key: string) => ({ key, fit: 1 });
    jsonl('decisions.jsonl', all.map((id) => ({ id, category: 'fixture', request: `Request ${id}`, need: 0.9, loaded: [pick('listed')], offered: [], shortlist: [pick('listed')] })));
    jsonl('judge-blind.jsonl', all.map((id) => ({ id, need: needs(id) ? 'helpful' : 'none', useful: needs(id) ? ['listed'] : [], note: '' })));
    jsonl('judge-verdicts.jsonl', [{ id: needDev, loaded: [{ key: 'listed', rating: 'helpful' }], missed_better: null, note: '' }]);
    // Embeddings find the listed skill on dev; on test they load one nobody rated.
    const hit = (key: string, value: number) => [{ key, bm25: value, cosine: value }];
    jsonl('rankings.jsonl', all.map((id): Ranking => ({
      id, bm25: hit('other', needs(id) ? 0.9 : 0.1), fusion: hit('other', needs(id) ? 0.9 : 0.1),
      embeddings: hit(id === needDev ? 'listed' : 'new', needs(id) ? 0.9 : 0.1),
    })));
    const report = score(root, root, [root]);
    expect(report).toContain('Contender, chosen on dev: **embeddings**');
    const test = report.slice(report.indexOf('## test'));
    expect(test).toMatch(/\| embeddings \| 0% \(0\/1.*\| 0% \(0\/1.*\| 100% \(1\/1.*\| 0 \/ 0 \/ 0 \/ 2 of 2 \|/);
    expect(test).toMatch(/Jev against embeddings \| 0 \(.*\| \+100 \(.*\| not shown \|/);
    expect(readFileSync(join(root, 'unrated-test.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))).toEqual([
      { id: needTest, keys: ['new'] }, { id: noneTest, keys: ['listed', 'new'] },
    ]);
  });
});
