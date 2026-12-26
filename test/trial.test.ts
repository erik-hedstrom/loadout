import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, loadConfig, type Config } from '../src/config.js';
import { HOOK_FAILURE_NOTE, NO_KEY_WARNING, promptContext, UNKNOWN_MODEL_WARNING, type Routed } from '../src/hook.js';
import type { SystemOneClient } from '../src/jev.js';
import { scanLibrary } from '../src/library.js';
import { createServer } from '../src/mcp.js';
import { appendLine } from '../src/safefs.js';
import { labelDecisions, readJournal, recordDecision, recordUse, summary, type Decision, type Journal, type Use } from '../src/trial.js';

const CLI = join(import.meta.dirname, '../src/cli.ts');
const PROMPT = 'Write a Playwright test for the login page PROMPT-CANARY';
const ENV_KEY = 'trial-key-canary';

const temps: string[] = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'loadout-trial-'));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A loadout home with two skills; `add` stores "webapp--acme" as the folder of a clashing skill named "webapp". */
function home(config: object = {}): string {
  const dir = temp();
  for (const [folder, name] of [['webapp--acme', 'webapp'], ['zeta', 'zeta']] as const) {
    mkdirSync(join(dir, 'library/skills', folder), { recursive: true });
    writeFileSync(join(dir, 'library/skills', folder, 'SKILL.md'), `---\nname: ${name}\ndescription: Playwright login tests DESCRIPTION-CANARY\n---\nBODY-CANARY`);
  }
  mkdirSync(join(dir, 'FOLDER-CANARY'));
  writeFileSync(join(dir, 'FOLDER-CANARY', 'FILE-CANARY.txt'), '');
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ embeddings: false, ...config }));
  return dir;
}

/** The real CLI with the network replaced: Jev prefers the first candidate, or needs no skill (`need: 0`). */
function cli(dir: string, args: string[], input: object | string, opts: { need?: number; preload?: string; env?: object } = {}) {
  const preload = join(temp(), 'preload.mjs');
  writeFileSync(preload, `
    globalThis.fetch = async (_url, init) => {
      const { questions } = JSON.parse(init.body);
      return Response.json({ model: 'jev-1.2.3', usage: { input_tokens: 1000, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => {
        if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? ${1 - (opts.need ?? 1)} : ${opts.need ?? 1} }];
        if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } }];
        const choice = Object.keys(q.criteria)[0];
        return [id, { type: 'choice', choice, confidence: 1, probabilities: { [choice]: 1 } }];
      })) });
    };
    ${opts.preload ?? ''}
  `);
  return spawnSync(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(preload).href, CLI, ...args], {
    encoding: 'utf8', timeout: 25_000, input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { ...process.env, LOADOUT_HOME: dir, TYPESAFE_API_KEY: ENV_KEY, TYPESAFE_BASE_URL: '', WSL_DISTRO_NAME: '', ...opts.env },
  });
}
let prompts = 0;
/** Each call is a prompt of its own, so it gets an id of its own, as the host does. */
const ask = (dir: string, input: object = {}, opts = {}) =>
  cli(dir, ['hook', 'claude'], { session_id: 'session-1', prompt_id: `prompt-${++prompts}`, prompt: PROMPT, cwd: join(dir, 'FOLDER-CANARY'), ...input }, opts);
const journalText = (dir: string) => readFileSync(join(dir, 'trial/journal.jsonl'), 'utf8');
const records = (dir: string) => journalText(dir).split('\n').filter(Boolean).map((l) => JSON.parse(l));

