/** C5's study: what it draws, which stored answers it refuses to score, and the figures they give. */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readJsonl, splitOf } from '../bench/lib.js';
import { jobs, passes, sample } from '../bench/results/2026-12-28-c5-whole-library/plan.js';
import { answers, ARMS, generate, outcomesOf, toRate } from '../bench/results/2026-12-28-c5-whole-library/study.js';
import { policyOf, readLabels, score, shown, totals, type Outcome } from '../bench/score.js';
import type { SweepRow } from '../bench/sweep.js';
import { NONE } from '../src/route.js';

describe('the plan', () => {
  it('gives every request its own id in the test split, in both rounds', () => {
    const ids = [1, 2].flatMap((round) => jobs(round).flatMap((j) => j.ids));
    expect(ids).toHaveLength(402 + 135);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => splitOf(id) === 'test')).toBe(true);
  });

  it('draws 180 that need a skill and 250 that do not, 60 of them everyday, and stops below 140', () => {
    const some = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));
    const draw = (needed: number, everyday: number, other: number, last: boolean) => sample(some('c5-web-', needed), [...some('c5-e-chat-', everyday), ...some('c27-', other)], last);
    const count = (got: ReturnType<typeof draw>, prefix: string) => (got as { id: string }[]).filter((r) => r.id.startsWith(prefix)).length;
    expect(['c5-web-', 'c5-e-', 'c27-'].map((p) => count(draw(200, 70, 229, false), p))).toEqual([180, 60, 190]);
    expect(['c5-web-', 'c5-e-', 'c27-'].map((p) => count(draw(140, 50, 229, true), p))).toEqual([140, 50, 200]);
    expect([draw(179, 70, 229, false), draw(139, 70, 229, true)]).toEqual(['another round', 'stop']);
    // 10 everyday and 229 others are fewer than 250, whatever the round.
    expect([draw(180, 10, 229, false), draw(180, 10, 229, true)]).toEqual(['another round', 'stop']);
    expect(['c5-e-', 'c27-'].map((p) => count(draw(180, 10, 240, false), p))).toEqual([10, 240]);
  });

  it('passes a gain that the exact test shows too, and no rise in needless lists that is shown', () => {
    expect([[6, 0], [5, 0], [9, 2], [8, 2]].map(([gained, lost]) => passes.useful({ low: 0.001, gained: gained!, lost: lost! }))).toEqual([true, false, false, false]);
    expect(passes.useful({ low: -0.001, gained: 20, lost: 5 })).toBe(false);
    expect([[-0.01, 0.04], [0.001, 0.04], [-0.01, 0.05]].map(([low, high]) => passes.needless({ low: low!, high: high! }))).toEqual([true, false, false]);
  });
});

let dir: string;
const put = (file: string, rows: object[]) => { mkdirSync(join(dir, file, '..'), { recursive: true }); writeFileSync(join(dir, file), rows.map((r) => JSON.stringify(r) + '\n').join('')); };
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'loadout-c5-')); vi.stubEnv('TYPESAFE_BASE_URL', 'https://fixture.invalid'); vi.stubEnv('LOADOUT_HOME', dir); vi.stubEnv('TYPESAFE_API_KEY', 'FAKE-c5-key'); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe('the requests Codex writes', () => {
  // Not real keys. The benchmark's own redactor knows only the first shape.
  const KEYS = [`sk-${'a1B2'.repeat(6)}`, `ghp_${'a1B2'.repeat(6)}`, `AKIA${'A1B2'.repeat(4)}`, `Bearer ${'a1B2'.repeat(6)}`];
  // The benchmark's redactor takes the dashes of the block with the first key, and the product's then no longer sees the block.
  const BODY = 'c3D4'.repeat(8), OVERLAP = `sk-${'a1B2'.repeat(6)}-----BEGIN PRIVATE KEY-----\n${BODY}\n-----END PRIVATE KEY-----`;

  it('never keep a key-like string, and never show Codex one again', async () => {
    const prompts: string[] = [];
    const codex = async (prompt: string) => { prompts.push(prompt); return { requests: [...[...KEYS, OVERLAP].map((k, i) => `Log in with ${k} at ${prompts.length}.${i}`), `Plain ${prompts.length}`] }; };
    await generate(dir, 1, 1, codex);
    // Written before the check was there.
    const [old] = readdirSync(join(dir, 'raw')).filter((f) => f.startsWith('1-web'));
    writeFileSync(join(dir, 'raw', old!), JSON.stringify([`Use ${KEYS[1]}`]));
    await generate(dir, 2, 1, codex);
    const everything = readdirSync(join(dir, 'raw')).filter((f) => f !== old).map((f) => readFileSync(join(dir, 'raw', f), 'utf8')).join() + prompts.join();
    expect(prompts.some((p) => p.includes('Plain 1'))).toBe(true);
    for (const key of [...KEYS, BODY]) expect(everything).not.toContain(key);
  });
});

