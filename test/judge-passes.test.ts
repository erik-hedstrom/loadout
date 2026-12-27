/** bench/judge.ts with a manual-only skill and an MCP server in the library, and its two separate passes. Answers come from files, so no model runs. */
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judgeSweep } from '../bench/judge.js';
import { catalogHash, readJsonl } from '../bench/lib.js';
import { scanLibrary } from '../src/library.js';

vi.mock('node:child_process', async (original) => ({ ...(await original<typeof import('node:child_process')>()), spawn: vi.fn() }));

let home: string, labels: string, union: string;
const jsonl = (dir: string, name: string, rows: object[]) => writeFileSync(join(dir, name), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const row = (id: string, loaded: string[] = []) => ({ id, category: 'fixture', request: `Request ${id}`, tier: 'medium', loaded: loaded.map((key) => ({ key, fit: 0.9 })), offered: [], shortlist: [], costUsd: 0, ms: 0 });
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'loadout-judge-'));
  for (const [name, extra] of [['alpha', ''], ['beta', ''], ['gamma', ''], ['by-hand', 'disable-model-invocation: true\n']]) {
    mkdirSync(join(home, 'library/skills', name!), { recursive: true });
    writeFileSync(join(home, 'library/skills', name!, 'SKILL.md'), `---\nname: ${name}\ndescription: About ${name}\n${extra}---\n`);
  }
  writeFileSync(join(home, 'library/mcp.json'), JSON.stringify({ mcpServers: { server: { command: 'none', description: 'About server' } } }));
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
  it('leaves manual-only skills and MCP servers out of the catalog and refuses a label that rests on one', async () => {
    jsonl(labels, 'decisions.jsonl', [row('a'), row('b')]);
    await judge(labels, '--pass', 'blind');
    expect(prompts(labels)[0]).toContain('alpha: About alpha');
    expect(prompts(labels)[0]).not.toMatch(/by-hand|mcp:server/);
    answer(labels, [{ id: 'a', need: 'helpful', useful: ['by-hand', 'mcp:server'], note: '' }, { id: 'b', need: 'helpful', useful: ['alpha', 'by-hand'], note: '' }]);
    await judge(labels, '--pass', 'blind');
    // Kept without the manual-only skill, or asked again when that was all it had.
    expect(readJsonl(join(labels, 'judge-blind.jsonl'))).toMatchObject([{ id: 'b', useful: ['alpha'] }]);
    answer(labels, [{ id: 'a', need: 'none', useful: [], note: '' }], '002');
    await judge(labels, '--pass', 'blind');
    expect(readJsonl(join(labels, 'judge-blind.jsonl'))).toMatchObject([{ id: 'b', useful: ['alpha'] }, { id: 'a', need: 'none' }]);
    expect(prompts(labels)).toHaveLength(2);
    expect(existsSync(join(labels, 'report.md'))).toBe(false);
  });

  it('counts every Claude call, also without a usable answer, and fails at its cap', async () => {
    jsonl(labels, 'decisions.jsonl', [row('a')]);
    vi.stubEnv('PATH', home);
    const replies: (object | undefined)[] = [{ need: 'maybe' }, undefined, { need: 'none', useful: [], note: '' }];
    vi.mocked(spawn).mockImplementation(() => {
      const stdin = new PassThrough().resume(), stdout = new PassThrough(), child = Object.assign(new EventEmitter(), { stdin, stdout, kill: () => true }), reply = replies.shift();
      stdin.on('finish', () => {
        if (reply) stdout.emit('data', Buffer.from(JSON.stringify({ structured_output: { results: [{ id: 'a', ...reply }] }, total_cost_usd: 3, duration_ms: 1 })));
        queueMicrotask(() => child.emit('close', 0));
      });
      return child as unknown as ChildProcess;
    });
    const start = (cap: string) => judgeSweep([labels, '--pass', 'blind', '--max-usd', cap]);
    await expect(start('4')).rejects.toThrow();
    await expect(start('4')).rejects.toThrow(/response unavailable/);
    // $3 for the answer that did not fit, and $1 for the call that never said what it cost.
    await expect(start('4')).rejects.toThrow(/stopped at the cap, not finished: \$4\.00/);
    expect(spawn).toHaveBeenCalledTimes(2);
    await start('4.01');
    expect(readJsonl(join(labels, 'judge-blind.jsonl'))).toMatchObject([{ id: 'a', need: 'none' }]);
    await expect(start('ten')).rejects.toThrow(/above 0/);
  });
});