describe('trial hook', () => {
  it('records nothing and answers as before when off, the default', () => {
    expect(DEFAULT_CONFIG.trial).toBe('off');
    const dir = home();
    expect(ask(dir).stdout).toContain('additionalContext');
    expect(cli(dir, ['hook', 'claude'], { hook_event_name: 'PostToolUse', session_id: 's', tool_name: 'Skill', tool_input: { skill: 'zeta' } })).toMatchObject({ status: 0, stdout: '' });
    expect(existsSync(join(dir, 'trial'))).toBe(false);
  });

  it('shadow records what it would add, prints nothing and keeps no session state', () => {
    const dir = home({ trial: 'shadow' });
    expect(ask(dir)).toMatchObject({ status: 0, stdout: '', stderr: '' });
    expect(existsSync(join(dir, 'sessions/hook'))).toBe(false);
    expect(ask(dir)).toMatchObject({ status: 0, stdout: '' });
    const [first, second] = records(dir);
    expect(first).toEqual({
      type: 'decision', id: expect.stringMatching(/^[0-9a-f-]{36}$/), at: expect.stringMatching(/^\d{4}-.*Z$/), trial: 'shadow', host: 'claude',
      session: 'session-1', prompt: expect.stringMatching(/^prompt-\d+$/), outcome: 'surfaced', ms: expect.any(Number), need: 1,
      top: expect.arrayContaining([{ skill: 'webapp--acme', fit: 1 }]), offered: expect.any(Array), injected: expect.any(Array), pointed: [],
      model: 'jev-1.2.3', costUsd: expect.any(Number),
    });
    expect(first.offered.length).toBeGreaterThan(0);
    expect(first.costUsd).toBeGreaterThan(0);
    // Nothing was added the first time, so the same prompt is decided the same way again.
    expect({ ...second, id: 0, at: 0, ms: 0, prompt: 0 }).toEqual({ ...first, id: 0, at: 0, ms: 0, prompt: 0 });
  });

  it('live answers as when off, and records it', () => {
    const dir = home();
    const answer = ask(dir).stdout;
    expect(answer).toContain('additionalContext');
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ embeddings: false, trial: 'live' }));
    rmSync(join(dir, 'sessions'), { recursive: true });
    expect(ask(dir).stdout).toBe(answer);
    ask(dir);
    // Already offered in this session: quiet, because nothing was added.
    expect(records(dir).map((r) => [r.trial, r.outcome, r.offered.length > 0])).toEqual([['live', 'surfaced', true], ['live', 'quiet', false]]);
  });

  it('stores no prompt text, file name, skill text or key', () => {
    const dir = home({ trial: 'live' });
    ask(dir);
    ask(dir, { session_id: 'free text PROMPT-CANARY', prompt_id: { nested: 'PROMPT-CANARY' } });
    cli(dir, ['hook', 'claude'], { hook_event_name: 'PostToolUse', session_id: 's', tool_name: 'Skill', tool_input: { skill: 'FOLDER-CANARY/x:zeta', args: 'PROMPT-CANARY' }, tool_response: 'BODY-CANARY' });
    cli(dir, ['hook', 'claude'], { hook_event_name: 'PostToolUse', session_id: 's', tool_name: 'Skill', tool_input: { skill: 'some PROMPT-CANARY text' } });
    expect(journalText(dir)).not.toMatch(/canary/i);
    expect(records(dir)).toHaveLength(4);
    expect(records(dir)[1]).not.toHaveProperty('session');
    expect(records(dir).slice(2).map((r) => r.skill)).toEqual(['zeta', 'unknown']);
  });

  it('records quiet and keyword decisions, but no follow-up', () => {
    const quiet = home({ trial: 'shadow' });
    ask(quiet, { prompt: 'go on' });
    expect(existsSync(join(quiet, 'trial'))).toBe(false);
    ask(quiet, {}, { need: 0 });
    expect(records(quiet)).toMatchObject([{ outcome: 'quiet', need: 0, offered: [], injected: [] }]);
    const keyword = home({ trial: 'shadow' });
    ask(keyword, { prompt: '/zeta the login page' }, { env: { TYPESAFE_API_KEY: '' } });
    expect(records(keyword)).toMatchObject([{ outcome: 'keyword', named: true, injected: ['zeta'] }]);
    expect(records(keyword)[0]).not.toHaveProperty('top');
  });

  it.each([
    ['the key is missing', NO_KEY_WARNING, { env: { TYPESAFE_API_KEY: '' } }],
    ['TypeSafe rejects the model', UNKNOWN_MODEL_WARNING, { preload: 'globalThis.fetch = async () => Response.json({ detail: { message: "Unknown model: x" } }, { status: 400 });' }],
  ])('shadow tells the user, not the agent, once per session when %s', (_why, systemMessage, opts) => {
    const dir = home({ trial: 'shadow' });
    // Named, so live would inject it even without Jev.
    const run = () => ask(dir, { prompt: '/zeta the login page' }, opts).stdout;
    expect(JSON.parse(run())).toEqual({ systemMessage });
    expect(run()).toBe('');
    expect(records(dir).map((r) => r.outcome)).toEqual(['keyword', 'keyword']);
  });

  it.each([
    // The parse error quotes the file, which must not reach the journal.
    ['error', '', '{ERROR-CANARY'],
    ['deadline', 'const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 20_000 ? 1_500 : ms, ...a); globalThis.fetch = () => new Promise(() => {});', '{}'],
  ])('records one %s decision and still exits 0 without output', (outcome, preload, mcpJson) => {
    const dir = home({ trial: 'live' });
    writeFileSync(join(dir, 'library/mcp.json'), mcpJson);
    const run = ask(dir, {}, { preload });
    expect(run).toMatchObject({ status: 0, stdout: '' });
    expect(run.stderr).toContain(outcome === 'error' ? HOOK_FAILURE_NOTE : 'deadline reached');
    expect(records(dir)).toEqual([expect.objectContaining({ type: 'decision', outcome, session: 'session-1' })]);
    expect(journalText(dir)).not.toContain('CANARY');
  });

  it('gives the same answer when the journal cannot be written', () => {
    const dir = home({ trial: 'live' });
    mkdirSync(join(dir, 'trial/journal.jsonl'), { recursive: true });
    const run = ask(dir);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('additionalContext');
    expect(run.stderr).toBe('loadout: the trial journal could not be written\n');
  });
});