/** Jev's answer when it takes `key` with this share, and "no skill needed" with the rest. */
const raw = (key: string, none = 0) => ({
  model: 'jev-1.13.0', shortlist: [key], sources: { [key]: `skill:${key}` },
  wide: { pick: { [key]: 1 - none, [NONE]: none }, need: { need_procedure: 1, general_enough: 0 }, tier: {}, inputTokens: 1, ms: 1 },
  close: { pick: { [key]: 1 }, fit: { [key]: { 3: 1 } }, specific: { [key]: 1 }, inputTokens: 1, ms: 1 },
});

it('gives the figures of RESULTS from the stored answers', () => {
  // Not through outcomesOf(): it checks hashes of the files, and git gives them other line endings on Windows.
  const study = join(import.meta.dirname, '../bench/results/2026-12-28-c5-whole-library'), labels = readLabels([join(study, 'labels'), join(study, 'ratings')], true);
  const rows = readJsonl<Record<'today' | 'whole', SweepRow>>(join(study, 'answers.jsonl'));
  expect(ARMS.map((arm) => totals(score(rows.map((r) => r[arm.run]), labels, policyOf(arm.policy))))).toMatchObject([
    { needed: 180, useful: 88, usefulLoaded: 72, essentialServed: 13, none: 250, needless: 70, shown: 377, loaded: 145, misled: 47 },
    { needed: 180, useful: 117, usefulLoaded: 85, essentialServed: 16, none: 250, needless: 87, shown: 625, loaded: 182, misled: 65 },
    { needed: 180, useful: 119, none: 250, needless: 95 },
    { needed: 180, useful: 84, none: 250, needless: 56 },
  ]);
});

