/** C5's study: what it draws, what it pays for, and which stored answers it refuses to score. Jev is a stand-in, so nothing is sent. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogHash, readJsonl, splitOf } from '../bench/lib.js';
import { jobs, passes, sample } from '../bench/results/2026-12-28-c5-whole-library/plan.js';
import { answers, ARMS, generate, outcomesOf, routeAll, toRate } from '../bench/results/2026-12-28-c5-whole-library/study.js';
import { policyOf, shown, totals, type Outcome } from '../bench/score.js';
import type { SweepRow } from '../bench/sweep.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { EmbeddingStore } from '../src/embed.js';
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

describe('the paid step', () => {
  /** More than one wide request takes, and all match the requests. */
  const skills = (n: number) => Array.from({ length: n }, (_, i): Capability => ({ id: `skill:s${i}`, kind: 'skill', name: `s${i}`, description: `About request ${i}`, source: `s${i}` })), library = skills(255);
  const catalog = catalogHash(library), items = ['a', 'b', 'c'].map((id) => ({ id, category: 'web', request: `Request ${id}` }));
  const label = (ids: string[], of = catalog, need = 'helpful') => put('labels/judge-blind.jsonl', ids.map((id) => ({ id, need, useful: ['s254'], judge: { catalog: of } })));
  const drawn = (rows: typeof items) => { put('routed.jsonl', rows); put('labels/decisions.jsonl', rows); label(rows.map((r) => r.id)); };
  beforeEach(() => drawn(items));

  const go = (over: Partial<Parameters<typeof routeAll>[0]> = {}) => routeAll({ dir, library, config: DEFAULT_CONFIG, apiKey: 'FAKE-c5-key', code: 'tree-1', capUsd: 1, ...over });
  type Step = 'first' | 'further' | 'close';
  type Usage = { input_tokens?: number; output_tokens?: number };
  /** Jev always takes the first skill, `s254` where it is offered. `fail` answers a request with an error, or with this instead. */
  const jev = (fail: (request: string, step: Step) => boolean | { status: number; answers?: object; usage: Usage } = () => false, model: (step: Step, offers: object) => string = () => 'jev-1.13.0') => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const { state, questions } = JSON.parse(init.body) as { state: { request: string }; questions: Record<string, Question> };
      const step: Step = questions.model_tier ? 'first' : questions.fit_0 ? 'close' : 'further', request = state.request.slice('Request '.length);
      calls.push(`${request} ${step}`);
      const failure = fail(request, step);
      if (failure === true) return new Response('{}', { status: 500 });
      const answered = Object.fromEntries(Object.entries(questions).map(([id, q]) => [id, q.type === 'noul' ? { type: 'noul', noul: id === 'general_enough' ? 0 : 1 } : { type: q.type, probabilities: { [q.type === 'choice' ? ('s254' in q.criteria ? 's254' : Object.keys(q.criteria)[0]!) : '3']: 1 } }]));
      if (failure) return new Response(JSON.stringify({ model: 'jev-1.13.0', answers: failure.answers ?? answered, usage: failure.usage }), { status: failure.status });
      return new Response(JSON.stringify({ model: model(step, (questions.pick as { criteria: object }).criteria), answers: answered, usage: { input_tokens: 10_000, output_tokens: 0 } }));
    });
    return calls;
  };
  const rate = (rows: { id: string; keys: string[] }[], of = catalog) => put('ratings/judge-verdicts.jsonl', rows.map(({ id, keys }) => ({ id, loaded: keys.map((key) => ({ key, rating: 'helpful' })), judge: { catalog: of } })));
  const listed = () => readJsonl<SweepRow>(join(dir, 'ratings/decisions.jsonl')).map((r) => ({ id: r.id, keys: r.loaded.map((l) => l.key) }));
  const lines = (file: string) => (existsSync(join(dir, file)) ? readJsonl<{ id: string }>(join(dir, file)).map((r) => r.id) : []);

  it('asks the shared first request once, and stores both answers in one line', async () => {
    const calls = jev();
    await go();
    expect(calls.slice(0, 4)).toEqual(['a first', 'a close', 'a further', 'a close']);
    expect(calls).toHaveLength(12);
    const { today, whole } = answers(dir);
    expect([today, whole].map((rows) => rows.map((r) => r.id))).toEqual([['a', 'b', 'c'], ['a', 'b', 'c']]);
    // Each arm has the price of what it needs, also of what was asked for both.
    expect([today, whole].map((rows) => rows[0]!.raw!.wide.inputTokens + rows[0]!.raw!.close.inputTokens)).toEqual([20_000, 30_000]);
    expect([today, whole].map((rows) => rows[0]!.raw!.shortlist.includes('s254'))).toEqual([false, true]);
    await go();
    expect(calls).toHaveLength(12);
  });

  it('pays for nothing when the arms do not begin with the same request, or a request holds a key', async () => {
    const calls = jev();
    // Without embeddings, only a library that is sent whole holds the skills that share no word with the request.
    const strangers = library.map((c, i) => (i % 2 ? c : { ...c, description: 'Elsewhere' }));
    label(['a', 'b', 'c'], catalogHash(strangers));
    await expect(go({ library: strangers })).rejects.toThrow(/a: the arms do not begin with the same request/);
    drawn([{ ...items[0]!, request: `Request ghp_${'a1B2'.repeat(6)}` }]);
    await expect(go()).rejects.toThrow('key-like strings in a');
    expect([calls, existsSync(join(dir, 'setup.json'))]).toEqual([[], false]);
  });

  it('gives a request one try, and keeps what a user would have got', async () => {
    const calls = jev((request, step) => (request === 'a' && step === 'further') || (request === 'b' && step === 'first'));
    await go();
    const { today, whole } = answers(dir);
    expect(today.map((r) => r.raw !== undefined)).toEqual([true, false, true]);
    // `b` ends with the shared first request, for both arms.
    expect(calls.filter((c) => c.startsWith('b'))).toEqual(['b first']);
    expect(whole.map((r) => [r.raw !== undefined, r.raw?.shortlist.includes('s254'), r.warning])).toEqual([
      [true, false, 'Jev did not answer about 55 of 255 candidates (Jev request failed: HTTP 500)'], [false, undefined, expect.stringContaining('Jev unavailable')], [true, true, undefined]]);
    const asked = calls.length;
    await go();
    expect(calls).toHaveLength(asked);
  });

  it('keeps the known cost of an arm whose last request failed', async () => {
    let closes = 0;
    jev((request, step) => request === 'a' && step === 'close' && ++closes === 2);
    await go();
    const { today, whole } = answers(dir);
    expect([today[0]!.raw !== undefined, whole[0]!.raw !== undefined]).toEqual([true, false]);
    expect([today[0]!.calls, whole[0]!.calls, whole[1]!.calls]).toEqual([{ tokens: 20_000, unknown: 0 }, { tokens: 20_000, unknown: 1 }, { tokens: 30_000, unknown: 0 }]);
    toRate(dir);
    rate(listed());
    expect([ARMS[0], ARMS[1]].map((arm) => totals(outcomesOf(dir)(arm)).tokens)).toEqual([60_000, 80_000]);
  });

  it('counts what Jev said a call cost, whatever became of the answer', async () => {
    const usage = { input_tokens: 10_000, output_tokens: 0 }, seen = [];
    for (const failure of [{ status: 500, usage }, { status: 200, answers: {}, usage }, { status: 200, usage: {} }]) {
      let closes = 0;
      drawn([items[0]!]);
      jev((_request, step) => step === 'close' && ++closes === 2 && failure);
      await go();
      const { whole } = answers(dir);
      seen.push([whole[0]!.raw !== undefined, whole[0]!.calls]);
      for (const file of ['setup.json', 'started.jsonl', 'answers.jsonl', 'jev-calls.jsonl']) rmSync(join(dir, file));
    }
    expect(seen).toEqual([[false, { tokens: 30_000, unknown: 0 }], [false, { tokens: 30_000, unknown: 0 }], [true, { tokens: 20_000, unknown: 1 }]]);
  });

  it('does not freeze new labels around old answers when setup.json is gone', async () => {
    const calls = jev();
    await go();
    rmSync(join(dir, 'setup.json'));
    label(['a', 'b', 'c'], catalog, 'none');
    await expect(go()).rejects.toThrow('setup.json is gone, and the routing has begun');
    expect([calls.length, existsSync(join(dir, 'setup.json'))]).toEqual([12, false]);
  });

  it('lets a second run neither start beside the first nor go by an old list', async () => {
    const calls = jev();
    let release = () => {}, waiting = 0;
    const embeddings = { size: 1, vector: () => undefined, query: () => { waiting++; return new Promise((_, reject) => { release = () => reject(new Error('no model')); }); } } as unknown as EmbeddingStore;
    const first = go({ embeddings });
    while (!waiting) await new Promise((r) => setTimeout(r, 1));
    await expect(go()).rejects.toThrow(/routing.lock is there/);
    release();
    await expect(first).rejects.toThrow(/no model/);
    await go();
    expect(calls).toHaveLength(12);
  });

  it('stops when Jev is down', async () => {
    drawn(Array.from({ length: 7 }, (_, i) => ({ id: `m${i}`, category: 'web', request: `Request ${i}` })));
    jev(() => true);
    await expect(go()).rejects.toThrow(/Jev answered none of the last 5: 2 of 7 requests left/);
  });

  it('asks an interrupted request once more, and no third time', async () => {
    const calls = jev();
    await expect(go({ capUsd: 0 })).rejects.toThrow(/stopped at the cap: 3 of 3/);
    // A process that was killed after it asked leaves a start without an answer, and its lock.
    put('started.jsonl', [{ id: 'a' }]);
    writeFileSync(join(dir, 'routing.lock'), '');
    await expect(go()).rejects.toThrow(/routing.lock is there/);
    expect(calls).toEqual([]);
    rmSync(join(dir, 'routing.lock'));
    await go();
    expect([lines('started.jsonl'), existsSync(join(dir, 'routing.lock'))]).toEqual([['a', 'a', 'b', 'c'], false]);
    rmSync(join(dir, 'answers.jsonl'));
    await expect(go()).rejects.toThrow('a was interrupted twice');
  });

  it('asks nothing more after an answer by another Jev version, also when started again', async () => {
    for (const [step, version, asked] of [['first', 'jev-1.16.0', ['a first']], ['close', '', ['a first', 'a close']], ['further', 'jev-1.16.0', ['a first', 'a close', 'a further']]] as const) {
      const calls = jev(undefined, (s) => (s === step ? version : 'jev-1.13.0'));
      await expect(go()).rejects.toThrow(/asked for jev-1.13.0, answered by/);
      expect(calls).toEqual(asked);
      await expect(go()).rejects.toThrow(/another Jev version answered/);
      expect([calls, lines('answers.jsonl')]).toEqual([asked, []]);
      expect(() => answers(dir)).toThrow(/another Jev version answered/);
      for (const file of ['other-model.json', 'started.jsonl']) rmSync(join(dir, file));
    }
  });

  it('does not reread new skills after one of several further requests was answered by another version', async () => {
    const big = skills(456);
    label(['a', 'b', 'c'], catalogHash(big));
    // The second further request puts s400 on the shortlist, so the close request would be a new one.
    const calls = jev(undefined, (step, offers) => (step === 'further' && 's254' in offers ? 'jev-1.16.0' : 'jev-1.13.0'));
    await expect(go({ library: big })).rejects.toThrow(/answered by jev-1.16.0/);
    expect(calls).toEqual(['a first', 'a close', 'a further', 'a further']);
  });

  it('stops at the cap, and at other code, settings, labels or texts', async () => {
    const calls = jev();
    // One request takes four calls of 10,000 tokens.
    await expect(go({ capUsd: 0.0016 })).rejects.toThrow(/stopped at the cap: 2 of 3/);
    expect(calls).toHaveLength(4);
    await expect(go({ code: 'tree-2' })).rejects.toThrow(/changed since the first start/);
    await expect(go({ config: { ...DEFAULT_CONFIG, shortlist: 4 } })).rejects.toThrow('config.json changes shortlist');
    await expect(go({ library: library.slice(1) })).rejects.toThrow(/labels were made with another library/);
    label(['a', 'b', 'c'], catalog, 'none');
    await expect(go()).rejects.toThrow('labels/judge-blind.jsonl changed since the routing began');
    label(['a', 'b', 'c']);
    put('labels/decisions.jsonl', items.map((i) => ({ ...i, category: 'data' })));
    await expect(go()).rejects.toThrow('labels/decisions.jsonl changed since the routing began');
  });

  it('refuses a request without a label, with two, or labelled in other words', async () => {
    const calls = jev();
    label(['a', 'b']);
    await expect(go()).rejects.toThrow('without a label for this text: c');
    label(['a', 'b', 'c', 'c']);
    await expect(go()).rejects.toThrow('labels/judge-blind.jsonl: a request is there twice');
    label(['a', 'b', 'c']);
    put('labels/decisions.jsonl', items.map((i) => (i.id === 'b' ? { ...i, request: 'Another' } : i)));
    await expect(go()).rejects.toThrow('without a label for this text: b');
    expect(calls).toEqual([]);
  });

  describe('its answers', () => {
    beforeEach(async () => { jev((request, step) => request === 'b' && step === 'first'); await go(); });

    it('are refused unless there are two for each request that was drawn', () => {
      const rows = readJsonl<{ id: string; today: SweepRow; whole: SweepRow }>(join(dir, 'answers.jsonl')), [a, b, c] = rows as [typeof rows[0], typeof rows[0], typeof rows[0]];
      for (const changed of [[a, b], [a, b, b], [a, b, c, c], [a, b, { ...c, whole: a.whole }], [a, b, { ...c, today: { ...c.today, request: 'Another' } }], [a, b, { id: 'c', today: c.today }], [a, b, { ...c, whole: { ...c.whole, raw: undefined } }], [a, b, { ...c, whole: { id: 'c', category: 'web', request: 'Request c' } }]]) {
        put('answers.jsonl', changed);
        expect(() => answers(dir)).toThrow(/a request is there twice|does not hold both answers/);
      }
      put('answers.jsonl', rows);
      rmSync(join(dir, 'setup.json'));
      expect(() => answers(dir)).toThrow(/setup.json/);
    });

    it('are scored with every request in, also one that Jev did not answer', () => {
      toRate(dir);
      const lists = listed();
      // Only the whole library offers s254.
      expect(lists.map((l) => [l.keys.length > 0, l.keys.includes('s254')])).toEqual([[true, true], [false, false], [true, true]]);
      // A second empty answer about `c` makes the judge look as if it had been asked twice.
      put('ratings/judge-verdicts.jsonl', [...lists.slice(0, 2).map(({ id, keys }) => ({ id, loaded: keys.map((key) => ({ key, rating: 'helpful' })), judge: { catalog } })), ...[1, 2].map(() => ({ id: 'c', loaded: [], judge: { catalog } }))]);
      expect(() => outcomesOf(dir)(ARMS[0])).toThrow('skills without a rating on c');
      rate(lists, 'another');
      expect(() => outcomesOf(dir)).toThrow('the ratings were made with another library');
      rate(lists);
      put('labels/judge-verdicts.jsonl', [{ id: 'a', loaded: [{ key: 's0', rating: 'misleading' }], judge: { catalog: 'another' } }]);
      expect(() => outcomesOf(dir)).toThrow('the folder of the labels holds ratings');
      put('labels/judge-verdicts.jsonl', []);
      expect([ARMS[0], ARMS[1]].map((arm) => totals(outcomesOf(dir)(arm)))).toMatchObject([{ needed: 3, useful: 2 }, { needed: 3, useful: 2 }]);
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
