import { getEventListeners } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { EmbeddingStore } from '../src/embed.js';
import type { SystemOneClient } from '../src/jev.js';
import { scanLibrary } from '../src/library.js';
import { createServer, findTools } from '../src/mcp.js';
import type { Capability } from '../src/types.js';

vi.mock('node:worker_threads', async (original) => (await import('./fake-model.js')).withFakeModel(await original()));

/** Two entries are more than reach Jev, so retrieval, and with it the index, matters. */
const config = { ...DEFAULT_CONFIG, maxCandidates: 1 };
const skill = (name: string, description: string, extra: Partial<Capability> = {}): Capability => ({ id: `skill:${name}`, kind: 'skill', name, source: `/library/skills/${name}`, description, ...extra });
const ledger = skill('ledger-close', 'Reconcile the monthly ledger');
const manual = skill('prod-check', 'Reconcile the monthly ledger', { disableModelInvocation: true });
const direct: Capability = { id: 'mcp:local', kind: 'mcp', name: 'local', source: '', description: 'Reconcile the monthly ledger' };
const goal = 'Reconcile the monthly ledger';

/** An index load the test settles itself, or never. */
const pendingIndex = () => {
  let resolve!: (store: EmbeddingStore | undefined) => void;
  const promise = new Promise<EmbeddingStore | undefined>((r) => (resolve = r));
  return { promise, resolve };
};
/** An index that finds only `ledger`, whatever the goal's words. */
const usableIndex = () => {
  const query = vi.fn(async () => new Float32Array([1]));
  return { query, store: { size: 1, query, vector: (c: Capability) => (c === ledger ? new Float32Array([1]) : undefined) } as unknown as EmbeddingStore };
};
const forms = skill('pdf-forms', 'Fill in forms');
const wordless = 'balance accounts';
/** Jev is unreachable, so a search that asks it says so and falls back to keywords. */
const offline = () => vi.fn<SystemOneClient['ask']>(async () => { throw new Error('offline'); });
/** Whether the search has settled once everything already runnable has run; the clock does not move. */
const settledNow = async (search: Promise<unknown>) => {
  let settled = false;
  search.then(() => (settled = true), () => (settled = true));
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  return settled;
};

