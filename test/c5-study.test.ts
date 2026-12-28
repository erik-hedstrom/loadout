/** C5's study: what it draws, what it pays for, and which stored answers it refuses to score. Jev is a stand-in, so nothing is sent. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogHash, readJsonl, splitOf } from '../bench/lib.js';
import { jobs, passes, sample } from '../bench/results/2026-12-28-c5-whole-library/plan.js';
import { answers, routeAll } from '../bench/results/2026-12-28-c5-whole-library/study.js';
import { policyOf, shown, totals, type Outcome } from '../bench/score.js';
import type { SweepRow } from '../bench/sweep.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { Question } from '../src/jev.js';
import { NONE } from '../src/route.js';
import type { Capability } from '../src/types.js';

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
  });

  it('passes a gain that the exact test shows too, and no rise in needless lists that is shown', () => {
    expect([[6, 0], [5, 0], [9, 2], [8, 2]].map(([gained, lost]) => passes.useful({ low: 0.001, gained: gained!, lost: lost! }))).toEqual([true, false, false, false]);
    expect(passes.useful({ low: -0.001, gained: 20, lost: 5 })).toBe(false);
    expect([[-0.01, 0.04], [0.001, 0.04], [-0.01, 0.05]].map(([low, high]) => passes.needless({ low: low!, high: high! }))).toEqual([true, false, false]);
  });
});

describe('the paid step', () => {
  /** One more than a wide request takes, and all match the requests. */
  const library: Capability[] = Array.from({ length: 201 }, (_, i) => ({ id: `skill:s${i}`, kind: 'skill', name: `s${i}`, description: `About request ${i}`, source: `s${i}` }));
  let dir: string;
  const put = (file: string, rows: object[]) => writeFileSync(join(dir, file), rows.map((r) => JSON.stringify(r) + '\n').join(''));
  const items = ['a', 'b', 'c'].map((id) => ({ id, category: 'web', request: `Request ${id}` }));
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'loadout-c5-'));
    vi.stubEnv('TYPESAFE_BASE_URL', 'https://fixture.invalid');
    mkdirSync(join(dir, 'labels'));
    put('routed.jsonl', items);
    put('labels/judge-blind.jsonl', items.map(({ id }) => ({ id, need: 'none', judge: { catalog: catalogHash(library) } })));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

  const go = (over: Partial<Parameters<typeof routeAll>[0]> = {}) => routeAll({ dir, items, library, config: DEFAULT_CONFIG, apiKey: 'FAKE-c5-key', code: 'tree-1', capUsd: 1, ...over });
  type Step = 'first' | 'further' | 'close';
  /** Jev always takes the first skill, `s200` where it is offered. `fail` answers a request with an error. */
  const jev = (fail: (request: string, step: Step) => boolean = () => false, model: (step: Step) => string = () => 'jev-1.13.0') => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const { state, questions } = JSON.parse(init.body) as { state: { request: string }; questions: Record<string, Question> };
      const step: Step = questions.model_tier ? 'first' : questions.fit_0 ? 'close' : 'further', request = state.request.slice(-1);
      calls.push(`${request} ${step}`);
      if (fail(request, step)) return new Response('{}', { status: 500 });
      const answered = Object.fromEntries(Object.entries(questions).map(([id, q]) => [id, q.type === 'noul' ? { type: 'noul', noul: 0.5 } : { type: q.type, probabilities: { [q.type === 'choice' ? ('s200' in q.criteria ? 's200' : Object.keys(q.criteria)[0]!) : '0']: 1 } }]));
      return new Response(JSON.stringify({ model: model(step), answers: answered, usage: { input_tokens: 10_000, output_tokens: 0 } }));
    });
    return calls;
  };

  it('asks the shared first request once, and stores both answers in one line', async () => {
    const calls = jev();
    await go();
    expect(calls.slice(0, 4)).toEqual(['a first', 'a close', 'a further', 'a close']);
    expect(calls).toHaveLength(12);
    const { today, whole } = answers(dir);
    expect([today, whole].map((rows) => rows.map((r) => r.id))).toEqual([['a', 'b', 'c'], ['a', 'b', 'c']]);
    // Each arm has the price of what it needs, also of what was asked for both.
    expect([today, whole].map((rows) => rows[0]!.raw!.wide.inputTokens + rows[0]!.raw!.close.inputTokens)).toEqual([20_000, 30_000]);
    expect([today, whole].map((rows) => rows[0]!.raw!.shortlist.includes('s200'))).toEqual([false, true]);
    await go();
    expect(calls).toHaveLength(12);
  });

  it('pays for nothing when the arms do not begin with the same request', async () => {
    const calls = jev();
    // Without embeddings, only a library that is sent whole holds the skills that share no word with the request.
    const strangers = library.map((c, i) => (i % 2 ? c : { ...c, description: 'Elsewhere' }));
    put('labels/judge-blind.jsonl', items.map(({ id }) => ({ id, need: 'none', judge: { catalog: catalogHash(strangers) } })));
    await expect(go({ library: strangers })).rejects.toThrow(/a: the arms do not begin with the same request/);
    expect(calls).toEqual([]);
    expect(existsSync(join(dir, 'setup.json'))).toBe(false);
  });

  it('stores nothing of a request that half failed, tries it once more, and then stops', async () => {
    jev((request, step) => request === 'b' && step === 'further');
    await expect(go()).rejects.toThrow(/not finished, some requests failed once: 1 of 3 requests left/);
    expect(readJsonl<{ id: string }>(join(dir, 'answers.jsonl')).map((r) => r.id)).toEqual(['a', 'c']);
    expect(readJsonl(join(dir, 'failures.jsonl'))).toEqual([{ id: 'b', run: 'whole', why: 'Jev did not answer about 1 of 201 candidates (Jev request failed: HTTP 500)' }]);
    expect(() => answers(dir)).toThrow('2 lines of answers for 3 requests');
    await expect(go()).rejects.toThrow(/b failed twice/);
    const calls = jev();
    await expect(go()).rejects.toThrow(/b failed twice/);
    expect(calls).toEqual([]);
  });

  it('does not ask for the whole library when the first request failed', async () => {
    const calls = jev((_request, step) => step === 'first');
    await expect(go()).rejects.toThrow(/some requests failed once: 3 of 3/);
    expect(calls).toEqual(['a first', 'b first', 'c first']);
  });

  it('stops at the cap, at another Jev version in any answer, and at other code, settings or labels', async () => {
    const calls = jev();
    // One request takes four calls of 10,000 tokens.
    await expect(go({ capUsd: 0.0016 })).rejects.toThrow(/stopped at the cap: 2 of 3/);
    expect(calls).toHaveLength(4);
    for (const step of ['first', 'further', 'close'] as const) {
      jev(undefined, (s) => (s === step ? 'jev-1.16.0' : 'jev-1.13.0'));
      await expect(go()).rejects.toThrow(/asked for jev-1.13.0, answered by jev-1.16.0/);
    }
    jev();
    await expect(go({ code: 'tree-2' })).rejects.toThrow(/changed since the first start/);
    await expect(go({ config: { ...DEFAULT_CONFIG, shortlist: 4 } })).rejects.toThrow('config.json changes shortlist');
    put('labels/judge-blind.jsonl', items.map(({ id }) => ({ id, need: 'helpful', judge: { catalog: catalogHash(library) } })));
    await expect(go()).rejects.toThrow(/changed since the first start/);
  });

  it('scores nothing but the two whole answers to each request that was drawn', async () => {
    jev();
    await go();
    const file = join(dir, 'answers.jsonl'), good = readFileSync(file, 'utf8'), rows = readJsonl<{ id: string; today: SweepRow; whole: SweepRow }>(file);
    const refused = (changed: object[], why: string | RegExp) => { put('answers.jsonl', changed); expect(() => answers(dir)).toThrow(why); writeFileSync(file, good); };
    refused([...rows, rows[0]!], '4 lines of answers for 3 requests');
    refused([rows[0]!, rows[1]!, rows[1]!], '3 lines of answers for 3 requests');
    refused([...rows.slice(1), { ...rows[0]!, whole: rows[1]!.whole }], /drawn: a/);
    refused([...rows.slice(1), { ...rows[0]!, today: { ...rows[0]!.today, request: 'Another' } }], /drawn: a/);
    refused([...rows.slice(1), { ...rows[0]!, whole: { ...rows[0]!.whole, raw: undefined } }], /drawn: a/);
    refused([...rows.slice(1), { ...rows[0]!, whole: { ...rows[0]!.whole, warning: 'Jev did not answer about 1' } }], /drawn: a/);
    put('routed.jsonl', items.slice(1));
    expect(() => answers(dir)).toThrow('routed.jsonl changed since the routing began');
  });
});

