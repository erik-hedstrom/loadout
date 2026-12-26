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

  it('does not read the label as naming a skill, nor let it order the matches', async () => {
    const library = [skill('keywords', 'Choose SEO terms'), REACT, TAX];
    expect(await search(library, repo(), 'find a skill', ['moon'])).toEqual([]);
    expect(await search(library, repo(), 'find a skill', ['react'])).toEqual(['react-components']);
    const tied = ['one', 'two', 'three', 'keywords'].map((name) => skill(name, 'Fill forms'));
    expect(await search(tied, repo(), 'complete it', ['forms'])).toEqual(['one', 'two', 'three']);
  });

  it('always returns a skill given as a keyword, by name or key, before stronger matches', async () => {
    const reports = skill('invoice-reports', 'Create invoice reports, tables and exports');
    const pdf = skill('pdf', 'Work with documents');
    const copy = skill('PDF', 'Work with documents, another copy', 'pdf--owner');
    const goal = 'create invoice reports, tables and exports';
    for (const keyword of ['pdf', ' PDF ', '/pdf', '@loadout:pdf', 'the pdf skill']) expect(await search([reports, pdf], repo(), goal, [keyword])).toEqual(['pdf', 'invoice-reports']);
    expect(await search([reports, pdf, copy], repo(), goal, ['pdf--owner'])).toEqual(['pdf--owner', 'invoice-reports']);
    const scoped = skill('@acme/pdf', 'Work with documents', 'acme-pdf');
    expect(await search([reports, scoped], repo(), goal, ['@acme/pdf'])).toEqual(['acme-pdf', 'invoice-reports']);
    // Also when it matches by itself, only less well.
    expect(await search([skill('invoice-reports', 'Create invoice reports'), skill('pdf', 'Read PDF files')], repo(), 'invoice reports', ['pdf'])).toEqual(['pdf', 'invoice-reports']);
    // A name that copies share means one of them. Nothing here is a name: a part of one, or a server.
    expect(await search([reports, pdf, copy], repo(), goal, ['pdf'])).toEqual(['pdf', 'invoice-reports']);
    expect(await search([reports, pdf], repo(), goal, ['pdf files', 'pdfs'])).toEqual(['invoice-reports']);
    expect(await search([reports, { ...pdf, disableModelInvocation: true }], repo(), goal, ['pdf', '/pdf'])).toEqual(['invoice-reports']);
  });

  it('returns at most five results, however many skills are named', async () => {
    const library = [TAX, ...Array.from({ length: 200 }, (_, i) => skill(`s${i}`, 'Something'))];
    const goal = `file tax forms ${library.slice(1).map((s) => `/${s.name}`).join(' ')}`;
    expect(await search(library, repo(), goal)).toEqual(['s0', 's1', 's2', 's3', 's4']);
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

  describe('with Jev', () => {
    const jev: Config = { ...config, router: 'jev' };
    /** Rates each skill by name: its expected fit, which is also its share. Everything else fits nothing. */
    const rating = (fit: Record<string, number>, need = 1) => vi.fn<SystemOneClient['ask']>(async (_, questions) => ({
      model: 'jev-test',
      usage: { input_tokens: 0, output_tokens: 0 },
      answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => {
        if (q.type === 'choice') return [id, { type: 'choice', choice: '', confidence: 0, probabilities: Object.fromEntries(Object.keys(q.criteria).map((k) => [k, fit[k] ?? 0])) }];
        const p = q.type === 'score' ? fit[(q.instructions as { skill: { name: string } }).skill.name] ?? 0 : 0;
        return [id, q.type === 'score' ? { type: 'score', score: 0, confidence: 0, probabilities: { 0: 1 - p, 3: p } } : { type: 'noul', noul: id === 'general_enough' ? 1 - need : need }];
      })) as never,
    }));
    const pdf = skill('pdf', 'Work with documents');

    it.each([['a mention', 'use /pdf for this', []], ['a keyword', 'make a document', ['pdf']]])('returns a skill named by %s at zero fit, after what fits', async (_, goal, keywords) => {
      const ask = rating({ 'tax-filing': 0.9 });
      const text = await findTools({ library: [pdf, ...LIBRARY], repo: repo(), config: jev, client: { ask } }, goal, keywords);
      expect(text).toContain('load_skill {"skill": "tax-filing"}');
      expect(text).toMatch(/- "tax-filing" \(fit 0\.90, best match\).*\n- "pdf" \(fit 0\.00, named\)/);
      // Jev is asked about the same request as before, label included.
      expect((ask.mock.calls[0]![0] as { request: string }).request).toBe(keywords.length ? `${goal}\nKeywords: pdf` : goal);
    });

    it('returns a named skill that Jev was not asked about, and in a goal it calls general work', async () => {
      const deps = { library: [TAX, pdf], repo: repo(), config: { ...jev, maxCandidates: 1 } };
      expect(await findTools({ ...deps, client: { ask: rating({}) } }, 'file tax forms', ['pdf'])).toContain('- "pdf" (not rated, named)');
      expect(await findTools({ ...deps, client: { ask: rating({}, 0) } }, 'rename a variable', ['pdf'])).toContain('"pdf"');
    });

    it('keeps a named skill among more fits than are shown, and picks the best rated copy', async () => {
      const fitting = Array.from({ length: 6 }, (_, i) => skill(`fit-${i}`, 'Something'));
      const copies = [skill('forms', 'Fill forms', 'forms-a'), skill('forms', 'Fill forms', 'forms-b')];
      const fit = { ...Object.fromEntries(fitting.map((s) => [s.name, 0.9])), 'forms (skill)': 0.2, pdf: 0.1 };
      const deps = { library: [...fitting, ...copies, pdf], repo: repo(), config: { ...jev, shortlist: 9 }, client: { ask: rating(fit) } };
      expect(keys(await findTools(deps, 'fill a document', ['pdf', 'forms']))).toEqual(['fit-0', 'fit-1', 'fit-2', 'forms-b', 'pdf']);
      const many = await findTools(deps, `fill ${fitting.map((f) => `/${f.name}`).join(' ')}`, ['pdf', 'forms']);
      expect(keys(many)).toEqual(['fit-0', 'fit-1', 'fit-2', 'fit-3', 'fit-4']);
    });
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