describe('stored answers', () => {
  const items = ['a', 'b', 'c'].map((id) => ({ id, category: 'web', request: `Request ${id}` }));
  const label = (ids: string[], need = 'helpful') => put('labels/judge-blind.jsonl', ids.map((id) => ({ id, need, useful: ['s254'], judge: { catalog: 'library' } })));
  const answer = (item: typeof items[0], key?: string) => ({ ...item, ...(key ? { raw: raw(key) } : { warning: 'Jev unavailable (down); used keyword ranking' }), calls: { tokens: key ? 20_000 : 10_000, unknown: key ? 0 : 1 } });
  /** The sample and its labels, as they were when the first request was paid for. */
  const begin = () => put('setup.json', [Object.fromEntries(['routed.jsonl', 'labels/judge-blind.jsonl', 'labels/decisions.jsonl'].map((file) => [file, createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')]))]);
  /** Only the whole library offers s254. For `b`, Jev answered the first call and not the second, so the first one's cost is known. */
  const rows = items.map((item) => ({ id: item.id, today: answer(item, item.id === 'b' ? undefined : 's0'), whole: answer(item, item.id === 'b' ? undefined : 's254') }));
  beforeEach(() => { put('routed.jsonl', items); put('labels/decisions.jsonl', items); label(['a', 'b', 'c']); begin(); put('answers.jsonl', rows); });

  const rate = (lists: { id: string; keys: string[] }[], catalog = 'library') => put('ratings/judge-verdicts.jsonl', lists.map(({ id, keys }) => ({ id, loaded: keys.map((key) => ({ key, rating: 'helpful' })), judge: { catalog } })));
  const listed = () => readJsonl<SweepRow>(join(dir, 'ratings/decisions.jsonl')).map((r) => ({ id: r.id, keys: r.loaded.map((l) => l.key) }));

  it('are refused unless there are two for each request that was drawn', () => {
    const [a, b, c] = rows as [typeof rows[0], typeof rows[0], typeof rows[0]];
    for (const changed of [[a, b], [a, b, b], [a, b, c, c], [a, b, { ...c, whole: a.whole }], [a, b, { ...c, today: { ...c.today, request: 'Another' } }], [a, b, { id: 'c', today: c.today }], [a, b, { ...c, whole: { ...c.whole, raw: undefined } }], [a, b, { ...c, whole: items[2]! }]]) {
      put('answers.jsonl', changed);
      expect(() => answers(dir)).toThrow(/a request is there twice|does not hold both answers/);
    }
    put('answers.jsonl', rows);
    expect(answers(dir).whole).toHaveLength(3);
    put('other-model.json', [{}]);
    expect(() => answers(dir)).toThrow('another Jev version answered');
  });

  it('are refused with other labels or texts than when the routing began', () => {
    label(['a', 'b', 'c'], 'none');
    expect(() => answers(dir)).toThrow('labels/judge-blind.jsonl changed since the routing began');
    label(['a', 'b', 'c']);
    put('labels/decisions.jsonl', items.map((i) => ({ ...i, category: 'data' })));
    expect(() => answers(dir)).toThrow('labels/decisions.jsonl changed since the routing began');
    rmSync(join(dir, 'setup.json'));
    expect(() => answers(dir)).toThrow(/setup.json/);
  });

  it('are refused for a request without a label, with two, or labelled in other words', () => {
    label(['a', 'b']); begin();
    expect(() => answers(dir)).toThrow('without a label for this text: c');
    label(['a', 'b', 'c', 'c']); begin();
    expect(() => answers(dir)).toThrow('labels/judge-blind.jsonl: a request is there twice');
    label(['a', 'b', 'c']);
    put('labels/decisions.jsonl', items.map((i) => (i.id === 'b' ? { ...i, request: 'Another' } : i))); begin();
    expect(() => answers(dir)).toThrow('without a label for this text: b');
  });

  it('are scored with every request in, also one that Jev did not answer', () => {
    toRate(dir);
    const lists = listed();
    expect(lists.map((l) => l.keys)).toEqual([['s0', 's254'], [], ['s0', 's254']]);
    // A second empty answer about `c` makes the judge look as if it had been asked twice.
    put('ratings/judge-verdicts.jsonl', [...lists.slice(0, 2).map(({ id, keys }) => ({ id, loaded: keys.map((key) => ({ key, rating: 'helpful' })), judge: { catalog: 'library' } })), ...[1, 2].map(() => ({ id: 'c', loaded: [], judge: { catalog: 'library' } }))]);
    expect(() => outcomesOf(dir)(ARMS[0])).toThrow('skills without a rating on c');
    rate(lists, 'another');
    expect(() => outcomesOf(dir)).toThrow('the ratings were made with another library');
    rate(lists);
    put('labels/judge-verdicts.jsonl', [{ id: 'a', loaded: [{ key: 's0', rating: 'misleading' }], judge: { catalog: 'another' } }]);
    expect(() => outcomesOf(dir)).toThrow('the folder of the labels holds ratings');
    put('labels/judge-verdicts.jsonl', []);
    expect([ARMS[0], ARMS[1]].map((arm) => totals(outcomesOf(dir)(arm)))).toMatchObject([{ needed: 3, useful: 2, tokens: 50_000 }, { needed: 3, useful: 2, tokens: 50_000 }]);
  });

  it('keep the lists that were rated', () => {
    toRate(dir);
    rate([{ id: 'a', keys: ['s0'] }]);
    toRate(dir);
    put('ratings/decisions.jsonl', readJsonl<SweepRow>(join(dir, 'ratings/decisions.jsonl')).map((r) => ({ ...r, loaded: r.loaded.slice(1) })));
    expect(() => toRate(dir)).toThrow('the ratings that exist are for other lists');
    expect(() => outcomesOf(dir)).toThrow('the ratings are for other lists than these answers give');
  });
});

it('counts a useful skill that is loaded apart from one that is only offered', () => {
  const outcome = (loaded: number): Outcome => ({ need: 'helpful', ratings: ['neutral', 'helpful'], loaded, tokens: 1, stopped: 0 });
  expect(totals(new Map([['a', outcome(1)], ['b', outcome(2)]]))).toMatchObject({ needed: 2, useful: 2, usefulLoaded: 1, shown: 4, loaded: 3 });
});

it('noneLimit shows nothing above the limit, and all as before at it', () => {
  const list = (none: number, policy = '{"noneLimit":0.5}') => shown(raw('pdf', none) as unknown as Parameters<typeof shown>[0], policyOf(policy)).keys;
  expect([list(0.5), list(0.51), list(0.51, '{}')]).toEqual([['pdf'], [], ['pdf']]);
});
