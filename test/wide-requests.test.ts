/** More candidates than one Jev Choice takes: they go in several wide requests, and the answers are merged. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, validateConfig } from '../src/config.js';
import { JEV_PARTIAL_NOTE, promptContext } from '../src/hook.js';
import type { Question, SystemOneClient } from '../src/jev.js';
import { mergePicks, NONE, route } from '../src/route.js';
import { readJournal, recordDecision } from '../src/trial.js';
import type { Capability } from '../src/types.js';

const cap = (name: string, extra: Partial<Capability> = {}): Capability =>
  ({ id: `skill:${name}`, kind: 'skill', name, description: `${name} bookshelf ${'x'.repeat(400)}`, source: name, ...extra });
/** All match the task equally well, so the local search leaves them in this order. */
const library = Array.from({ length: 450 }, (_, i) => cap(`skill-${i}`));

/** Fails the request that offers `skill`. */
const without = (skill: string, { client, options }: ReturnType<typeof jev>): SystemOneClient =>
  ({ ask: async (state, questions, signal) => { if (skill in options(questions)) throw new Error('down'); return client.ask(state, questions, signal); } });
/** Jev prefers `best` wherever it is an option, and otherwise "no skill needed". */
function jev(best: string) {
  const asked: Record<string, Question>[] = [];
  const client: SystemOneClient = {
    async ask(_state, questions) {
      asked.push(questions);
      const answers = Object.fromEntries(Object.entries(questions).map(([id, q]) => {
        if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? 0.1 : 0.9 }];
        if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } }];
        const options = Object.keys(q.criteria), pick = options.includes(best) ? best : options.includes(NONE) ? NONE : options[0]!;
        return [id, { type: 'choice', choice: pick, confidence: 1, probabilities: pick === best ? { [pick]: 0.9, [NONE]: 0.1 } : { [pick]: 1 } }];
      }));
      return { model: 'jev-1.13.0', answers: answers as never, usage: { input_tokens: 1000, output_tokens: 0 } };
    },
  };
  const wide = () => asked.filter((q) => !q.fit_0);
  return { client, wide, options: (q: Record<string, Question>) => (q.pick as { criteria: Record<string, { does?: string }> }).criteria };
}
const ask = (client: SystemOneClient, maxCandidates: number, skills = library) =>
  route({ task: 'Arrange my bookshelf', repo: { name: 'home', files: [], dependencies: [], languages: {} }, library: skills, config: { ...DEFAULT_CONFIG, embeddings: false, maxCandidates }, client });

