/** bench/judge.ts with a manual-only skill in the library, and its two separate passes. Answers come from files, so no model runs. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judgeSweep } from '../bench/judge.js';
import { readJsonl } from '../bench/lib.js';

let home: string, labels: string, union: string;
const jsonl = (dir: string, name: string, rows: object[]) => writeFileSync(join(dir, name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const row = (id: string, loaded: string[] = []) => ({ id, category: 'fixture', request: `Request ${id}`, tier: 'medium', loaded: loaded.map((key) => ({ key, fit: 0.9 })), offered: [], shortlist: [], costUsd: 0, ms: 0 });
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'loadout-judge-'));
  for (const [name, extra] of [['alpha', ''], ['beta', ''], ['gamma', ''], ['by-hand', 'disable-model-invocation: true\n']]) {
    mkdirSync(join(home, 'library/skills', name!), { recursive: true });
    writeFileSync(join(home, 'library/skills', name!, 'SKILL.md'), `---\nname: ${name}\ndescription: About ${name}\n${extra}---\n`);
  }
  for (const name of ['labels', 'union']) mkdirSync(join(home, name));
  [labels, union] = [join(home, 'labels'), join(home, 'union')];
  vi.stubEnv('LOADOUT_HOME', home);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); rmSync(home, { recursive: true, force: true }); });

const judge = (dir: string, ...args: string[]) => judgeSweep([dir, '--backend', 'files', ...args]);
const prompts = (dir: string) => readdirSync(join(dir, 'batches')).filter((f) => f.endsWith('.prompt.md')).map((f) => readFileSync(join(dir, 'batches', f), 'utf8'));
const answer = (dir: string, results: object[], batch = '001') => writeFileSync(join(dir, 'batches', `${batch}.answer.json`), JSON.stringify({ results }));

describe('the blind pass', () => {
  it('leaves manual-only skills out of the catalog and refuses a label that rests on one', async () => {
    jsonl(labels, 'decisions.jsonl', [row('a'), row('b')]);
    await judge(labels, '--pass', 'blind');
    expect(prompts(labels)[0]).toContain('alpha: About alpha');
    expect(prompts(labels)[0]).not.toContain('by-hand');
    answer(labels, [{ id: 'a', need: 'helpful', useful: ['by-hand'], note: '' }, { id: 'b', need: 'helpful', useful: ['alpha', 'by-hand'], note: '' }]);
    await judge(labels, '--pass', 'blind');
    // Kept without the manual-only skill, or asked again when that was all it had.
    expect(readJsonl(join(labels, 'judge-blind.jsonl'))).toMatchObject([{ id: 'b', useful: ['alpha'] }]);
    answer(labels, [{ id: 'a', need: 'none', useful: [], note: '' }], '002');
    await judge(labels, '--pass', 'blind');
    expect(readJsonl(join(labels, 'judge-blind.jsonl'))).toMatchObject([{ id: 'b', useful: ['alpha'] }, { id: 'a', need: 'none' }]);
    expect(prompts(labels)).toHaveLength(2);
    expect(existsSync(join(labels, 'report.md'))).toBe(false);
  });
});

describe('the rating pass', () => {
  const rate = () => judge(union, '--blind-from', labels, '--pass', 'rate');
  beforeEach(() => {
    jsonl(labels, 'decisions.jsonl', [row('a'), row('b'), row('c')]);
    jsonl(labels, 'judge-blind.jsonl', [{ id: 'a', need: 'essential', useful: ['gamma', 'alpha'], note: 'NOTE-CANARY' }, { id: 'b', need: 'none', useful: [], note: '' }, { id: 'c', need: 'none', useful: [], note: '' }]);
    jsonl(union, 'decisions.jsonl', [{ ...row('a', ['alpha']), offered: [{ key: 'beta', fit: 0.8 }] }, row('b', ['beta']), row('c')]);
  });

  it('asks once for every skill shown or named, and does not say what the label was or where a skill came from', async () => {
    await rate();
    const [prompt] = prompts(union), asked = prompt!.slice(prompt!.indexOf('Rate every skill'), prompt!.indexOf('## JSON output schema'));
    expect([...asked.matchAll(/^ {2}- (\S+): About/gm)].map((m) => m[1])).toEqual(['beta', 'alpha', 'gamma', 'beta']);
    expect(asked).not.toMatch(/essential|blind|router|loaded by|offered|CANARY|\[c\]/i);
    answer(union, [{ id: 'a', loaded: ['alpha', 'beta', 'gamma'].map((key) => ({ key, rating: 'helpful' })), note: '' }, { id: 'b', loaded: [{ key: 'beta', rating: 'misleading' }], note: '' }]);
    await rate();
    expect(readJsonl(join(union, 'judge-verdicts.jsonl'))).toMatchObject([{ id: 'a', loaded: [{ key: 'alpha' }, { key: 'beta' }, { key: 'gamma' }] }, { id: 'b' }]);
    expect(existsSync(join(union, 'report.md'))).toBe(false);
    await rate();
    expect(prompts(union)).toHaveLength(1);
  });

  it('asks again once when a skill is left out', async () => {
    await rate();
    answer(union, [{ id: 'a', loaded: [{ key: 'alpha', rating: 'helpful' }], note: '' }, { id: 'b', loaded: [{ key: 'beta', rating: 'neutral' }], note: '' }]);
    await rate();
    expect(prompts(union)[1]).toMatch(/Retry: .*Rate each listed key exactly once/);
    expect(prompts(union)[1]).not.toContain('[b]');
  });

  it('refuses a skill without a description, a request without a label, and other uses', async () => {
    jsonl(union, 'decisions.jsonl', [row('a', ['by-hand'])]);
    await expect(rate()).rejects.toThrow(/not in this library.*by-hand/);
    jsonl(union, 'decisions.jsonl', [row('d')]);
    await expect(rate()).rejects.toThrow(/no blind answer for d/);
    await expect(judge(union, '--pass', 'rate')).rejects.toThrow(/--blind-from/);
    await expect(judge(union, '--pass', 'blind', '--blind-from', labels)).rejects.toThrow(/makes the labels itself/);
    await expect(judge(union, '--pass', 'rated')).rejects.toThrow(/--pass is/);
  });
});
