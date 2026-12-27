/** `promptRule` (C26): what it shows on stored Jev answers, and where the prompt hook then skips Jev's second request. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ratings, type Form } from '../bench/results/2026-12-26-c23-confirm/replay.js';
import { readJsonl } from '../bench/lib.js';
import { candidate, storedPolicy } from '../bench/need-audit.js';
import type { SweepRow } from '../bench/sweep.js';
import { DEFAULT_CONFIG, validateConfig, type Config } from '../src/config.js';
import { capabilityKey } from '../src/library.js';
import type { Question, SystemOneClient } from '../src/jev.js';
import { decide, NONE, noneShare, policyFrom, route, type Policy, type RouteInput } from '../src/route.js';
import { labelDecisions, readJournal, recordDecision, summary } from '../src/trial.js';
import type { Capability, RawRouting } from '../src/types.js';

const RESULTS = join(import.meta.dirname, '../bench/results');
const C23 = join(RESULTS, '2026-12-26-c23-confirm');
const promptRule = { none: 0.2, fit: 0.6 };
const P60: Policy = { ...storedPolicy, promptRule };
const replay = (raw: Omit<RawRouting, 'candidates'>, policy: Policy) => {
  const d = decide(raw, new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])])), policy);
  return [...d.selected, ...d.suggested].map((s) => ({ key: capabilityKey(s.capability), inject: s.inject }));
};

describe('on stored Jev answers', () => {
  // Rule, prompts that need a skill and are shown a useful one, prompts that need none and are shown one, skills shown, injected (helpful), wide answers that end it.
  it.each<[Form, string, string, Policy, number, number, number, number, number, number]>([
    ['short', '1.13.0', 'today', storedPolicy, 41, 105, 315, 18, 12, 247],
    ['short', '1.13.0', 'promptRule', P60, 42, 52, 162, 18, 12, 247],
    ['full', '1.13.0', 'today', storedPolicy, 22, 38, 131, 7, 7, 91],
    ['full', '1.13.0', 'promptRule', P60, 22, 17, 70, 7, 7, 91],
    ['short', '1.16.0', 'promptRule', P60, 39, 39, 135, 11, 10, 238],
    ['full', '1.16.0', 'promptRule', P60, 20, 15, 59, 4, 4, 83],
  ])('C23 %s %s, %s', (form, model, _name, policy, useful, needless, shown, injected, injectedHelpful, stops) => {
    const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C23, `judge-${form}/judge-blind.jsonl`)).map((b) => [b.id, b]));
    const rated = ratings(C23, form);
    const got = { needed: 0, none: 0, useful: 0, needless: 0, shown: 0, injected: 0, injectedHelpful: 0, stops: 0 };
    for (const { id, raw } of readJsonl<SweepRow>(join(C23, `${form}-${model}/decisions.jsonl`))) {
      const { need, useful: listed } = blind.get(id)!;
      const helpful = (key: string) => (rated.get(`${id} ${key}`) ?? (listed.includes(key) ? 'helpful' : '')) === 'helpful';
      const list = replay(raw!, policy);
      if (need === 'none') (got.none++, (got.needless += Number(list.length > 0)));
      else (got.needed++, (got.useful += Number(list.some((s) => helpful(s.key)))));
      got.shown += list.length;
      for (const s of list.filter((s) => s.inject)) (got.injected++, (got.injectedHelpful += Number(helpful(s.key))));
      got.stops += Number(noneShare(raw!.wide.pick) > promptRule.none);
    }
    const [needed, none] = form === 'short' ? [63, 297] : [30, 110];
    expect(got).toEqual({ needed, none, useful, needless, shown, injected, injectedHelpful, stops });
  });

  it.each([
    ['2026-10-16T18-14-42-popular+bm25+hybrid+loadout', { 1000: [102, 1], 5000: [102, 1], 20000: [101, 1] }],
    ['2026-10-16T18-24-39-popular+bm25+hybrid+loadout', { 1000: [104, 1], 5000: [102, 1], 20000: [99, 1] }],
  ])('synthetic tasks, test split, %s: the right skill shown, and a skill shown where none exists', (dir, expected) => {
    const got: Record<number, [number, number]> = {};
    for (const r of readJsonl<{ split: string; size: number; gold: string[]; raw?: RawRouting }>(join(RESULTS, dir, 'rows.jsonl'))) {
      if (r.split !== 'test' || !r.raw) continue;
      const shown = replay(r.raw, P60).map((s) => s.key), at = (got[r.size] ??= [0, 0]);
      if (r.gold.length) at[0] += Number(r.gold.every((g) => shown.includes(g)));
      else at[1] += Number(shown.length > 0);
    }
    expect(got).toEqual(expected);
  });
});

describe('decide()', () => {
  type Answer = { share: number; fit: number };
  const raw = (skills: Record<string, Answer>, o: { wideNone?: number; closeNone?: number; need?: number } = {}): RawRouting => ({
    model: 'fake', candidates: Object.keys(skills), shortlist: Object.keys(skills),
    wide: { pick: { ...Object.fromEntries(Object.keys(skills).map((k) => [k, 0.1])), ...(o.wideNone === undefined ? {} : { [NONE]: o.wideNone }) }, need: { need_procedure: o.need ?? 1, general_enough: 1 - (o.need ?? 1) }, tier: {}, inputTokens: 1, ms: 1 },
    close: {
      pick: { ...Object.fromEntries(Object.entries(skills).map(([k, s]) => [k, s.share])), ...(o.closeNone === undefined ? {} : { [NONE]: o.closeNone }) },
      fit: Object.fromEntries(Object.entries(skills).map(([k, s]) => [k, { '3': s.fit, '0': 1 - s.fit }])),
      specific: Object.fromEntries(Object.keys(skills).map((k) => [k, o.need ?? 1])), inputTokens: 1, ms: 1,
    },
  });
  const shown = (answers: RawRouting, change: Partial<Policy> = {}) => {
    const d = decide(answers, new Map(answers.shortlist.map((k) => [k, candidate(`skill:${k}`)])), { ...P60, ...change });
    return [...d.selected, ...d.suggested].map((s) => s.capability.name);
  };
  const four = { a: { share: 0.4, fit: 0.9 }, b: { share: 0.3, fit: 0.9 }, c: { share: 0.15, fit: 0.9 }, d: { share: 0.12, fit: 0.9 } };

  it('shows one list in close order, and keeps to the limits the user set', () => {
    expect(shown(raw(four))).toEqual(['a', 'b', 'c']);
    expect(shown(raw({ b: four.b, a: four.a }))).toEqual(['a', 'b']);
    expect(shown(raw(four), { maxSkills: 1 })).toEqual(['a']);
    expect(shown(raw(four), { minShare: 0.2 })).toEqual(['a', 'b']);
    expect(shown(raw(four, { need: 0.45 }))).toEqual([]);
    expect(shown(raw(four, { need: 0.45 }), { need: 0.4 })).toEqual(['a', 'b', 'c']);
  });

  it('compares each skill with "no skill needed", which counts as zero when Jev leaves it out', () => {
    expect(shown(raw(four, { closeNone: 0.15 }))).toEqual(['a', 'b']);
    expect(shown(raw(four, { wideNone: 0.2 }))).toEqual(['a', 'b', 'c']);
    expect(shown(raw(four, { wideNone: 0.21 }))).toEqual([]);
    expect(shown(raw({ a: { share: 0.4, fit: 0.6 }, b: { share: 0.3, fit: 0.59 } }))).toEqual(['a']);
  });

  it('is off by default, and applies to the prompt hook alone', () => {
    expect(policyFrom(DEFAULT_CONFIG, 'hook')).not.toHaveProperty('promptRule');
    const config = { ...DEFAULT_CONFIG, promptRule };
    expect(policyFrom(config, 'hook').promptRule).toEqual(promptRule);
    for (const surface of ['search', undefined] as const) expect(policyFrom(config, surface)).toEqual(policyFrom(DEFAULT_CONFIG));
  });
});

const cap = (name: string, extra: Partial<Capability> = {}): Capability =>
  ({ id: `skill:${name}`, kind: 'skill', name, description: `${name} writes Playwright login tests`, source: name, ...extra });
const library = [cap('alpha'), cap('beta'), cap('gamma')];

/** Jev gives `none` to "no skill needed" in both choices, and the rest to `best`. */
function jev(none: number, best = 'alpha') {
  const asked: string[] = [];
  const client: SystemOneClient = {
    async ask(_state, questions: Record<string, Question>) {
      asked.push(Object.keys(questions).some((k) => questions[k]!.type === 'score') ? 'close' : 'wide');
      const answers = Object.fromEntries(Object.entries(questions).map(([id, q]) => {
        if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? 0.1 : 0.9 }];
        if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } }];
        const options = Object.keys(q.criteria);
        const pick = options.find((k) => k === best) ?? options.find((k) => k !== NONE)!;
        return [id, { type: 'choice', choice: pick, confidence: 1, probabilities: options.includes(NONE) ? { [pick]: 1 - none, [NONE]: none } : { [pick]: 1 } }];
      }));
      return { model: 'jev-1.13.0', answers: answers as never, usage: { input_tokens: 1000, output_tokens: 0 } };
    },
  };
  return { client, asked };
}
const TASK = 'Write a Playwright test for the login page';
const config: Config = { ...DEFAULT_CONFIG, embeddings: false, promptRule };
const ask = async (none: number, o: Partial<RouteInput> & { best?: string } = {}) => {
  const { client, asked } = jev(none, o.best);
  const decision = await route({ task: TASK, repo: { name: 'web', files: [], dependencies: [], languages: {} }, library, config, client, surface: 'hook', ...o });
  return { decision, asked };
};

