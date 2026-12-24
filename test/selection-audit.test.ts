import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { splitOf } from '../bench/lib.js';
import { selectionAudit } from '../bench/selection-audit.js';
import type { SweepRow } from '../bench/sweep.js';

const temps: string[] = [];
afterAll(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const ids = (split: 'dev' | 'test', n: number) => Array.from({ length: 500 }, (_, i) => `s-${i}`).filter((id) => splitOf(id) === split).slice(0, n);

interface Candidate { share: number; fit: Record<string, number>; specific?: number; wide?: number; source?: string }
const EXACT = { '3': 0.9, '2': 0.1 };
const PART = { '3': 0.3, '2': 0.6, '1': 0.1 }; // expected fit 0.73: loads only as the close winner

/** A stored row. `loaded` and `offered` are what the sweep would have recorded, written out by hand. */
const row = (id: string, candidates: Record<string, Candidate>, loaded: string[], over: { need?: [number, number]; offered?: string[]; inject?: string; category?: string } = {}): SweepRow => {
  const map = <T>(f: (c: Candidate) => T) => Object.fromEntries(Object.entries(candidates).map(([k, c]) => [k, f(c)]));
  const [procedure, general] = over.need ?? [0.9, 0.1];
  return {
    id, request: `Request ${id}`, category: over.category ?? 'fixture', tier: 'large', shortlist: [], ms: 1, costUsd: 0,
    loaded: loaded.map((key) => ({ key, fit: 0.9, ...(over.inject === key ? { inject: 'clear' } : {}) })),
    offered: (over.offered ?? []).map((key) => ({ key, fit: 0.8 })),
    raw: {
      model: 'fake', shortlist: Object.keys(candidates), sources: Object.fromEntries(Object.entries(candidates).map(([k, c]) => [k, c.source ?? `skill:${k}`])),
      wide: { pick: map((c) => c.wide ?? 0.1), need: { need_procedure: procedure, general_enough: general }, tier: {}, inputTokens: 1, ms: 1 },
      close: {
        pick: map((c) => c.share), fit: map((c) => c.fit), inputTokens: 1, ms: 1,
        specific: Object.fromEntries(Object.entries(candidates).flatMap(([k, c]) => (c.specific === undefined ? [] : [[k, c.specific]]))),
      },
    },
  };
};
const label = (id: string, need: 'none' | 'helpful' | 'essential', useful: string[] = []) => ({ id, need, useful, note: '' });
const verdict = (id: string, ratings: Record<string, string>) => ({ id, loaded: Object.entries(ratings).map(([key, rating]) => ({ key, rating })), missed_better: null, note: '' });

function write(runs: SweepRow[][], labels: unknown[], verdicts: unknown[] = []): [string, ...string[]] {
  return runs.map((rows, i) => {
    const dir = mkdtempSync(join(tmpdir(), 'loadout-selection-'));
    temps.push(dir);
    const jsonl = (file: string, items: unknown[]) => writeFileSync(join(dir, file), items.map((r) => JSON.stringify(r) + '\n').join(''));
    jsonl('decisions.jsonl', rows);
    if (!i) { jsonl('judge-blind.jsonl', labels); jsonl('judge-verdicts.jsonl', verdicts); }
    return dir;
  }) as [string, ...string[]];
}
const audit = (...input: Parameters<typeof write>) => {
  const [judged, ...others] = write(...input);
  return selectionAudit(judged, others);
};

describe('selection audit', () => {
  const [a, b, c, d, e] = ids('dev', 5) as [string, string, string, string, string];

  it('joins answers by option key and labels by library key, and reads dev only', () => {
    const [heldOut] = ids('test', 1) as [string];
    const report = audit(
      [[row(a, { 'pdf (acme/skills)': { share: 0.6, fit: EXACT, specific: 0.9, source: 'skill:pdf' } }, ['pdf']), { ...row(heldOut, {}, ['x']), raw: undefined }]],
      [label(a, 'helpful', ['pdf'])],
    );
    expect(report).toContain('1 dev requests');
    expect(report).toContain('| both | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 1 / 0 / 0 / 0 |');
    expect(report).toContain('| Loads removed | 0 of 1 |');
  });

  it('refuses a load without a specificity answer instead of removing it', () => {
    expect(() => audit([[row(a, { x: { share: 0.6, fit: EXACT } }, ['x'])]], [label(a, 'none')])).toThrow(/no specificity answer/);
  });

  it('refuses a replay that differs from the stored loads, offers or injection', () => {
    const x = { share: 0.85, fit: { '3': 0.96, '2': 0.04 }, specific: 0.9, wide: 0.6 };
    const labels = [label(a, 'none')];
    expect(audit([[row(a, { x }, ['x'], { inject: 'x' })]], labels)).toContain('Injected loads: 1');
    expect(() => audit([[row(a, { x }, ['x'])]], labels)).toThrow(/replay differs/);
    expect(() => audit([[row(a, { x }, [])]], labels)).toThrow(/replay differs/);
    expect(() => audit([[row(a, { x }, ['x'], { inject: 'x', offered: ['y'] })]], labels)).toThrow(/replay differs/);
  });

  it('leaves the need gate alone when the rule would drop the top candidate', () => {
    // need = (0.6 + 0.6 + 0.1) / 3 = 0.43: quiet. Scoring need on the next candidate (0.9) would load it.
    const candidates = { x: { share: 0.5, fit: EXACT, specific: 0.1 }, y: { share: 0.3, fit: EXACT, specific: 0.9 } };
    const report = audit([[row(a, candidates, [], { need: [0.6, 0.4] })]], [label(a, 'helpful', ['y'])]);
    expect(report).toContain('| Needed requests with a useful load | 0% (0/1, 0–79%) | 0% (0/1, 0–79%) |');
    expect(report).toContain('| gate quiet, useful skill shortlisted | 1 | 0 |');
  });

  it('applies the rule before the three-skill cap, so a fourth passing skill can move up', () => {
    const candidates = {
      w: { share: 0.3, fit: EXACT, specific: 0.2 }, x: { share: 0.25, fit: EXACT, specific: 0.9 },
      y: { share: 0.2, fit: EXACT, specific: 0.9 }, z: { share: 0.15, fit: EXACT, specific: 0.9 },
    };
    const report = audit([[row(a, candidates, ['w', 'x', 'y'], { offered: ['z'] })]], [label(a, 'helpful', ['z'])]);
    expect(report).toContain('| Needed requests with a useful load | 0% (0/1, 0–79%) | 100% (1/1, 21–100%) |');
  });

  it('keeps ratings apart, lets an adjudicated rating override the blind list, and signs each request once', () => {
    const generic = (key: string, over: Partial<Candidate> = {}) => ({ [key]: { share: 0.6, fit: PART, specific: 0.2, ...over } });
    const run = (needless: number) => [
      row(a, generic('g', { specific: needless }), ['g']), // none, neutral: benefit in the runs where it is removed
      row(b, generic('u'), ['u']), // none, but adjudicated helpful: harm, not benefit
      row(c, { ...generic('u'), n: { share: 0.3, fit: EXACT, specific: 0.9 } }, ['u', 'n']), // the last useful load goes although a neutral one stays
      row(d, { ...generic('u'), v: { share: 0.3, fit: EXACT, specific: 0.9 } }, ['u', 'v']), // essential, still covered by v
      row(e, generic('q'), ['q']), // needed, unrated load removed: unresolved
    ];
    const report = audit(
      [run(0.2), run(0.7)],
      [label(a, 'none'), label(b, 'none'), label(c, 'helpful', ['u', 'n']), label(d, 'essential', ['u', 'v']), label(e, 'helpful', ['other'])],
      [verdict(a, { g: 'neutral' }), verdict(b, { u: 'helpful' }), verdict(c, { u: 'helpful', n: 'neutral' })],
    );
    expect(report).toContain('| winner only | 10 | 6 | 2 | 0 | 2 | 4 | 0 | 3 / 1 / 0 / 1 |');
    expect(report).toContain('| exact only | 4 | 2 | 2 | 0 | 0 | 0 | 0 | 1 / 1 / 0 / 0 |');
    expect(report).toContain('Known-useful / all loads: 57% (8/14, 33–79%) with unrated counted not useful, 71% (10/14, 45–88%) counted useful.');
    expect(report).toContain(`| ${e} | helpful | q | unrated | winner only | 2/2 |`);
    expect(report).toContain(`With a load the judge later rated helpful: ${b}.`);
    expect(report).toContain('| Loads removed | 9 of 14 |');
    expect(report).toContain('| … by rating | 6 helpful, 1 neutral, 0 misleading, 2 unrated |');
    expect(report).toContain(`- Benefit: 1 request (${a} 1/2).`);
    expect(report).toContain(`- Harm: 2 requests (${b} 2/2, ${c} 2/2).`);
    expect(report).toContain('- Without the precedence of harm, on the blind need label alone: benefit 2, harm 1.');
    expect(report).toContain(`- Useful loads removed from essential requests: 2 (${d} u).`);
    expect(report).toContain('**NO-GO**');
  });

  it('says where a needed request lost its useful skill', () => {
    const x = { share: 0.6, fit: EXACT, specific: 0.9 };
    const useful = (id: string) => label(id, 'helpful', ['u']);
    const report = audit(
      [[
        row(a, { x, u: { share: 0.05, fit: { '3': 0.6, '2': 0.4 }, specific: 0.9 } }, ['x'], { offered: ['u'] }),
        row(b, { x, u: { share: 0.05, fit: { '2': 0.1, '1': 0.9 }, specific: 0.9 } }, ['x']),
        row(c, { x }, ['x']),
        row(d, { x: { ...x, specific: 0.4 } }, [], { need: [0.4, 0.6] }),
        row(e, { x }, ['x']),
      ]],
      [useful(a), useful(b), useful(c), useful(d), label(e, 'essential', ['x'])],
      [verdict(e, { x: 'neutral' })],
    );
    expect(report).toContain('| offered, not loaded | 1 | 0 |');
    expect(report).toContain('| shortlisted, below both load rules | 1 | 0 |');
    expect(report).toContain('| not shortlisted | 1 | 0 |');
    expect(report).toContain('| gate quiet, useful skill not shortlisted | 1 | 0 |');
    expect(report).toContain('| no useful skill left after adjudication | 0 | 1 |');
  });

  it('can reach GO: six needless loads removed, nothing useful lost', () => {
    const none = ids('dev', 7).slice(1), x = { share: 0.6, fit: EXACT, specific: 0.2 };
    const labels = [label(a, 'essential', ['u']), ...none.map((id) => label(id, 'none'))];
    const rows = (n: number) => [row(a, { u: { ...x, specific: 0.9 } }, ['u']), ...none.map((id, i) => row(id, { x: { ...x, specific: i < n ? 0.2 : 0.9 } }, ['x']))];
    const neutral = none.map((id) => verdict(id, { x: 'neutral' })); // unrated loads would earn nothing
    expect(audit([rows(6)], labels, neutral)).toContain('**GO** to a fresh blinded evaluation');
    expect(audit([rows(5)], labels, neutral)).toContain('**NO-GO**'); // 5 against 0: p = 0.063
  });

  it('never prints or writes a held credential that sits in a stored sweep', () => {
    const secret = 'FAKE-opaque-benchmark-key';
    const [dir] = write([[row(a, { [secret]: { share: 0.6, fit: EXACT, specific: 0.9 } }, [secret])]], [label(a, 'none')]);
    const out = mkdtempSync(join(tmpdir(), 'loadout-selection-out-'));
    temps.push(out);
    const run = (args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'bench/selection-audit.ts', ...args, dir], {
      cwd: join(import.meta.dirname, '..'), encoding: 'utf8', timeout: 20_000, env: { ...process.env, LOADOUT_HOME: out, TYPESAFE_API_KEY: secret },
    });
    const toFile = ['--out', join(out, 'report.md')];
    for (const args of [[], toFile]) {
      const result = run(args);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain('| none | <credential> | unrated |');
      expect(result.stdout + result.stderr).not.toContain(secret);
    }
    expect(readFileSync(join(out, 'report.md'), 'utf8')).toContain('<credential>');
    expect(readFileSync(join(out, 'report.md'), 'utf8')).not.toContain(secret);
    writeFileSync(join(out, 'unknown-writer.txt'), secret); // anything else in the results folder is still scanned
    expect(run(toFile)).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/UNUSABLE.*unknown-writer/) });
  });
});