describe('opened skills', () => {
  const use = (tool_name: string, skill: unknown) => {
    const dir = home();
    vi.stubEnv('LOADOUT_HOME', dir);
    recordUse({ session_id: 's', tool_name, tool_input: { skill } }, 'claude', 'live', scanLibrary(join(dir, 'library')));
    return existsSync(join(dir, 'trial')) ? records(dir).map(({ skill, source, sameAs }) => ({ skill, source, sameAs })) : [];
  };

  it.each([
    // load_skill takes a key or a declared name; the journal always gets the key.
    ['mcp__plugin_loadout_loadout__load_skill', 'webapp--acme', { skill: 'webapp--acme', source: 'library' }],
    ['mcp__loadout__load_skill', 'loadout:webapp', { skill: 'webapp--acme', source: 'library' }],
    ['mcp__loadout__load_skill', 'Not a key', { skill: 'unknown', source: 'library' }],
    ['Skill', 'plugin:WebApp', { skill: 'WebApp', source: 'host', sameAs: ['webapp--acme'] }],
    ['Skill', 'apps/web:deploy', { skill: 'deploy', source: 'host' }],
    ['Skill', undefined, { skill: 'unknown', source: 'host' }],
  ])('%s %s', (tool, skill, expected) => {
    expect(use(tool, skill)).toEqual([expected]);
  });

  it('ignores other tools', () => {
    expect(use('Read', 'zeta')).toEqual([]);
    expect(use('mcp__other__load_skill', 'zeta')).toEqual([]);
  });

  it('gets its hook from `loadout trial hook`, with no install line beside it, and no plugin ships it', () => {
    const { stdout } = cli(home({ trial: 'shadow' }), ['trial', 'hook'], '');
    expect(stdout).toContain('Merge into .claude/settings.local.json in each trial repository, not into ~/.claude/settings.json');
    expect(stdout).not.toContain('install');
    expect(JSON.parse(stdout.slice(stdout.indexOf('\n{')))).toEqual({ hooks: { PostToolUse: [{
      matcher: 'Skill|mcp__plugin_loadout_loadout__load_skill|mcp__loadout__load_skill',
      hooks: [{ type: 'command', command: 'loadout hook claude', async: true }],
    }] } });
    for (const plugin of ['loadout', 'loadout-codex']) {
      expect(readFileSync(join(import.meta.dirname, '../plugins', plugin, 'hooks/hooks.json'), 'utf8')).not.toContain('PostToolUse');
    }
  });
});