describe('several wide requests', () => {
  it('ask about every skill once, and about the request itself only in the first', async () => {
    const { client, wide, options } = jev('skill-449');
    const decision = await ask(client, 800);
    expect(wide().map((q) => Object.keys(q))).toEqual([['pick', 'model_tier', 'need_procedure', 'general_enough'], ['pick'], ['pick']]);
    const names = wide().map((q) => Object.keys(options(q)).filter((k) => k !== NONE));
    expect(names.map((n) => n.length)).toEqual([200, 200, 50]);
    expect(new Set(names.flat())).toEqual(new Set(library.map((c) => c.name)));
    expect(wide().map((q) => Math.max(...Object.values(options(q)).map((o) => o.does?.length ?? 0)))).toEqual([300, 120, 120]);
    // Three wide requests and the close one.
    expect(decision.stats).toMatchObject({ candidates: 450, inputTokens: 4000 });
  });

  it('load a skill that only a later request offers', async () => {
    const one = await ask(jev('skill-449').client, 200), all = await ask(jev('skill-449').client, 800);
    expect(one.selected.map((s) => s.capability.name)).not.toContain('skill-449');
    expect(all.selected.map((s) => s.capability.name)).toContain('skill-449');
    expect(all.raw!.shortlist[0]).toBe('skill-449');
  });

  it('stop at maxCandidates, and stay one request up to what a Choice takes', async () => {
    for (const [max, sizes] of [[DEFAULT_CONFIG.maxCandidates, [200]], [254, [254]], [255, [200, 55]]] as const) {
      const { client, wide, options } = jev(NONE);
      await ask(client, max);
      expect(wide().map((q) => Object.keys(options(q)).length - 1)).toEqual(sizes);
    }
  });

  it('tell same-named skills apart across requests', async () => {
    const copies = [cap('twin', { id: 'skill:twin--one', source: 'twin--one' }), ...library, cap('twin', { id: 'skill:twin--two', source: 'twin--two', origin: 'github.com/a/b' })];
    const { client, wide, options } = jev('twin (a/b)');
    const decision = await ask(client, 800, copies);
    expect(wide().flatMap((q) => Object.keys(options(q))).filter((k) => k.startsWith('twin')).sort()).toEqual(['twin', 'twin (a/b)']);
    expect(decision.selected[0]!.capability.id).toBe('skill:twin--two');
  });

  it('leave out a further one that fails, and say so', async () => {
    const one = await ask(jev('skill-3').client, 200), decision = await ask(without('skill-449', jev('skill-3')), 800);
    expect(decision).toMatchObject({ router: 'jev', warning: 'Jev did not answer about 50 of 450 candidates (down)', stats: { inputTokens: 3000 } });
    expect(decision.selected.map((s) => s.capability.name)).toEqual(one.selected.map((s) => s.capability.name));
    expect(one).not.toHaveProperty('warning');
  });

  it('tell a hook user in fixed words, and the trial journal, when one of them failed', async () => {
    const home = mkdtempSync(join(tmpdir(), 'loadout-partial-')), said = vi.spyOn(console, 'error').mockImplementation(() => {}), input = { session_id: 's', prompt: 'Arrange my bookshelf' };
    vi.stubEnv('LOADOUT_HOME', home);
    try {
      const named = { ...input, prompt: 'Use $skill-1, $skill-2, $skill-3 and $skill-4 on my bookshelf' };
      for (const [prompt, client] of [[input, without('skill-449', jev('skill-3'))], [input, jev('skill-3').client], [named, jev('skill-3').client]] as const)
        await promptContext(prompt, { host: 'codex', library, client, stateDir: join(home, 'state'), config: { ...DEFAULT_CONFIG, embeddings: false, maxCandidates: 800 }, onRouted: (routed) => recordDecision(input, 'codex', 'live', routed, 1, false) });
      expect(said.mock.calls).toEqual([[JEV_PARTIAL_NOTE]]);
      // The third decision has a warning too: only three of the four named skills are injected.
      expect(readJournal().decisions.map((d) => d.partial)).toEqual([true, undefined, undefined]);
    } finally { said.mockRestore(); vi.unstubAllEnvs(); rmSync(home, { recursive: true, force: true }); }
  });

  it('fall back to keywords when the first one fails, and stop the others', async () => {
    const stopped: boolean[] = [];
    const down: SystemOneClient = { ask: (_state, questions, signal) => new Promise((_, reject) => {
      if (questions.model_tier) reject(new Error('down'));
      else signal!.addEventListener('abort', () => { stopped.push(true); reject(new Error('stopped')); });
    }) };
    expect(await ask(down, 800)).toMatchObject({ router: 'lexical', warning: expect.stringContaining('Jev unavailable') });
    expect(stopped).toEqual([true, true]);
  });

  it('end with the caller, who gets no decision, whichever answer comes last', async () => {
    for (const step of ['pick', 'fit_0']) {
      const caller = new AbortController(), { client } = jev('skill-3'), signals: AbortSignal[] = [];
      const slow: SystemOneClient = { ask: async (state, questions, signal) => { signals.push(signal!); const answer = await client.ask(state, questions); if (step in questions) caller.abort(); return answer; } };
      await expect(route({ task: 'Arrange my bookshelf', repo: { name: 'home', files: [], dependencies: [], languages: {} }, library, config: { ...DEFAULT_CONFIG, embeddings: false, maxCandidates: 800 }, client: slow, signal: caller.signal })).rejects.toThrow();
      expect(signals.map((s) => s.aborted)).toEqual(step === 'pick' ? [true, true, true] : [true, true, true, true]);
    }
  });

  it('leave no rejection unhandled when a client throws before it returns a promise', async () => {
    const broken: SystemOneClient = { ask: (_state, questions) => { if (questions.model_tier) return Promise.reject(new Error('down')); throw new Error('broken'); } };
    expect(await ask(broken, 800)).toMatchObject({ router: 'lexical', warning: expect.stringContaining('Jev unavailable (down)') });
  });

  it('send a library that fits whole, also when no word matches and there are no embeddings', async () => {
    const { client, wide, options } = jev(NONE), strangers = library.map((c) => ({ ...c, description: 'unrelated' }));
    await ask(client, 800, strangers);
    expect(wide().map((q) => Object.keys(options(q)).length - 1)).toEqual([200, 200, 50]);
  });
});

describe('mergePicks()', () => {
  it('leaves a single answer as it is', () => {
    const pick = { a: 0.33, [NONE]: 0.66 };
    expect(mergePicks([pick])).toBe(pick);
  });

  it('weighs a skill by how far it beat "no skill needed" in its own request', () => {
    const merged = mergePicks([{ a: 0.5, b: 0.1, [NONE]: 0.4 }, { c: 0.8, [NONE]: 0.2 }]);
    expect(Object.entries(merged).sort((x, y) => y[1] - x[1]).map(([k]) => k)).toEqual(['c', 'a', NONE, 'b']);
    expect(merged.c! / merged[NONE]!).toBeCloseTo(4);
    expect(Object.values(merged).reduce((x, y) => x + y)).toBeCloseTo(1);
  });

  it('takes a "no skill needed" that was rounded to zero, or left out, for half a step', () => {
    for (const pick of [{ a: 1, [NONE]: 0 }, { a: 1 }] as Record<string, number>[]) expect(mergePicks([pick, { b: 0.5, [NONE]: 0.5 }]).a).toBeCloseTo(200 / 202);
  });
});

it('accepts up to 800 candidates, four requests', () => {
  expect(validateConfig({ ...DEFAULT_CONFIG, maxCandidates: 800 }).maxCandidates).toBe(800);
  expect(() => validateConfig({ ...DEFAULT_CONFIG, maxCandidates: 801 })).toThrow(/maxCandidates/);
});