describe('the prompt hook', () => {
  it('asks once when the first answer already rules a skill out, and reports nothing as measured', async () => {
    const { decision, asked } = await ask(0.21);
    expect(asked).toEqual(['wide']);
    expect(decision).toMatchObject({ router: 'jev', quiet: true, selected: [], suggested: [], scored: [], stats: { inputTokens: 1000 } });
    expect(decision).not.toHaveProperty('need');
  });

  it('asks twice at the limit, and without the rule', async () => {
    const { decision, asked } = await ask(0.2);
    expect(asked).toEqual(['wide', 'close']);
    expect(decision.selected.map((s) => s.capability.name)).toEqual(['alpha']);
    expect((await ask(0.9, { config: { ...config, promptRule: undefined } })).asked).toEqual(['wide', 'close']);
  });

  it.each(['search', undefined] as const)('leaves surface %s as it is without the rule', async (surface) => {
    const [set, unset] = [await ask(0.9, { surface }), await ask(0.9, { surface, config: { ...config, promptRule: undefined } })];
    const timeless = (d: object) => JSON.parse(JSON.stringify(d, (k, v) => (/ms$/i.test(k) ? 0 : v)));
    expect(set.asked).toEqual(['wide', 'close']);
    expect(timeless(set.decision)).toEqual(timeless(unset.decision));
  });

  it('compares the copies of a skill the user names, whatever the first answer said', async () => {
    // Jev knows the second copy by its origin.
    const copies = [cap('beta', { id: 'skill:beta--one', source: 'beta--one' }), cap('beta', { id: 'skill:beta--two', source: 'beta--two', origin: 'two' })];
    const one = await ask(0.9, { task: `/beta ${TASK}` });
    expect(one.asked).toEqual(['wide', 'close']);
    expect(one.decision.selected).toMatchObject([{ capability: { name: 'beta' }, inject: 'mentioned' }]);
    for (const [best, key] of [['beta', 'beta--one'], ['beta (two)', 'beta--two']] as const) {
      const two = await ask(0.9, { task: `/beta ${TASK}`, library: [cap('alpha'), ...copies], best });
      expect(two.asked).toEqual(['wide', 'close']);
      expect(two.decision.selected.map((s) => capabilityKey(s.capability))).toEqual([key]);
    }
  });

  it('still loads a manual-only skill the user names', async () => {
    const { decision, asked } = await ask(0.9, { task: `/beta ${TASK}`, library: [cap('alpha'), cap('beta', { disableModelInvocation: true })] });
    expect(asked).toEqual(['wide', 'close']);
    expect(decision.selected).toMatchObject([{ capability: { name: 'beta' }, inject: 'mentioned' }]);
  });
});