describe('shadow outside the hook', () => {
  const connect = async (trial: Config['trial']) => {
    const { server } = createServer({ library: scanLibrary(join(home(), 'library')), config: { ...DEFAULT_CONFIG, trial } });
    const client = new Client({ name: 'trial-test', version: '1' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
  };

  it('the search server has no tools and no instructions', async () => {
    const shadow = await connect('shadow');
    expect(shadow.getServerCapabilities()).toEqual({});
    expect(shadow.getInstructions()).toBeUndefined();
    const live = await connect('live');
    expect((await live.listTools()).tools.map((t) => t.name)).toEqual(['find_tools', 'load_skill']);
    expect(live.getInstructions()).toContain('find_tools');
  });

  it('`loadout mcp` does not look for the key', () => {
    // Without a key, the live server says that it falls back to keywords.
    const start = (trial: string) => cli(home({ trial }), ['mcp'], '', { env: { TYPESAFE_API_KEY: '' } });
    expect(start('live').stderr).toContain('no TypeSafe API key found');
    expect(start('shadow')).toMatchObject({ status: 0, stderr: '' });
  });

  it.each(['claude', 'codex'])('the launcher refuses to start %s', (agent) => {
    const dir = home({ trial: 'shadow' });
    const run = cli(dir, [agent, '--dry-run', 'Write a test'], '');
    expect(run).toMatchObject({ status: 1, stdout: '' });
    expect(run.stderr).toContain('"trial": "shadow"');
    expect(existsSync(join(dir, 'sessions'))).toBe(false);
  });

  it('rejects an unknown setting instead of running live', () => {
    vi.stubEnv('LOADOUT_HOME', home({ trial: 'paused' }));
    expect(() => loadConfig()).toThrow('trial must be "off", "shadow" or "live"');
  });
});

describe('journal file', () => {
  const setup = () => {
    const dir = temp();
    vi.stubEnv('LOADOUT_HOME', dir);
    return { dir, trial: join(dir, 'trial'), file: join(dir, 'trial/journal.jsonl'), victim: join(temp(), 'victim') };
  };
  const append = (dir: string) => appendLine(join(dir, 'trial'), 'journal.jsonl', '{}');

  it('is private, appended to, and ignored by git', () => {
    const { dir, trial, file } = setup();
    for (const skill of ['a', 'b']) recordUse({ tool_name: 'Skill', tool_input: { skill } }, 'claude', 'live', []);
    expect(records(dir).map((r) => r.skill)).toEqual(['a', 'b']);
    expect(readdirSync(trial).sort()).toEqual(['.gitignore', 'journal.jsonl']);
    expect(readFileSync(join(trial, '.gitignore'), 'utf8')).toBe('*\n');
    if (process.platform !== 'win32') {
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(trial).mode & 0o777).toBe(0o700);
    }
  });

  it.skipIf(process.platform === 'win32')('makes a journal that others can read private again', () => {
    const { dir, file } = setup();
    append(dir);
    chmodSync(file, 0o644);
    append(dir);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('writes nothing through a linked folder, and reads nothing from one', () => {
    const { dir, trial } = setup();
    const outside = temp();
    writeFileSync(join(outside, 'journal.jsonl'), '{"type":"use"}');
    symlinkSync(outside, trial, 'junction');
    expect(() => append(dir)).toThrow('folder is a link');
    expect(readFileSync(join(outside, 'journal.jsonl'), 'utf8')).toBe('{"type":"use"}');
    expect(readdirSync(outside)).toEqual(['journal.jsonl']);
    expect(() => readJournal()).toThrow('the trial folder is a link');
  });

  it('writes nothing through a linked file', () => {
    const { dir, trial, file, victim } = setup();
    writeFileSync(victim, 'mine');
    mkdirSync(trial);
    linkSync(victim, file);
    expect(() => append(dir)).toThrow('not a plain file');
    expect(readFileSync(victim, 'utf8')).toBe('mine');
    rmSync(file);
    // A junction stands in for a file link, which Windows lets only some users create.
    if (process.platform === 'win32') symlinkSync(temp(), file, 'junction');
    else symlinkSync(victim, file);
    expect(() => append(dir)).toThrow('file is a link');
    expect(readFileSync(victim, 'utf8')).toBe('mine');
    rmSync(file);
    if (process.platform !== 'win32') {
      // Dangling: opening it would create the target.
      symlinkSync(join(dir, 'created'), file);
      expect(() => append(dir)).toThrow('file is a link');
      expect(existsSync(join(dir, 'created'))).toBe(false);
    }
  });

  it.skipIf(process.platform === 'win32')('does not wait on a FIFO', () => {
    const { dir, trial, file } = setup();
    mkdirSync(trial);
    execFileSync('mkfifo', [file]);
    // In a child, because a blocking open would hang this process past any timeout.
    const run = spawnSync(process.execPath, ['--import', 'tsx', '-e', `import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, '../src/safefs.ts')).href)}).then((m) => m.appendLine(${JSON.stringify(trial)}, 'journal.jsonl', '{}')).catch(() => process.exit(7))`], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, LOADOUT_HOME: dir }, timeout: 15_000 });
    expect(run.status).toBe(7);
  });

  it('keeps every line of hooks that write at the same time', async () => {
    const { dir } = setup();
    const url = pathToFileURL(join(import.meta.dirname, '../src/safefs.ts')).href;
    const script = `import(${JSON.stringify(url)}).then((m) => { for (let i = 0; i < 200; i++) m.appendLine(${JSON.stringify(join(dir, 'trial'))}, 'journal.jsonl', JSON.stringify({ type: 'use', skill: 'x'.repeat(500) })); })`;
    const codes = await Promise.all([1, 2, 3].map(() => new Promise((done) => {
      spawn(process.execPath, ['--import', 'tsx', '-e', script], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, LOADOUT_HOME: dir }, stdio: 'ignore' }).on('exit', done);
    })));
    expect(codes).toEqual([0, 0, 0]);
    expect(readJournal()).toMatchObject({ unreadable: 0, uses: { length: 600 } });
  });

  it('loses only the line that was cut short', () => {
    const { trial, file } = setup();
    mkdirSync(trial);
    writeFileSync(file, '\n{"type":"use","skill":"a"}\n{"type":"decis');
    appendLine(trial, 'journal.jsonl', '{"type":"use","skill":"b"}');
    const journal = readJournal();
    expect(journal.uses.map((u) => u.skill)).toEqual(['a', 'b']);
    expect(journal.unreadable).toBe(1);
  });
});