describe('the rating pass', () => {
  const rate = () => judge(union, '--blind-from', labels, '--pass', 'rate');
  beforeEach(() => {
    const judge = { catalog: catalogHash(scanLibrary(join(home, 'library')).filter((c) => c.kind === 'skill')) };
    jsonl(labels, 'decisions.jsonl', [row('a'), row('b'), row('c')]);
    jsonl(labels, 'judge-blind.jsonl', [{ id: 'a', need: 'essential', useful: ['gamma', 'alpha'], note: 'NOTE-CANARY', judge }, { id: 'b', need: 'none', useful: [], note: '', judge }, { id: 'c', need: 'none', useful: [], note: '', judge }]);
    jsonl(union, 'decisions.jsonl', [{ ...row('a', ['alpha']), offered: [{ key: 'beta', fit: 0.8 }] }, row('b', ['beta']), row('c')]);
  });

  it('asks once for every skill shown or named, and does not say what the label was or where a skill came from', async () => {
    await rate();
    const [prompt] = prompts(union), asked = prompt!.slice(prompt!.indexOf('Rate every skill'), prompt!.indexOf('## JSON output schema'));
    expect([...asked.matchAll(/^ {2}- (\S+): About/gm)].map((m) => m[1])).toEqual(['beta', 'alpha', 'gamma', 'beta']);
    expect(asked).not.toMatch(/essential|blind|router|loaded by|offered|CANARY|\[c\]/i);
    answer(union, [{ id: 'a', loaded: ['alpha', 'beta', 'gamma'].map((key) => ({ key, rating: 'helpful' })), note: '' }, { id: 'b', loaded: [{ key: 'beta', rating: 'misleading' }], note: '' }]);
    await rate();
    expect(readJsonl(join(union, 'judge-verdicts.jsonl'))).toMatchObject([{ id: 'a', loaded: [{ key: 'beta' }, { key: 'alpha' }, { key: 'gamma' }] }, { id: 'b' }]);
    expect(existsSync(join(union, 'report.md'))).toBe(false);
    await rate();
    expect(prompts(union)).toHaveLength(1);
  });

  it('keeps the first rating and asks once more, only for what was left out or rated twice', async () => {
    const rating = (key: string, rating: string) => ({ key, rating });
    const stored = () => readJsonl<{ id: string; loaded: object[] }>(join(union, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]);
    await rate();
    answer(union, [{ id: 'a', loaded: [rating('alpha', 'helpful'), rating('gamma', 'helpful'), rating('gamma', 'misleading')], note: '' }, { id: 'b', loaded: [rating('beta', 'neutral')], note: '' }]);
    await rate();
    // Stored before the second answer is there.
    expect(stored()).toEqual([['a', [rating('alpha', 'helpful')]], ['b', [rating('beta', 'neutral')]]]);
    const again = prompts(union)[1]!.slice(prompts(union)[1]!.indexOf('Rate every skill'));
    expect(again).toMatch(/Retry: .*Rate each listed key exactly once/);
    expect([...again.matchAll(/^ {2}- (\S+): About/gm)].map((m) => m[1]).sort()).toEqual(['beta', 'gamma']);
    expect(again).not.toContain('[b]');
    // The second answer turns the first one round and leaves gamma out again.
    answer(union, [{ id: 'a', loaded: [rating('alpha', 'misleading'), rating('beta', 'neutral')], note: '' }], '002');
    await rate();
    await rate();
    expect(stored().slice(2)).toEqual([['a', [rating('beta', 'neutral')]]]);
    expect(prompts(union)).toHaveLength(2);
  });

  it('refuses labels made with another library', async () => {
    writeFileSync(join(home, 'library/skills/alpha/SKILL.md'), '---\nname: alpha\ndescription: About alpha\n---\nNew instructions\n');
    await expect(rate()).rejects.toThrow(/labels were made with another library/);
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
