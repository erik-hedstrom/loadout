import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/config.js';
import type { Question, SystemOneClient } from '../src/jev.js';
import { findTools } from '../src/mcp.js';
import { route } from '../src/route.js';
import type { Capability, RepoSignals } from '../src/types.js';

/** C16: in a search without Jev, the agent's words decide what matches and the repository only orders it. */

const config: Config = { ...DEFAULT_CONFIG, router: 'lexical', embeddings: false };
const skill = (name: string, description: string, key = name): Capability => ({ id: key, kind: 'skill', name, description, source: `/library/${key}` });
const repo = (...dependencies: string[]): RepoSignals => ({ name: 'demo', files: [], dependencies, languages: {} });

const REACT = skill('react-components', 'Build React components');
const VITE = skill('vite-bundler', 'Configure Vite bundler');
const TAX = skill('tax-filing', 'File tax forms');
const LIBRARY = [REACT, VITE, TAX];
const STACK = repo('react', 'vite');
const WIDE = repo('react', 'vite', 'eslint', 'typescript', 'vitest');
const UNRELATED = 'calculate lunar orbital periods';
const NOTHING = 'No skill in the library fits this well. Carry on without one, or search again with different words.';

const keys = (text: string) => [...text.matchAll(/^- "([^"]+)"/gm)].map((m) => m[1]);
const search = async (library: Capability[], signals: RepoSignals, goal: string, keywords?: string[]) =>
  keys(await findTools({ library, repo: signals, config }, goal, keywords));

