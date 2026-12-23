import { getEventListeners } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { EmbeddingStore } from '../src/embed.js';
import type { SystemOneClient } from '../src/jev.js';
import { scanLibrary } from '../src/library.js';
import { createServer, findTools } from '../src/mcp.js';
import type { Capability } from '../src/types.js';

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
    ['manual-only skills', [manual]],
    ['a server outside the gateway', [direct]],
  ])('answers at once, without Jev or an outage note, when the library holds %s', async (_, library) => {
    const ask = offline();
    const search = findTools({ library, config, client: { ask }, embeddings: pendingIndex().promise }, goal);
    expect(await settledNow(search)).toBe(true);
    expect(await search).toBe('No skill in the library fits this well. Carry on without one, or search again with different words.');
    expect(ask).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['before', 'during'])('offers nothing when the only skill becomes manual %s the wait', async (when) => {
    const home = mkdtempSync(join(tmpdir(), 'loadout-wait-'));
    try {
      const dir = join(home, 'skills', 'prod-check');
      mkdirSync(dir, { recursive: true });
      const write = (flag: boolean) => writeFileSync(join(dir, 'SKILL.md'), `---\nname: prod-check\ndescription: ${goal}\ndisable-model-invocation: ${flag}\n---\nbody`);
      write(false);
      const library = scanLibrary(home);
      if (when === 'before') write(true);
      const ask = offline();
      const index = pendingIndex();
      const { store, query } = usableIndex();
      const search = findTools({ library, config, client: { ask }, embeddings: index.promise }, goal);
      expect(await settledNow(search)).toBe(when === 'before');
      write(true);
      index.resolve(store);
      expect(await search).toMatch(/^No skill in the library fits this well\. /);
      expect(query).not.toHaveBeenCalled();
      expect(ask).not.toHaveBeenCalled();
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('still waits up to three seconds for an eligible skill, then ranks by keywords', async () => {
    const ask = offline();
    const { signal } = new AbortController();
    const search = findTools({ library: [manual, ledger], config, client: { ask }, embeddings: pendingIndex().promise }, goal, [], signal);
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
    const search = findTools({ library: [manual, { ...direct, gateway: true }], config, client: { ask: offline() }, embeddings: pendingIndex().promise }, goal);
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
    const search = findTools({ library: [ledger], config, client: { ask }, embeddings: index.promise }, goal, [], cancel.signal);
    expect(await settledNow(search)).toBe(false);
    index.resolve(store);
    for (let i = 0; i < steps; i++) await Promise.resolve();
    cancel.abort(new Error('caller left'));
    await expect(search).rejects.toThrow('caller left');
    expect(startedFor).not.toContain('gone');
    expect(ask).not.toHaveBeenCalled();
  });

  it('does not wait for a caller that had already gone', async () => {
    const ask = offline();
    const search = findTools({ library: [ledger], config, client: { ask }, embeddings: pendingIndex().promise }, goal, [], AbortSignal.abort(new Error('gone')));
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
    const { server } = createServer({ library: [ledger], config, client: { ask }, embeddings: index.promise });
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