describe('summary and labels', () => {
  let n = 0;
  const decision = (d: Partial<Decision> = {}): Decision => ({
    type: 'decision', id: `d${++n}`, at: '2026-12-24T10:00:00.000Z', trial: 'shadow', host: 'claude', session: `s${n}`, outcome: 'quiet', ms: 100, need: 0.2, top: [{ skill: 'near', fit: 0.4 }], offered: [], injected: [], costUsd: 0.001, ...d,
  });
  const surfaced = (session: string, d: Partial<Decision> = {}) => decision({ session, outcome: 'surfaced', need: 0.9, offered: ['pdf'], ...d });
  const use = (session: string, u: Partial<Use> = {}): Use => ({ type: 'use', at: '2026-12-24T10:05:00.000Z', trial: 'shadow', host: 'claude', session, skill: 'pdf', source: 'host', sameAs: ['pdf'], ...u });
  const journal = (j: Partial<Journal>): Journal => ({ decisions: [], uses: [], labels: [], unreadable: 0, ...j });
  const row = (output: string, name: string) => output.split('\n').find((l) => l.trim().startsWith(name))?.trim();

  it('says that off still routes prompts and adds skills', () => {
    expect(summary(journal({}), 'off')).toMatch(/still routes prompts and adds skills.*disable the plugin[\s\S]*nothing recorded yet/);
    expect(summary(journal({}), 'shadow')).toContain('still routed');
  });

  it('counts opened skills by session and name, and leaves out what cannot be judged', () => {
    const output = summary(journal({
      decisions: [
        surfaced('a'), surfaced('b'), decision(), // judged: one opened, one not
        surfaced('c', { named: true }), // the user's own pick
        surfaced('d', { host: 'codex' }), // no use records there
        decision({ outcome: 'keyword', need: undefined }), decision({ outcome: 'deadline', need: undefined, costUsd: undefined, ms: 20_000 }),
        surfaced('e'), surfaced('e', { trial: 'live' }), // ran in both modes
      ],
      uses: [use('a'), use('b', { skill: 'other', sameAs: undefined }), use('b', { skill: 'other', sameAs: undefined }), use('e')],
    }), 'shadow');
    expect(row(output, 'decisions')).toBe('decisions             7: 4 surfaced, 1 quiet, 1 keyword, 0 error, 1 deadline');
    expect(row(output, 'left out')).toContain('1 more');
    expect(row(output, 'surfaced')).toContain('2 of 3 (67%)');
    expect(row(output, 'opened  ')).toContain('1 of 2 (50%)');
    expect(row(output, 'opened, not')).toContain('1, one per skill');
    expect(row(output, 'without a name')).toBeUndefined();
    // Sessions left out of the counts were paid for too.
    expect(row(output, 'cost')).toContain('$0.0070');
    expect(row(output, 'process time')).toBe('process time          median 100 ms, p95 20000 ms over 7');
    expect(row(output, 'server time')).toBeUndefined();
  });

  it('keeps the running server\'s times apart from those of a process, which include its start-up', () => {
    const output = summary(journal({ decisions: [decision({ ms: 1_500 }), decision({ ms: 600, server: true }), decision({ ms: 700, server: true })] }), 'shadow');
    expect([row(output, 'server time'), row(output, 'process time')]).toEqual(['server time           median 600 ms, p95 700 ms over 2', 'process time          median 1500 ms, p95 1500 ms over 1']);
  });

  it('says when the host stops naming the opened skills', () => {
    const d = surfaced('a');
    const output = summary(journal({ decisions: [d], uses: [use('a', { skill: 'unknown', sameAs: undefined })], labels: [{ type: 'label', at: '', decision: d.id, label: 'helped' }] }), 'shadow');
    expect(row(output, 'without a name')).toContain('1 opened skills');
    expect(row(output, 'opened')).toContain('not observed');
    expect(row(output, 'live could help')).toContain('not known');
  });

  it('counts a skill once per session in shadow, as live would list it', () => {
    const again = { at: '2026-12-24T11:00:00.000Z' };
    const [first, repeat, more] = [surfaced('a'), surfaced('a', again), surfaced('a', { ...again, offered: ['pdf', 'docx'] })];
    // Opened, but surfaced by the first decision only: the later one would have added docx, which stayed closed.
    // One the user named again is no repeat: live injects it every time.
    const output = summary(journal({ decisions: [repeat, first, more, surfaced('a', { ...again, named: true })], uses: [use('a')] }), 'shadow');
    expect(row(output, 'repeats')).toContain('1 surfaced only skills that had surfaced earlier');
    expect(row(output, 'surfaced')).toContain('2 of 2');
    expect(row(output, 'opened  ')).toContain('1 of 2');
  });

  it('does not call it a repeat when a listed skill is injected later, and says when live added one again', () => {
    const again = { at: '2026-12-24T11:00:00.000Z' };
    for (const trial of ['shadow', 'live'] as const) {
      const output = summary(journal({ decisions: [surfaced('a', { trial }), surfaced('a', { trial, ...again, offered: trial === 'live' ? [] : ['pdf'], injected: ['pdf'] })] }), trial);
      expect(row(output, 'repeats')).toBeUndefined();
      expect(row(output, 'surfaced')).toContain('2 of 2');
    }
    // After a compaction live adds a skill again: counted, and said.
    const compacted = summary(journal({ decisions: [surfaced('b', { trial: 'live' }), surfaced('b', { trial: 'live', ...again })], uses: [use('b', { trial: 'live' })] }), 'live');
    expect(row(compacted, 'surfaced')).toContain('2 of 2');
    expect(row(compacted, 'opened  ')).toContain('2 of 2');
    expect(row(compacted, 'repeats')).toMatch(/^repeats +1 .*added again, for example after a compaction/);
  });

  // Live points to the first and has room for the second, whose list shadow repeats.
  it.each([[11_000, 'pointed'], [8_500, 'injected']] as const)('counts a listed skill of %i characters when it becomes the clear winner, which live %s', async (size, live) => {
    const dir = temp();
    vi.stubEnv('LOADOUT_HOME', dir);
    for (const name of ['winner', 'other-a', 'other-b', 'other-c', 'other-d']) {
      mkdirSync(join(dir, 'library/skills', name), { recursive: true });
      writeFileSync(join(dir, 'library/skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${'d'.repeat(160)}\n---\n${'x'.repeat(size)}`);
    }
    // All five fit well enough to be listed; the winner is an exact fit only when asked for clearly.
    const client = (exact: number): SystemOneClient => ({
      ask: async (_state, questions) => ({
        model: 'jev-1.2.3', usage: { input_tokens: 1000, output_tokens: 0 },
        answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => {
          if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? 0 : 1 }];
          if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 2: 1 - exact, 3: exact } }];
          return [id, { type: 'choice', choice: 'winner', confidence: 1, probabilities: Object.fromEntries(Object.keys(q.criteria).map((k) => [k, k === 'winner' ? 0.9 : 0.02])) }];
        })) as never,
      }),
    });
    for (const trial of ['shadow', 'live'] as const) {
      for (const exact of [0.8, 1, 1]) {
        let routed: Routed | undefined;
        // Shadow runs without a session, as in src/cli.ts.
        await promptContext({ session_id: trial === 'live' ? trial : undefined, prompt: 'please sort this out now' }, {
          library: scanLibrary(join(dir, 'library')), config: { ...DEFAULT_CONFIG, embeddings: false }, client: client(exact), stateDir: join(dir, 'sessions'), onRouted: (r) => { routed = r; },
        });
        recordDecision({ session_id: trial }, 'claude', trial, routed!, 0, false);
      }
    }
    const recorded = readJournal();
    const none = { offered: [], injected: [], pointed: [] };
    const all = expect.objectContaining({ length: 5 });
    expect(recorded.decisions.map(({ offered, injected, pointed }) => ({ offered, injected, pointed }))).toEqual([
      { ...none, offered: all }, { ...none, offered: all, pointed: ['winner'] }, { ...none, offered: all, pointed: ['winner'] },
      { ...none, offered: all }, { ...none, offered: live === 'pointed' ? ['winner'] : [], [live]: ['winner'] }, none,
    ]);
    const [shadow, lived] = summary(recorded, 'live').split('\nlive,') as [string, string];
    // Only the third prompt adds nothing in live.
    expect(row(shadow, 'repeats')).toContain('1 surfaced only');
    expect(row(shadow, 'surfaced')).toContain('2 of 2');
    expect(row(lived, 'repeats')).toBeUndefined();
    expect(row(lived, 'surfaced')).toContain('2 of 3');
  });

  it('counts an opened skill whose own name could not be stored when its library match is known', () => {
    const output = summary(journal({ decisions: [surfaced('a')], uses: [use('a', { skill: 'unknown' })] }), 'shadow');
    expect(row(output, 'opened  ')).toContain('1 of 1');
    expect(row(output, 'without a name')).toBeUndefined();
  });

  it('ignores skills opened in sessions without a decision, where the plugin was off', () => {
    const output = summary(journal({ decisions: [surfaced('a')], uses: [use('a'), use('paused', { sameAs: undefined }), use('paused2', { sameAs: undefined })] }), 'shadow');
    expect(row(output, 'opened, not')).toContain('0, one per skill');
  });

  it('names the Jev version, and warns when there were several', () => {
    const of = (...models: string[]) => row(summary(journal({ decisions: models.map((model) => decision({ model })) }), 'shadow'), 'model');
    expect(of('jev-1.13.0', 'jev-1.13.0')).toBe('model                 jev-1.13.0');
    expect(of('jev-1.13.0', 'jev-1.16.0')).toContain('jev-1.13.0, jev-1.16.0. MIXED');
  });

  it('does not report unopened skills when no use was ever recorded', () => {
    const d = surfaced('a');
    const output = summary(journal({ decisions: [d], labels: [{ type: 'label', at: '', decision: d.id, label: 'helped' }] }), 'shadow');
    expect(row(output, 'opened')).toContain('not observed');
    expect(row(output, 'live could help')).toContain('not known');
  });

  it('separates the misses live could fix from those of the router', () => {
    const [a, b, c, d] = [surfaced('a'), surfaced('b'), decision(), decision()];
    const label = (of: Decision, label: 'helped' | 'missed' | 'left out') => ({ type: 'label' as const, at: '', decision: of.id, label });
    const output = summary(journal({ decisions: [a, b, c, d], uses: [use('a')], labels: [label(a, 'helped'), label(b, 'helped'), label(c, 'missed'), label(d, 'left out')] }), 'shadow');
    expect(row(output, 'live could help')).toContain('1 of 3 (33%)');
    expect(row(output, 'router missed')).toContain('1 of 3 (33%)');
  });

  it('credits loadout in live only with load_skill after it surfaced the skill', () => {
    const live = (s: string) => surfaced(s, { trial: 'live' });
    const loaded = (s: string, at: string) => use(s, { trial: 'live', source: 'library', sameAs: undefined, at });
    const output = summary(journal({
      decisions: [live('a'), live('b'), live('c')],
      uses: [loaded('a', '2026-12-24T10:01:00.000Z'), loaded('b', '2026-12-24T09:00:00.000Z'), use('c', { trial: 'live' })],
    }), 'live');
    expect(row(output, 'opened ')).toContain('3 of 3');
    expect(row(output, 'through loadout')).toContain('1 with load_skill');
  });

  it('draws unlabelled decisions, quiet ones included, and stores each answer', async () => {
    const dir = temp();
    vi.stubEnv('LOADOUT_HOME', dir);
    const [a, b, done, named] = [surfaced('sess-a', { offered: ['p\u001b[31mdf', 'old'] }), decision({ session: 'sess-b' }), surfaced('sess-c'), surfaced('sess-d', { named: true })];
    const input = new PassThrough(), output = new PassThrough();
    input.end('?\nm\nn\n');
    const shown = text(output);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    await labelDecisions(input, output, journal({ decisions: [a, b, done, named, surfaced('sess-a', { offered: ['old'], named: true, at: '2026-12-24T09:00:00.000Z' })], uses: [use('sess-a')], labels: [{ type: 'label', at: '', decision: done.id, label: 'helped' }] }), 'shadow');
    output.end();
    expect(readJournal().labels.map((l) => [l.decision, l.label])).toEqual([[b.id, 'missed'], [a.id, 'noise']]);
    const printed = await shown;
    expect(printed).toMatch(/session sess-b {2}\[1 labelled, 2 left\]\n {2}surfaced: nothing\n {2}closest: {2}near \(fit 0\.4\); need 0\.20/);
    expect(printed).toContain('pdf (host, ');
    expect(printed).toMatch(/surfaced: p\[31mdf\n {2}surfaced earlier in the session: old\n/);
    expect(printed).not.toContain('\u001b');
    expect(printed).not.toMatch(/sess-[cd]/);
  });

  it('stops at the end of input without storing an answer', async () => {
    const dir = temp();
    vi.stubEnv('LOADOUT_HOME', dir);
    const input = new PassThrough();
    input.end('');
    await labelDecisions(input, new PassThrough(), journal({ decisions: [decision()] }), 'shadow');
    expect(existsSync(join(dir, 'trial'))).toBe(false);
  });

  it('the commands read the journal without changing it', () => {
    const dir = home({ trial: 'shadow' });
    ask(dir);
    const before = journalText(dir);
    const run = cli(dir, ['trial'], '');
    expect(run).toMatchObject({ status: 0, stderr: '' });
    expect(run.stdout).toMatch(/trial: shadow[\s\S]*decisions +1: 1 surfaced/);
    expect(cli(dir, ['trial', 'label'], 'x\n').stdout).toContain('all labelled');
    expect(journalText(dir).startsWith(before)).toBe(true);
    expect(records(dir).at(-1)).toMatchObject({ type: 'label', label: 'left out' });
    expect(cli(dir, ['trial', 'delete'], '')).toMatchObject({ status: 1, stderr: 'loadout: usage: loadout trial [label|hook]\n' });
  });
});