describe('keyword search evidence', () => {
  it.each([
    ['dependencies', STACK],
    ['name', { ...repo(), name: 'react-vite' }],
    ['files', { ...repo(), files: ['vite.config.ts', 'react'] }],
    ['languages', { ...repo(), languages: { react: 3, vite: 1 } }],
  ])('finds nothing for an unrelated goal when only repository %s match', async (_, signals) => {
    // Exact text: a repo-only skill must not come back as the "closest" one either.
    expect(await findTools({ library: LIBRARY, repo: signals, config }, UNRELATED)).toBe(NOTHING);
    // The accepted cost: project context alone is no evidence, even for a goal that points at the project.
    expect(await findTools({ library: LIBRARY, repo: signals, config }, 'diagnose rendering in this project')).toBe(NOTHING);
  });

  it('applies the same rule without a key, with the lexical router and when Jev fails', async () => {
    const ask = vi.fn<SystemOneClient['ask']>(async () => Promise.reject(new Error('offline')));
    const jev: Config = { ...config, router: 'jev' };
    for (const [goal, expected] of [[UNRELATED, []], ['file tax forms', ['tax-filing']]] as const) {
      expect(keys(await findTools({ library: LIBRARY, repo: STACK, config: jev }, goal))).toEqual(expected);
      expect(keys(await findTools({ library: LIBRARY, repo: STACK, config, client: { ask } }, goal))).toEqual(expected);
      expect(ask).not.toHaveBeenCalled();
      const outage = await findTools({ library: LIBRARY, repo: STACK, config: jev, client: { ask } }, goal);
      expect(ask).toHaveBeenCalledOnce();
      expect(outage).toMatch(/^\(Jev unavailable \(offline\); used keyword ranking\)\n/);
      expect(keys(outage)).toEqual(expected);
      ask.mockClear();
    }
  });

  it('counts one task word or an agent keyword as evidence', async () => {
    expect(await search(LIBRARY, STACK, 'the components render twice')).toEqual(['react-components']);
    expect(await search(LIBRARY, STACK, 'stop the flicker', ['react'])).toEqual(['react-components']);
  });

  it('does not count the label find_tools puts before the keywords', async () => {
    const library = [skill('keywords', 'Choose SEO keywords'), skill('frontend', 'Debug React rendering problems in large web interfaces'), TAX];
    expect(await search(library, STACK, 'fix the flicker', ['react'])).toEqual(['frontend']);
    expect(await search(library, STACK, UNRELATED, ['moon'])).toEqual([]);
    // The word itself still counts when the agent uses it.
    expect(await search(library, STACK, 'choose keywords for the shop')).toEqual(['keywords']);
    expect(await search(library, STACK, 'improve the shop', ['keywords'])).toEqual(['keywords']);
    expect(await search(library, STACK, 'improve the shop\nKeywords: shoes', ['moon'])).toEqual(['keywords']);
  });

  it('does not let repository words push a direct match below the cutoff', async () => {
    const library = [skill('react-export', 'Export React views'), skill('vite-export', 'Export Vite builds'), skill('eslint-export', 'Export ESLint reports'), skill('invoice-export', 'Export invoices')];
    expect(await search(library, WIDE, 'export invoices')).toEqual(['invoice-export']);
  });

  it('keeps the strongest task match when repository words favour more matches than the cap allows', async () => {
    const library = [skill('react-forms', 'Build React forms'), skill('vite-forms', 'Serve Vite forms'), skill('eslint-forms', 'Lint ESLint forms'), skill('forms', 'Fill forms')];
    expect(await search(library, WIDE, 'complete the forms')).toEqual(['forms', 'react-forms', 'vite-forms']);
  });

  it('lets the repository order ties and near ties', async () => {
    const vue = skill('vue-components', 'Build Vue components');
    expect(await search([vue, REACT], STACK, 'build components')).toEqual(['react-components', 'vue-components']);
    expect(await search([vue, REACT], repo(), 'build components')).toEqual(['vue-components', 'react-components']);
    // React is last on the task alone, so a strict tie-break would lose it to the cap.
    const library = [vue, skill('svelte-components', 'Build Svelte components'), skill('angular-components', 'Build Angular components'), skill('react-components', 'Build and test React components in web apps')];
    expect(await search(library, STACK, 'build components')).toEqual(['vue-components', 'react-components', 'svelte-components']);
    expect(await search(library, STACK, 'build Vue components')).toEqual(['vue-components']);
  });

  it('matches an opted-in server by its tool text, not by the repository', async () => {
    const files: Capability = {
      id: 'mcp:files', kind: 'mcp', name: 'files', description: 'Repository files', source: '', gateway: true,
      tools: [{ name: 'push_file', description: 'Upload a react, vite, eslint, typescript or vitest config' }],
    };
    expect(await search([...LIBRARY, files], WIDE, 'upload this')).toEqual(['mcp:files']);
    expect(await search([...LIBRARY, files], WIDE, 'file tax forms')).toEqual(['tax-filing']);
    expect(await search([...LIBRARY, files], WIDE, UNRELATED)).toEqual([]);
    expect(await search([...LIBRARY, { ...files, gateway: false }], WIDE, 'upload this')).toEqual([]);
  });

  it('keeps the strongest match first when it is a server, also with more skills than results shown', async () => {
    const server: Capability = { id: 'mcp:forms', kind: 'mcp', name: 'forms', description: 'Fill forms', source: '', gateway: true };
    const library = [...WIDE.dependencies.map((name) => skill(`${name}-forms`, `Build ${name} forms`)), server];
    const raised: Config = { ...config, maxSkills: 5 };
    expect((await search(library, WIDE, 'complete the forms'))[0]).toBe('mcp:forms');
    const shown = keys(await findTools({ library, repo: WIDE, config: raised }, 'complete the forms'));
    expect(shown).toHaveLength(5);
    expect(shown[0]).toBe('mcp:forms');
  });

  it('keeps manual-only skills out, whatever matches them', async () => {
    const library = [{ ...REACT, disableModelInvocation: true }, VITE, TAX];
    expect(await search(library, STACK, '/react-components build components', ['react'])).toEqual([]);
  });

  it('still lets the repository choose between same-named copies a goal mentions', async () => {
    const copies = [skill('frontend', 'Build web interfaces with Vue', 'frontend-vue'), skill('frontend', 'Build web interfaces with React and Vite', 'frontend-react')];
    const orbit = skill('orbit', 'Lunar orbit maths');
    // The other goal words put both copies below the cutoff; the mention still picks the React one.
    expect(await search([...copies, orbit], STACK, '/frontend lunar orbit')).toEqual(['frontend-react', 'orbit']);
    // "tools" is a stopword, so only the mention itself is evidence for these.
    const tools = [skill('tools', 'Vue helpers', 'tools-vue'), skill('tools', 'React helpers', 'tools-react')];
    expect(await search(tools, STACK, '/tools')).toEqual(['tools-react']);
    expect(await search(tools, STACK, UNRELATED)).toEqual([]);
  });

  it('leaves the launcher and hook rankings and the default tier alone', async () => {
    for (const surface of [undefined, 'hook'] as const) {
      const d = await route({ ...(surface ? { surface } : {}), task: UNRELATED, repo: STACK, library: LIBRARY, config });
      expect(d.selected.map((s) => s.capability.name)).toEqual(['react-components', 'vite-bundler']);
      expect(d.tier).toBe(config.defaultTier);
    }
  });

  it('still offers Jev the candidates the repository retrieves', async () => {
    const asked: Record<string, Question>[] = [];
    const client: SystemOneClient = { ask: async (_state, questions) => (asked.push(questions), Promise.reject(new Error('offline'))) };
    await findTools({ library: LIBRARY, repo: repo('react'), config: { ...config, router: 'jev', maxCandidates: 1 }, client }, UNRELATED);
    expect(asked[0]?.pick).toMatchObject({ criteria: { 'react-components': expect.anything() } });
  });
});