it('counts a useful skill that is loaded apart from one that is only offered', () => {
  const outcome = (loaded: number): Outcome => ({ need: 'helpful', ratings: ['neutral', 'helpful'], loaded, tokens: 1, stopped: 0 });
  expect(totals(new Map([['a', outcome(1)], ['b', outcome(2)]]))).toMatchObject({ needed: 2, useful: 2, usefulLoaded: 1, shown: 4, loaded: 3 });
});

it('noneLimit shows nothing above the limit, and all as before at it', () => {
  const raw = (none: number) => ({
    model: 'jev-1.13.0', shortlist: ['pdf'], sources: { pdf: 'skill:pdf' },
    wide: { pick: { pdf: 1 - none, [NONE]: none }, need: { need_procedure: 1, general_enough: 0 }, tier: {}, inputTokens: 1, ms: 1 },
    close: { pick: { pdf: 1 }, fit: { pdf: { 3: 1 } }, specific: { pdf: 1 }, inputTokens: 1, ms: 1 },
  }) as unknown as Parameters<typeof shown>[0];
  const list = (none: number, policy = '{"noneLimit":0.5}') => shown(raw(none), policyOf(policy)).keys;
  expect([list(0.5), list(0.51), list(0.51, '{}')]).toEqual([['pdf'], [], ['pdf']]);
});