describe('find_tools while the embedding index loads', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['nothing', []],
    ['manual-only skills', [manual, { ...manual }]],
    ['a server outside the gateway', [direct]],
  ])('answers at once, without Jev or an outage note, when the library holds %s', async (_, library) => {
    const ask = offline();
    const search = findTools({ library, config, client: { ask }, embeddings: pendingIndex().promise }, goal);
    expect(await settledNow(search)).toBe(true);
    expect(await search).toBe('No skill in the library fits this well. Carry on without one, or search again with different words.');
    // Nor is the model loaded for nothing once the index is there.
    const { store, query } = usableIndex();
    await findTools({ library, config, client: { ask }, embeddings: Promise.resolve(store) }, goal);
    expect(query).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['before', 'during'])('does not offer a skill that becomes manual %s the wait', async (when) => {
    const home = mkdtempSync(join(tmpdir(), 'loadout-wait-'));
    try {
      const dir = join(home, 'skills', 'prod-check');
      mkdirSync(dir, { recursive: true });
      const write = (flag: boolean) => writeFileSync(join(dir, 'SKILL.md'), `---\nname: prod-check\ndescription: ${goal}\ndisable-model-invocation: ${flag}\n---\nbody`);
      write(false);
      const library = [...scanLibrary(home), ...(when === 'during' ? [forms] : [])];
      if (when === 'before') write(true);
      const ask = offline();
      const index = pendingIndex();
      const search = findTools({ library, config, client: { ask }, embeddings: index.promise }, goal);
      expect(await settledNow(search)).toBe(when === 'before');
      write(true);
      index.resolve(usableIndex().store);
      expect(await search).not.toContain('prod-check');
      expect(JSON.stringify(ask.mock.calls)).not.toContain('prod-check');
      // With nothing left to offer, a loaded index is no reason to embed the goal either.
      const { store, query } = usableIndex();
      await findTools({ library: library.slice(0, 1), config, client: { ask }, embeddings: Promise.resolve(store) }, goal);
      expect(query).not.toHaveBeenCalled();
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('does not wait for an index that is still loading when Jev sees the whole library anyway', async () => {
    const index = pendingIndex();
    const { store, query } = usableIndex();
    const ask = offline();
    // The manual skill does not count: Jev never sees it.
    const deps = { library: [manual, forms, ledger], config: { ...config, maxCandidates: 2 }, client: { ask }, embeddings: index.promise };
    const asked = async () => {
      const search = findTools(deps, wordless);
      expect(await settledNow(search)).toBe(true);
      const question = ask.mock.lastCall![1].pick as { criteria: Record<string, unknown> };
      return Object.keys(question.criteria).slice(0, 2);
    };
    expect(await asked()).toEqual(['pdf-forms', 'ledger-close']);
    expect(query).not.toHaveBeenCalled();
    // Once loaded it orders the candidates, as before.
    index.resolve(store);
    expect(await asked()).toEqual(['ledger-close', 'pdf-forms']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits when order decides which tied candidates are compared, so the match does not depend on the load', async () => {
    // Jev sees all nine, scores them alike and rereads eight; by keywords alone, the one that fits comes last.
    const library = [...Array.from({ length: DEFAULT_CONFIG.shortlist }, (_, i) => skill(`topic-${i}`, 'Something else')), ledger];
    const ask = vi.fn<SystemOneClient['ask']>(async (_, questions) => ({
      model: 'jev-test',
      usage: { input_tokens: 0, output_tokens: 0 },
      answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => [id,
        q.type === 'choice' ? { type: 'choice', choice: '', confidence: 0, probabilities: Object.fromEntries(Object.keys(q.criteria).map((k) => [k, 0.1])) }
        : q.type === 'score' ? { type: 'score', score: 0, confidence: 0, probabilities: JSON.stringify(q).includes('Reconcile') ? { 3: 1 } : { 0: 1 } }
        : { type: 'noul', noul: id === 'general_enough' ? 0 : 1 }])) as never,
    }));
    const index = pendingIndex();
    const deps = { library, config: DEFAULT_CONFIG, client: { ask }, embeddings: index.promise };
    const search = findTools(deps, wordless);
    expect(await settledNow(search)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
    const { store } = usableIndex();
    index.resolve(store);
    const found = await search;
    expect(found).toContain('"ledger-close" (fit 1.00, best match)');
    expect(await findTools(deps, wordless)).toBe(found);
    // All eight that are left are compared in any order, so there is nothing to wait for.
    const all = findTools({ ...deps, library: library.slice(1), embeddings: pendingIndex().promise }, wordless);
    expect(await settledNow(all)).toBe(true);
    expect(await all).toContain('"ledger-close" (fit 1.00, best match)');
  });

  it('does not wait when no candidate may be sent to Jev', async () => {
    const ask = offline();
    const search = findTools({ library: [forms, ledger], config: { ...config, maxCandidates: 0 }, client: { ask }, embeddings: pendingIndex().promise }, goal);
    expect(await settledNow(search)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('waits out a slow load once, and uses the index as soon as it has loaded, also after a stuck goal', async () => {
    const index = pendingIndex();
    const { store, query } = usableIndex();
    const ask = offline();
    const deps = { library: [forms, ledger], config, client: { ask }, embeddings: index.promise };
    const first = findTools(deps, goal);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await settledNow(first)).toBe(true);
    const second = findTools(deps, goal);
    expect(await settledNow(second)).toBe(true);
    expect(await second).toContain('"ledger-close" (keyword match)');
    // A goal in progress when the index arrives is not embedded after its search has ended.
    index.resolve(store);
    await settledNow(index.promise);
    expect(query).not.toHaveBeenCalled();
    query.mockImplementationOnce(() => new Promise(() => {}));
    const stuck = findTools(deps, goal);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await settledNow(stuck)).toBe(true);
    ask.mockClear();
    await findTools(deps, wordless);
    expect(JSON.stringify(ask.mock.lastCall?.[1])).toContain('ledger-close');
  });

  it('ranks by keywords when embedding the goal fails, without trying again', async () => {
    const { store, query } = usableIndex();
    query.mockRejectedValueOnce(new Error('inference failed')).mockImplementation(() => new Promise(() => {}));
    const search = findTools({ library: [forms, ledger], config, client: { ask: offline() }, embeddings: Promise.resolve(store) }, goal);
    expect(await settledNow(search)).toBe(true);
    expect(await search).toContain('"ledger-close" (keyword match)');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('limits and cancels embedding the goal, which can load the model', async () => {
    const { store, query } = usableIndex();
    let loaded!: (v: Float32Array<ArrayBuffer>) => void;
    query.mockImplementation(() => new Promise((r) => (loaded = r)));
    const ask = offline();
    const deps = { library: [forms, ledger], config, client: { ask }, embeddings: Promise.resolve(store) };
    const cancel = new AbortController();
    const cancelled = findTools(deps, goal, [], cancel.signal);
    expect(await settledNow(cancelled)).toBe(false);
    cancel.abort(new Error('caller left'));
    expect(await settledNow(cancelled)).toBe(true);
    await expect(cancelled).rejects.toThrow('caller left');
    const slow = findTools(deps, goal);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await settledNow(slow)).toBe(true);
    expect(await slow).toContain('"ledger-close" (keyword match)');
    loaded(new Float32Array([1]));
  });

  it('embeds the goal once for the wait and the ranking, with the real store', async () => {
    const home = mkdtempSync(join(tmpdir(), 'loadout-wait-'));
    try {
      vi.stubEnv('FAKE_MODEL', home);
      const store = new EmbeddingStore(join(home, 'embeddings'));
      await store.ensure([ledger]);
      writeFileSync(join(home, 'log'), '');
      await findTools({ library: [forms, ledger], config, client: { ask: offline() }, embeddings: Promise.resolve(store) }, goal, ['ledger']);
      const [asked, ...more] = readFileSync(join(home, 'log'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { texts: string[] });
      expect(asked!.texts).toEqual([expect.stringMatching(new RegExp(`${goal} ledger$`))]);
      expect(more).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('still waits up to three seconds for an eligible skill, then ranks by keywords', async () => {
    const ask = offline();
    const { signal } = new AbortController();
    const search = findTools({ library: [manual, forms, ledger], config, client: { ask }, embeddings: pendingIndex().promise }, goal, [], signal);
    expect(await settledNow(search)).toBe(false);
    await vi.advanceTimersByTimeAsync(2999);
    expect(await settledNow(search)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await settledNow(search)).toBe(true);
    expect(getEventListeners(signal, 'abort')).toHaveLength(0);
    const text = await search;
    expect(text).toContain('"ledger-close" (keyword match)');
    expect(text).not.toContain('prod-check');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('still waits for an eligible gateway server', async () => {
    const search = findTools({ library: [manual, forms, { ...direct, gateway: true }], config, client: { ask: offline() }, embeddings: pendingIndex().promise }, goal);
    expect(await settledNow(search)).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await search).toContain('"mcp:local" (keyword match, MCP server)');
  });

  it('uses an index that finishes loading in time and leaves no timer or listener behind', async () => {
    const cancel = new AbortController();
    const index = pendingIndex();
    const ask = offline();
    const search = findTools({ library: [forms, ledger], config, client: { ask }, embeddings: index.promise }, wordless, [], cancel.signal);
    expect(await settledNow(search)).toBe(false);
    index.resolve(usableIndex().store);
    await search;
    expect(JSON.stringify(ask.mock.calls[0]?.[1])).toContain('ledger-close');
    expect(JSON.stringify(ask.mock.calls[0]?.[1])).not.toContain('pdf-forms');
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(cancel.signal, 'abort')).toHaveLength(0);
  });

  it('stops waiting when its caller cancels, while another search keeps the shared index', async () => {
    const cancel = new AbortController();
    const index = pendingIndex();
    const ask = offline();
    const deps = { library: [forms, ledger], config, client: { ask }, embeddings: index.promise };
    const cancelled = findTools(deps, wordless, [], cancel.signal);
    const kept = findTools(deps, wordless, [], new AbortController().signal);
    expect(await settledNow(cancelled)).toBe(false);
    cancel.abort(new Error('caller left'));
    expect(await settledNow(cancelled)).toBe(true);
    await expect(cancelled).rejects.toThrow('caller left');
    expect(getEventListeners(cancel.signal, 'abort')).toHaveLength(0);
    expect(ask).not.toHaveBeenCalled();
    expect(await settledNow(kept)).toBe(false);
    index.resolve(usableIndex().store);
    await kept;
    expect(ask).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(ask.mock.calls[0]?.[1])).toContain('ledger-close');
    expect(vi.getTimerCount()).toBe(0);
  });

  // The cancellation can land on any step between the index settling and the goal being embedded.
  it.each([0, 1, 2, 3])('does not start embedding the goal of a caller that left %i microtasks after the index arrived', async (steps) => {
    const cancel = new AbortController();
    const index = pendingIndex();
    const { store, query } = usableIndex();
    const startedFor: string[] = [];
    query.mockImplementation(async () => (startedFor.push(cancel.signal.aborted ? 'gone' : 'waiting'), new Float32Array([1])));
    const ask = offline();
    const search = findTools({ library: [forms, ledger], config, client: { ask }, embeddings: index.promise }, goal, [], cancel.signal);
    expect(await settledNow(search)).toBe(false);
    index.resolve(store);
    for (let i = 0; i < steps; i++) await Promise.resolve();
    cancel.abort(new Error('caller left'));
    await expect(search).rejects.toThrow('caller left');
    // Only the first call embeds: routing asks again, and the real store has that vector cached.
    expect(startedFor[0]).not.toBe('gone');
    expect(ask).not.toHaveBeenCalled();
  });

  it('does not rank for a caller that left during the wait', async () => {
    const cancel = new AbortController();
    // Without a client, route() ranks by keywords and never looks at the signal.
    const search = findTools({ library: [forms, ledger], config, embeddings: pendingIndex().promise }, goal, [], cancel.signal);
    expect(await settledNow(search)).toBe(false);
    cancel.abort(new Error('caller left'));
    await expect(search).rejects.toThrow('caller left');
  });

  it('does not wait for a caller that had already gone', async () => {
    const ask = offline();
    const search = findTools({ library: [forms, ledger], config, client: { ask }, embeddings: pendingIndex().promise }, goal, [], AbortSignal.abort(new Error('gone')));
    expect(await settledNow(search)).toBe(true);
    await expect(search).rejects.toThrow('gone');
    expect(ask).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not wait in a keyword-only server, which has no index', async () => {
    const search = findTools({ library: [ledger], config }, goal);
    expect(await settledNow(search)).toBe(true);
    expect(await search).toContain('"ledger-close" (keyword match)');
  });

  it('cancels the wait over MCP and keeps serving', async () => {
    const ask = offline();
    const index = pendingIndex();
    const { server } = createServer({ library: [forms, ledger], config, client: { ask }, embeddings: index.promise });
    const host = new Client({ name: 'test', version: '0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), host.connect(b)]);
    try {
      const idle = vi.getTimerCount();
      const cancel = new AbortController();
      const call = host.callTool({ name: 'find_tools', arguments: { goal } }, undefined, { signal: cancel.signal });
      expect(await settledNow(call)).toBe(false);
      // The host's own request timeout and the server's wait: without the second, the count after cancelling proves nothing.
      expect(vi.getTimerCount()).toBe(idle + 2);
      cancel.abort('stop');
      expect(await settledNow(call)).toBe(true);
      await expect(call).rejects.toThrow('stop');
      expect(vi.getTimerCount()).toBe(idle);
      expect(ask).not.toHaveBeenCalled();
      index.resolve(undefined);
      const next = await host.callTool({ name: 'find_tools', arguments: { goal } }) as { content: { text: string }[] };
      expect(next.content[0]!.text).toContain('"ledger-close" (keyword match)');
    } finally {
      await host.close();
      await server.close();
    }
  });
});