describe('the trial journal', () => {
  const dirs: string[] = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('records a prompt ended by the first answer, without made-up scores, and has it labelled', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'loadout-prompt-rule-'));
    dirs.push(dir);
    vi.stubEnv('LOADOUT_HOME', dir);
    for (const none of [0.75, 0.1]) recordDecision({ session_id: 's', prompt_id: `p${none}`, prompt: TASK }, 'claude', 'shadow', { decision: (await ask(none)).decision, offered: [], injected: [], pointed: [] } as never, 5, false);
    const journal = readJournal();
    expect(journal.decisions).toMatchObject([{ none: 0.75, model: 'jev-1.13.0' }, { need: 0.9, top: expect.arrayContaining([{ skill: 'alpha', fit: 1 }]) }]);
    for (const key of ['need', 'top']) expect(journal.decisions[0]).not.toHaveProperty(key);
    expect(journal.decisions[1]).not.toHaveProperty('none');

    const input = new PassThrough(), output = new PassThrough();
    let printed = '';
    output.on('data', (chunk) => { printed += chunk; });
    input.end('u\nu\n');
    await labelDecisions(input, output, { ...journal, decisions: journal.decisions.slice(0, 1) }, 'shadow');
    expect(printed).toContain('closest:  not compared, because Jev gave "no skill needed" 0.75');
    expect(readJournal().labels).toMatchObject([{ decision: journal.decisions[0]!.id, label: 'not needed' }]);
    expect(summary(readJournal(), 'shadow')).toContain('1 not needed');
  });
});

it('refuses a rule that is not exactly two numbers from 0 to 1', () => {
  expect(validateConfig(config).promptRule).toEqual(promptRule);
  for (const bad of [null, true, 0.2, {}, { none: 0.2 }, { none: 0.2, fit: 2 }, { none: '0.2', fit: 0.6 }]) expect(() => validateConfig({ ...config, promptRule: bad } as never)).toThrow(/promptRule\.(none|fit)/);
  // `inject` has an `enabled`, so someone may try to turn the rule off that way.
  expect(() => validateConfig({ ...config, promptRule: { ...promptRule, enabled: false } } as never)).toThrow(/promptRule takes only/);
});
