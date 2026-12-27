/** C27's study: which requests are routed, what a paid run writes down, and where private prompts may go. Jev is a stand-in, so nothing is sent. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogHash, readJsonl } from '../bench/lib.js';
import { privateFolder, sample } from '../bench/results/2026-12-27-c27-confirm/plan.js';
import { routeAll } from '../bench/results/2026-12-27-c27-confirm/prompts.js';
import { spending } from '../bench/spend.js';
import type { SweepRow } from '../bench/sweep.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { EmbeddingStore } from '../src/embed.js';
import type { Question } from '../src/jev.js';
import type { Capability } from '../src/types.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'loadout-c27-')); vi.stubEnv('TYPESAFE_BASE_URL', 'https://fixture.invalid'); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe('the sample', () => {
  const some = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));
  const pick = (needed: number, everyday: number, other: number, last = false) => {
    const got = sample(some('c27-web-', needed), [...some('c27-e-small-', everyday), ...some('c27-debug-', other)], last);
    if (typeof got === 'string') return got;
    const count = (prefix: string) => got.filter((r) => r.id.startsWith(prefix)).length;
    expect(new Set(got.map((r) => r.id)).size).toBe(got.length);
    return [count('c27-web-'), count('c27-e-'), count('c27-debug-')];
  };

  it('holds 260 that need a skill, and 100 everyday and 240 other requests that do not', () => {
    expect(pick(300, 120, 400)).toEqual([260, 100, 240]);
    expect(pick(260, 100, 240)).toEqual([260, 100, 240]);
  });

  it('asks for another round when a kind falls short, also when the total is enough', () => {
    expect(pick(259, 120, 400)).toBe('another round');
    expect(pick(260, 120, 220)).toBe('another round');
  });

  it('fills one kind with the other, everyday ones only after the last round', () => {
    expect(pick(260, 80, 300)).toEqual([260, 80, 260]);
    expect(pick(260, 120, 220, true)).toEqual([260, 120, 220]);
    expect(pick(230, 110, 200, true)).toEqual([230, 110, 200]);
  });

  it('stops below 200 that need a skill', () => {
    expect(pick(199, 120, 400, true)).toBe('stop');
    expect(pick(200, 120, 400, true)).toEqual([200, 100, 240]);
  });
});

describe('a folder for private prompts', () => {
  const link = (target: string, path: string) => symlinkSync(join(dir, target), join(dir, path), process.platform === 'win32' ? 'junction' : 'dir');
  beforeEach(() => { for (const p of ['Checkout/.git', 'Checkout/sub', 'outside']) mkdirSync(join(dir, p), { recursive: true }); });

  it('is refused in a checkout, also through a link', () => {
    expect(privateFolder(join(dir, 'outside'))).toMatch(/outside$/);
    expect(() => privateFolder(join(dir, 'Checkout/sub'))).toThrow(/outside every git checkout/);
    link('Checkout/sub', 'outside/c27');
    expect(() => privateFolder(join(dir, 'outside/c27'))).toThrow(/outside every git checkout/);
  });

  it('is refused in a worktree, whose .git is a file', () => {
    writeFileSync(join(dir, 'outside/.git'), 'gitdir: elsewhere\n');
    expect(() => privateFolder(join(dir, 'outside'))).toThrow(/outside every git checkout/);
  });

  it.runIf(process.platform === 'win32')('is refused in another spelling of the path', () => {
    expect(() => privateFolder(join(dir, 'CHECKOUT/SUB').toLowerCase())).toThrow(/outside every git checkout/);
  });

  it('is refused with a link in it, a folder or a file', () => {
    link('Checkout/sub', 'outside/ratings');
    expect(() => privateFolder(join(dir, 'outside'))).toThrow(/plain files only/);
  });

  // Windows lets only an administrator or a developer machine link a file.
  it.skipIf(process.platform === 'win32')('is refused with a file that is a link, also one that points at nothing', () => {
    symlinkSync(join(dir, 'Checkout/routed.jsonl'), join(dir, 'outside/routed.jsonl'));
    expect(() => privateFolder(join(dir, 'outside'))).toThrow(/plain files only/);
  });

  it('is checked by both scripts before they write a prompt', () => {
    const home = join(dir, 'home'), study = 'bench/results/2026-12-27-c27-confirm';
    mkdirSync(join(home, 'library/skills'), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ embeddings: false }));
    writeFileSync(join(dir, 'outside/manifest.json'), JSON.stringify({ prompts: [{ id: 'p', ts: '2026-12-01', stratum: 'erik', drop: null, use: true, text: 'A private prompt to route' }] }));
    link('Checkout/sub', 'outside/c27');
    const start = (args: string[], env = {}) => spawnSync(process.execPath, ['--import', 'tsx', ...args], { encoding: 'utf8', timeout: 25_000, env: { ...process.env, LOADOUT_HOME: home, TYPESAFE_API_KEY: 'FAKE-c27-key', ...env } }).stderr;
    expect(start([`${study}/prompts.ts`, '--model', 'jev-1.13.0', '--private', join(dir, 'outside')])).toMatch(/outside every git checkout/);
    expect(start([`${study}/study.ts`, 'union'], { STUDY_DATA: join(dir, 'outside/c27') })).toMatch(/outside every git checkout/);
    expect(readdirSync(join(dir, 'Checkout/sub'))).toEqual([]);
  });
});

describe('the library', () => {
  it('is another one when anything the router or the judge reads of a skill differs', () => {
    const skill = { id: 'skill:pdf', kind: 'skill', name: 'pdf', description: 'About pdf', source: 'none', origin: 'github.com/a/b' } as const;
    const hashes = [skill, { ...skill, name: 'PDF tools' }, { ...skill, origin: 'github.com/c/d' }, { ...skill, description: 'Other' }, { ...skill, id: 'skill:other', source: 'other' }].map((c) => catalogHash([c]));
    expect(new Set(hashes).size).toBe(hashes.length);
    expect(catalogHash([skill, { ...skill, id: 'skill:by-hand', source: 'by-hand', disableModelInvocation: true }])).toBe(hashes[0]);
  });

  it('must be the one of the labels, also when those were made after the routing', () => {
    mkdirSync(join(dir, 'labels'));
    writeFileSync(join(dir, 'setup.json'), JSON.stringify({ catalog: 'routed' }));
    for (const run of ['jev-1.13.0', 'jev-1.16.0']) { mkdirSync(join(dir, run)); writeFileSync(join(dir, run, 'decisions.jsonl'), '{"id":"a"}\n'); }
    writeFileSync(join(dir, 'routed.jsonl'), '{"id":"a","category":"erik","request":"Request a"}\n');
    const union = (catalog: string) => {
      writeFileSync(join(dir, 'labels/judge-blind.jsonl'), JSON.stringify({ id: 'a', judge: { catalog } }) + '\n');
      return spawnSync(process.execPath, ['--import', 'tsx', 'bench/results/2026-12-27-c27-confirm/study.ts', 'union'], { encoding: 'utf8', timeout: 25_000, env: { ...process.env, STUDY_DATA: dir } });
    };
    expect(union('other').stderr).toMatch(/labels were made with another library/);
    expect(union('routed').stdout).toMatch(/ratings\/decisions.jsonl: 1/);
  });
});

describe('a paid run', () => {
  const library: Capability[] = ['alpha', 'beta'].map((name) => ({ id: `skill:${name}`, kind: 'skill', name, description: `About ${name}`, source: name }));
  const items = (...ids: string[]) => ids.map((id) => ({ id, category: 'web', request: `Request ${id}`, repo: { name: 'project', files: [], dependencies: [], languages: {} } }));
  const go = (ids: string[], over: Partial<Parameters<typeof routeAll>[0]> = {}) =>
    routeAll({ dir, model: 'jev-1.13.0', capUsd: 1, items: items(...ids), library, config: DEFAULT_CONFIG, apiKey: 'FAKE-c27-key', code: 'tree-1', ...over });
  /** Answers every question. `down(request, second)` says which of a request's two calls fail, with an error that is not tried again. */
  const jev = (down: (request: string, second: boolean) => boolean = () => false, model = 'jev-1.13.0', secondModel = model) => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const { state, questions } = JSON.parse(init.body) as { state: { request: string }; questions: Record<string, Question> };
      const second = !JSON.stringify(questions).includes('no_skill_needed') || calls.at(-1) === `${state.request} 1`;
      calls.push(`${state.request} ${second ? 2 : 1}`);
      if (down(state.request, second)) return new Response('{}', { status: 400 });
      const answers = Object.fromEntries(Object.entries(questions).map(([id, q]) => [id, q.type === 'noul' ? { type: 'noul', noul: 0.5 }
        : { type: q.type, probabilities: { [q.type === 'choice' ? Object.keys(q.criteria)[0]! : '0']: 1 } }]));
      return new Response(JSON.stringify({ model: second ? secondModel : model, answers, usage: { input_tokens: 20_000, output_tokens: 0 } }));
    });
    return calls;
  };
  const rows = (file = 'decisions.jsonl') => readJsonl<SweepRow>(join(dir, 'jev-1.13.0', file));
  const usd = (tokens: number) => (tokens * 0.042) / 1e6;

  it('stores both answers, and goes on where it stopped', async () => {
    const calls = jev();
    expect((await go(['a', 'b'])).stored).toBe(2);
    expect(calls).toEqual(['Request a 1', 'Request a 2', 'Request b 1', 'Request b 2']);
    expect((await go(['a', 'b', 'c'])).stored).toBe(1);
    expect(calls).toHaveLength(6);
    expect(rows().map((r) => [r.id, r.raw?.wide.inputTokens, r.raw?.close.inputTokens])).toEqual([['a', 20_000, 20_000], ['b', 20_000, 20_000], ['c', 20_000, 20_000]]);
  });

  it('counts the call that was paid for a request without an answer, and one that says nothing about its cost', async () => {
    jev((_request, second) => second);
    await expect(go(['a'])).rejects.toThrow('about $0.0019 spent');
    expect(spending(join(dir, 'jev-calls.jsonl'), 'jev').usd()).toBeCloseTo(usd(20_000 + 25_000), 8);
    // A process that was stopped leaves a start without an end.
    writeFileSync(join(dir, 'jev-calls.jsonl'), readFileSync(join(dir, 'jev-calls.jsonl'), 'utf8') + '{"start":true}\n');
    expect(spending(join(dir, 'jev-calls.jsonl'), 'jev').usd()).toBeCloseTo(usd(20_000 + 2 * 25_000), 8);
  });

  it('asks once more for what was left unanswered, then stores it without an answer', async () => {
    jev((request) => request === 'Request a');
    await expect(go(['a', 'b'])).rejects.toThrow(/not finished, some got no answer: 1 requests stored now, 1 left/);
    expect(rows('unanswered.jsonl')).toEqual([{ id: 'a' }]);
    expect((await go(['a', 'b'])).stored).toBe(1);
    expect(rows().map((r) => [r.id, r.raw !== undefined])).toEqual([['b', true], ['a', false]]);
    const calls = jev();
    await go(['a', 'b']);
    expect(calls).toEqual([]);
  });

  it('starts no request above the cap, with both versions counted', async () => {
    jev(undefined, 'jev-1.16.0');
    await go(['a'], { model: 'jev-1.16.0' });
    const calls = jev();
    await expect(go(['a', 'b'], { capUsd: usd(80_000) })).rejects.toThrow(/not finished, stopped at the cap: 1 requests stored now, 1 left/);
    await expect(go(['a', 'b'], { capUsd: usd(80_000) })).rejects.toThrow(/not finished, stopped at the cap: 0 requests stored now, 1 left/);
    expect(calls).toEqual(['Request a 1', 'Request a 2']);
  });

  it('stops when Jev is down, before the rest lose their first chance', async () => {
    jev(() => true);
    await expect(go(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).rejects.toThrow(/not finished, stopped after 5 requests in a row without an answer: 0 requests stored now, 7 left/);
    expect(rows('unanswered.jsonl')).toHaveLength(5);
  });

  it('refuses another Jev version, in either answer', async () => {
    for (const [first, second] of [['jev-1.16.0', 'jev-1.13.0'], ['jev-1.13.0', 'jev-1.16.0']] as const) {
      jev(undefined, first, second);
      await expect(go(['a'])).rejects.toThrow(/asked for jev-1.13.0, answered by jev-1.16.0/);
    }
    expect(existsSync(join(dir, 'jev-1.13.0/decisions.jsonl'))).toBe(false);
  });

  it('pays for nothing when a request cannot be embedded, with other settings than the defaults, or without a skill to route to', async () => {
    const calls = jev(), embeddings = { size: 2, query: async () => { throw new Error('no model'); } } as unknown as EmbeddingStore;
    await expect(go(['a'], { embeddings })).rejects.toThrow(/no model/);
    for (const other of [{ router: 'lexical' }, { shortlist: 0 }, { maxCandidates: 0 }, { embeddings: false }] as const)
      await expect(go(['a'], { config: { ...DEFAULT_CONFIG, ...other } })).rejects.toThrow(`config.json changes ${Object.keys(other)[0]}`);
    for (const none of [[], library.map((c) => ({ ...c, disableModelInvocation: true }))]) await expect(go(['a'], { library: none })).rejects.toThrow(/no skill to route to/);
    expect(calls).toEqual([]);
  });

  it('refuses a setup that is not the one of the first start or of the labels', async () => {
    jev();
    await go(['a']);
    await expect(go(['a', 'b'], { code: 'tree-2' })).rejects.toThrow(/changed since the first start/);
    const changed = [{ ...library[0]!, description: 'About something else' }, library[1]!];
    await expect(go(['a', 'b'], { library: changed })).rejects.toThrow(/changed since the first start/);
    mkdirSync(join(dir, 'labels'));
    const label = (catalog: string) => writeFileSync(join(dir, 'labels/judge-blind.jsonl'), JSON.stringify({ id: 'a', judge: { catalog } }) + '\n');
    label(catalogHash(changed));
    await expect(go(['a', 'b'])).rejects.toThrow(/labels were made with another library/);
    label(catalogHash(library));
    expect((await go(['a', 'b'])).stored).toBe(1);
  });
});
