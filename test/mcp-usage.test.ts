import { spawnSync } from 'node:child_process';
import fs, { closeSync, linkSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { formatMcpUsage, mcpUsage } from '../src/mcp-usage.js';

// Stands in for prompts, outputs, arguments, instructions, descriptions and paths: none may reach the report.
const MARKER = 'PRIVATE-MARKER';

let home: string;
let project: string;
let transcripts: string;
const folderOf = (cwd: string) => join(home, 'claude-custom', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'loadout-usage-')));
  project = join(home, 'my.repo');
  mkdirSync(project);
  transcripts = folderOf(project);
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, 'claude-custom'));
  vi.stubEnv('LOADOUT_HOME', join(home, '.loadout'));
});
afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

function write(path: string, ...records: (object | string)[]) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, records.map((r) => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`).join(''));
}
const base = (day: string) => ({ timestamp: `2026-12-${day}T10:00:00.000Z`, cwd: `/${MARKER}`, gitBranch: MARKER });
const call = (id: string, name: string, day = '01', message = 'msg') => ({
  type: 'assistant', ...base(day), message: { id: message, content: [{ type: 'text', text: MARKER }, { type: 'tool_use', id, name, input: { path: MARKER } }] },
});
const attachment = (value: object, day = '01') => ({ type: 'attachment', ...base(day), attachment: value, rendered: [{ content: MARKER }] });
const instructions = (blocks: Record<string, string>, day?: string) =>
  attachment({ type: 'mcp_instructions_delta', addedNames: Object.keys(blocks), addedBlocks: Object.values(blocks), removedNames: [] }, day);
const deferred = (lines: string[], extra: object = {}) =>
  attachment({ type: 'deferred_tools_delta', addedNames: lines.map((l) => l.split(':')[0]), addedLines: lines, removedNames: [], ...extra });
const request = (...tools: object[]) => ({ type: 'api-request-shape', ...base('01'), shape: { system: [{ type: 'text', text: MARKER }], tools } });
const user = { type: 'user', ...base('01'), message: { content: MARKER }, toolUseResult: { stdout: MARKER } };
const all = (report: ReturnType<typeof mcpUsage>) => [...report.called, ...report.neverCalled, ...report.notKnown];
const server = (name: string) => all(mcpUsage(project)).find((s) => s.name === name);
const tokens = (characters: number) => [Math.round(characters / 4), Math.round(characters / 2.7)];
const command = (...args: string[]) => ['--import', import.meta.resolve('tsx'), resolve('src/cli.ts'), 'audit', ...args];
const cli = (...args: string[]) => spawnSync(process.execPath, command(...args), { cwd: project, env: process.env, encoding: 'utf8' });

it('counts sessions, calls and text per server, without any transcript text in the report', () => {
  const upfront = { name: 'mcp__docs__read', description: MARKER };
  write(join(transcripts, 'one.jsonl'),
    instructions({ 'claude.ai Mail': MARKER.repeat(2), docs: MARKER }),
    deferred(['Bash', 'mcp__claude_ai_Mail__send', `mcp__docs__find: ${MARKER}`]),
    request(upfront, { name: 'mcp__docs__late', description: MARKER, defer_loading: true }, { name: 'Read', description: MARKER }),
    user, call('t1', 'mcp__docs__read', '03'), call('t2', 'Bash'), call('t3', 'mcp__docs__find'));
  write(join(transcripts, 'one', 'subagents', 'workflows', 'agent-a.jsonl'), deferred(['mcp__docs__only_here']), call('t4', 'mcp__docs__read', '05'));
  write(join(transcripts, 'one', 'tool-results', 'saved.jsonl'), call('t5', 'mcp__docs__read'));
  write(join(transcripts, 'two.jsonl'), instructions({ 'claude.ai Mail': '' }), user, call('t6', 'Bash', '02'));
  write(join(folderOf(join(home, 'other')), 'three.jsonl'), call('t7', 'mcp__elsewhere__go'));

  const report = mcpUsage(project);
  expect(report).toMatchObject({ scope: 'this project', sessions: 2, sessionsShowingServers: 2, completeSessions: 2, from: '2026-12-01', to: '2026-12-05', files: { read: 3, skipped: 0 }, lines: { read: 12, otherTypes: 2, skipped: 0 } });
  const names = 'mcp__claude_ai_Mail__send'.length + 1;
  const docs = MARKER.length + `mcp__docs__find: ${MARKER}`.length + 1 + JSON.stringify(upfront).length;
  const mail = names + MARKER.length * 2;
  const expected = {
    called: [{ name: 'docs', connected: 1, connectedComplete: 1, called: 1, calls: 3, subagentCalls: 1, characters: docs, estimatedTokens: tokens(docs) }],
    neverCalled: [{ name: 'claude_ai_Mail', connected: 2, connectedComplete: 2, called: 0, calls: 0, subagentCalls: 0, characters: mail, estimatedTokens: tokens(mail) }],
    notKnown: [],
  };
  expect(report).toMatchObject(expected);

  const before = readdirSync(home, { recursive: true });
  const run = (...args: string[]) => {
    const result = cli('--usage', ...args);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toContain(MARKER);
    expect(result.stdout).not.toContain('repo');
    return result.stdout;
  };
  const text = run();
  expect(text).toMatch(/Called:\n.*\n {2}docs +1 +1 +3 +1 /);
  expect(text).toMatch(/never called, largest first:\n.*\n {2}claude_ai_Mail +2 +2 /);
  expect(text).toContain('deniedMcpServers');
  expect(text).not.toContain('elsewhere');
  expect(run('--all')).toMatch(/all projects: 3 sessions[\s\S]*\n {2}elsewhere +not shown +1 +1 +0 +not shown\n/);
  expect(JSON.parse(run('--json'))).toEqual({ ...report, ...expected });
  expect(JSON.parse(run('--all', '--json'))).toMatchObject({ scope: 'all projects', sessions: 3, called: [{ name: 'docs' }, { name: 'elsewhere', connected: 0, called: 1, calls: 1 }] });
  expect(readdirSync(home, { recursive: true })).toEqual(before);
}, 60_000);

it('counts a copied call once, in the session it was made in', () => {
  const made = { ...call('t1', 'mcp__docs__read'), sessionId: 'original' };
  write(join(transcripts, 'original.jsonl'), instructions({ docs: 'abcd' }), made);
  // Read before the original, and incomplete.
  write(join(transcripts, 'branch.jsonl'), instructions({ docs: 'abcd' }), made, { ...call('t1', 'mcp__other__read'), sessionId: 'branch' });
  write(join(transcripts, 'original', 'subagents', 'agent-a.jsonl'), made);
  expect(mcpUsage(project).sessions).toBe(2);
  expect(server('docs')).toMatchObject({ connected: 2, called: 1, calls: 1, characters: 4 });
  // The same id with another tool is another call.
  expect(server('other')).toMatchObject({ called: 1, calls: 1 });
  // The copy was read first, as a subagent's; the original is the main session's.
  write(join(transcripts, 'branch', 'subagents', 'agent-a.jsonl'), { ...call('t2', 'mcp__late__read'), sessionId: 'original' });
  write(join(transcripts, 'original.jsonl'), { ...call('t2', 'mcp__late__read'), sessionId: 'original' });
  expect(server('late')).toMatchObject({ called: 1, calls: 1, subagentCalls: 0 });
  // The same id and tool in another answer is another call.
  write(join(folderOf(join(home, 'other')), 'original.jsonl'), { ...call('t2', 'mcp__late__read', '01', 'another'), sessionId: 'original' });
  expect(all(mcpUsage(project, true)).find((s) => s.name === 'late')).toMatchObject({ called: 2, calls: 2 });
});

it.each([['claude.ai Notion (beta)', 'claude_ai_Notion_beta'], ['claude.ai A & B', 'claude_ai_A_B'], ['plugin:docs:docs', 'plugin_docs_docs']])('knows that %s is the server of its tools', (display, name) => {
  write(join(transcripts, 'one.jsonl'), instructions({ [display]: 'abcd' }), call('t1', `mcp__${name}__read`));
  expect(mcpUsage(project)).toMatchObject({ called: [{ name, connected: 1, calls: 1, characters: 4 }], neverCalled: [], notKnown: [] });
});

it('sizes a server by the first record of each kind that names it', () => {
  const definition = (name: string) => ({ name, description: MARKER });
  const surfaced = (name: string) => ({ surfacedDefinitions: [{ name, definition: definition(name) }] });
  const length = (name: string) => name.length + 1 + JSON.stringify(definition(name)).length;
  write(join(transcripts, 'one.jsonl'),
    instructions({ docs: 'abcd' }), deferred(['mcp__docs__a'], surfaced('mcp__docs__a')),
    request(definition('mcp__upfront__a'), { ...definition('mcp__docs__a'), defer_loading: true }),
    call('t1', 'mcp__docs__a'),
    // After the first answer: a server that connects late, docs again, and definitions that tool search loaded.
    instructions({ docs: 'abcdef', late: 'abcde' }, '09'), deferred(['mcp__docs__a', 'mcp__docs__b', 'mcp__late__a'], surfaced('mcp__docs__b')),
    request(definition('mcp__upfront__a'), definition('mcp__upfront__b'), definition('mcp__docs__a')),
    deferred([], { addedNames: ['mcp__docs__a', 'mcp__back__b'], readdedNames: ['mcp__docs__a', 'mcp__back__b'] }), call('t2', 'mcp__docs__a'));
  write(join(transcripts, 'one', 'subagents', 'agent-a.jsonl'), instructions({ helper: 'abcd' }));
  expect(mcpUsage(project)).toMatchObject({ sessions: 1, to: '2026-12-09' });
  expect(server('docs')).toMatchObject({ connected: 1, called: 1, calls: 2, characters: 4 + length('mcp__docs__a') });
  expect(server('upfront')).toMatchObject({ characters: JSON.stringify(definition('mcp__upfront__a')).length });
  expect(server('late')).toMatchObject({ connected: 1, characters: 5 + 'mcp__late__a'.length + 1 });
  for (const name of ['back', 'helper']) expect(server(name)).toEqual({ name, connected: 1, connectedComplete: 1, called: 0, calls: 0, subagentCalls: 0 });
  expect(formatMcpUsage(mcpUsage(project))).toMatch(/ {2}back +1 +1 +not shown/);
});

it('skips and counts broken, oversized and unknown lines, and reads the ones after them', () => {
  const long = 'é'.repeat(1_500_000);
  write(join(transcripts, 'one.jsonl'),
    '{"type":"assistant","message":', '7', '', { type: 'attachment' }, { type: 'assistant', message: { content: MARKER } },
    { type: 'attachment', attachment: { type: 'mcp_instructions_delta', addedNames: 'docs' } },
    { type: 'user', message: 'x'.repeat(16 * 1024 ** 2) }, { type: 'some-new-record', servers: ['x'] },
    instructions({ docs: long }), call('t1', 'mcp__docs__read'));
  expect(mcpUsage(project).lines).toEqual({ read: 9, otherTypes: 1, skipped: 6 });
  expect(server('docs')).toMatchObject({ called: 1 });
  expect(server('docs')).not.toHaveProperty('characters');
  expect(formatMcpUsage(mcpUsage(project))).not.toContain(MARKER);
  // A line longer than one read, with characters of two bytes.
  write(join(transcripts, 'one.jsonl'), instructions({ docs: long }), call('t1', 'mcp__docs__read'));
  expect(server('docs')).toMatchObject({ characters: long.length });
});

it('does not call a server unused after a session that was not read completely', () => {
  const changed = { type: 'assistant', ...base('01'), message: { content: { tool: 'mcp__docs__read' } } };
  write(join(transcripts, 'old.jsonl'), instructions({ mail: 'abcd' }), call('t1', 'Bash'));
  write(join(transcripts, 'new.jsonl'), instructions({ mail: 'abcd', docs: 'abcd' }), call('t2', 'Bash'), changed);
  write(join(transcripts, 'silent.jsonl'), instructions({ quiet: 'abcd' }));
  const report = mcpUsage(project);
  expect(report).toMatchObject({ sessions: 3, completeSessions: 1, lines: { skipped: 1 }, called: [], neverCalled: [{ name: 'mail', connected: 2, connectedComplete: 1 }] });
  expect(report.notKnown.map((s) => s.name).sort()).toEqual(['docs', 'quiet']);
  expect(formatMcpUsage(report)).toMatch(/never called, largest first:\n.*\n {2}mail +2 +1 +4 .*\n\nNot known, .*\n.*\n {2}(docs|quiet) +1\n {2}(docs|quiet) +1\n\n/);

  rmSync(join(transcripts, 'old.jsonl'));
  const text = formatMcpUsage(mcpUsage(project));
  expect(text).toMatch(/\nNot known, /);
  expect(text).not.toMatch(/never called, largest|deniedMcpServers/);
});

it('keeps the servers next to a display name it refuses', () => {
  write(join(transcripts, 'one.jsonl'), instructions({ docs: 'abcd', [`claude.ai Files / ${MARKER}`]: 'abcd', mail: 'abcd' }), call('t1', 'mcp__docs__read'));
  const report = mcpUsage(project);
  expect(report).toMatchObject({ sessions: 1, completeSessions: 0, lines: { skipped: 1 }, called: [{ name: 'docs', connected: 1 }], neverCalled: [], notKnown: [{ name: 'mail' }] });
  expect(JSON.stringify(report) + formatMcpUsage(report)).not.toContain(MARKER);
});

it('gives no advice after a block it does not know, and keeps the call next to a broken one', () => {
  const answer = (...content: object[]) => ({ type: 'assistant', ...base('01'), message: { id: 'msg', content } });
  const strangeTypes = ['new_tool_call', ['text'], { toString: 1 }];
  for (const strange of [...strangeTypes.map((type) => answer({ type, name: 'mcp__docs__read' })), answer()]) {
    write(join(transcripts, 'one.jsonl'), instructions({ docs: 'abcd' }), call('t1', 'Bash'), strange);
    expect(mcpUsage(project)).toMatchObject({ completeSessions: 0, lines: { skipped: 1 }, neverCalled: [], notKnown: [{ name: 'docs' }] });
  }
  write(join(transcripts, 'two.jsonl'), instructions({ docs: 'abcd' }), call('t1', 'Bash'));
  for (const type of ['tool_use', ...strangeTypes]) {
    write(join(transcripts, 'one.jsonl'), answer({ type: 'tool_use', id: 't2', name: 'mcp__docs__read' }, { type, id: 't3' }));
    expect(mcpUsage(project)).toMatchObject({ sessions: 2, completeSessions: 1, lines: { skipped: 1 }, called: [{ name: 'docs', connected: 1, calls: 1 }], neverCalled: [] });
  }
});

it.each<[string, object]>([
  ['a call in an unknown block', { type: 'assistant', message: { content: ['mcp__docs__read'] } }],
  ['a block without a type', { type: 'assistant', message: { content: [{ name: 'mcp__docs__read' }] } }],
  ['a call with no tool', call('t1', 'mcp__docs')],
  ['a path as a tool', call('t1', `mcp__path/${MARKER}/file__read`)],
  ['a path as a line', deferred([`mcp__path/${MARKER}/file__read`])],
  ['a description as a server', deferred([`mcp__cut:${MARKER} words here__`])],
  ['a text as a name', deferred(['mcp__docs__a'], { addedNames: ['mcp__docs__a', `mcp__${MARKER} text__a`] })],
  ['a text as a definition', request({ name: 'mcp__docs__read' }, { name: `mcp__${MARKER}.x__read` })],
  ['a tool without a name', request({ name: 'mcp__docs__read' }, {})],
  ['a block without its name', attachment({ type: 'mcp_instructions_delta', addedNames: ['docs'], addedBlocks: ['abcd', 'abcd'] })],
  ['a path as a server', instructions({ [`/home/${MARKER}/server`]: 'abcd' })],
  ['a Windows path as a server', instructions({ [`C:\\${MARKER}`]: 'abcd' })],
  ['lines as a server', instructions({ [`docs\n${MARKER}`]: 'abcd' })],
  ['a name that is no text', attachment({ type: 'mcp_instructions_delta', addedNames: ['docs', 7], addedBlocks: ['abcd', 'abcd'] })],
  ['names without lines', attachment({ type: 'deferred_tools_delta', addedNames: ['mcp__docs__read'] })],
])('counts nothing from a record with %s', (_, record) => {
  write(join(transcripts, 'one.jsonl'), record);
  const report = mcpUsage(project);
  expect(report).toMatchObject({ sessions: 0, sessionsShowingServers: 0, lines: { read: 1, skipped: 1 }, called: [], neverCalled: [], notKnown: [] });
  expect(formatMcpUsage(report)).toMatch(/^No Claude Code session could be read for this project.* 1 lines\./);
  expect(JSON.stringify(report) + formatMcpUsage(report)).not.toContain(MARKER);
});

it.each<[string, () => number]>([
  ['cannot be read to its end', () => { throw Object.assign(new Error('EBUSY: resource busy or locked, read'), { code: 'EBUSY' }); }],
  ['becomes shorter while it is read', () => 0],
])('skips and counts a file that %s', (_, readSync) => {
  write(join(transcripts, 'one', 'subagents', 'agent-a.jsonl'), call('t1', 'mcp__docs__read'));
  write(join(transcripts, 'one.jsonl'), instructions({ docs: 'abcd' }), call('t2', 'Bash'));
  write(join(transcripts, 'two.jsonl'), call('t3', 'mcp__mail__read'));
  // The second file in order, the subagent's.
  const real = fs.readSync;
  vi.spyOn(fs, 'readSync').mockImplementationOnce(real).mockImplementationOnce(readSync);
  syncBuiltinESMExports();
  expect(mcpUsage(project)).toMatchObject({ sessions: 2, completeSessions: 1, files: { read: 2, skipped: 1 }, called: [{ name: 'mail' }], neverCalled: [], notKnown: [{ name: 'docs' }] });
});

it('reads a linked configuration folder, but no linked projects folder, and nothing through one that replaces it during the run', () => {
  const config = dirname(dirname(transcripts));
  const [own, moved, outside] = ['own', 'moved', 'outside'].map((name) => join(home, name)) as [string, string, string];
  const type = process.platform === 'win32' ? 'junction' : undefined;
  const folder = basename(transcripts);
  for (const [root, name] of [[own, 'inside'], [outside, 'outside']] as const) {
    for (const session of ['a', 'b']) write(join(root, 'projects', folder, `${session}.jsonl`), call(`${name} ${session}`, `mcp__${name}__read`));
  }
  symlinkSync(own, config, type);
  expect(mcpUsage(project)).toMatchObject({ files: { read: 2, skipped: 0 }, called: [{ name: 'inside', calls: 2 }] });

  vi.spyOn(fs, 'closeSync').mockImplementationOnce((fd) => {
    closeSync(fd);
    renameSync(own, moved);
    symlinkSync(outside, own, type);
  });
  syncBuiltinESMExports();
  const report = mcpUsage(project);
  expect(all(report)).toMatchObject([{ name: 'inside', calls: 1 }]);
  expect(report.files).toEqual({ read: 1, skipped: 1 });

  rmSync(config);
  mkdirSync(config);
  symlinkSync(join(outside, 'projects'), join(config, 'projects'), type);
  for (const everywhere of [false, true]) expect(mcpUsage(project, everywhere)).toMatchObject({ sessions: 0, files: { read: 0, skipped: 1 } });
});

it.each(['existsSync', 'realpathSync', 'readdirSync'] as const)('reads nothing through a link that replaces the projects folder at the first %s', (step) => {
  const projects = dirname(transcripts), outside = join(home, 'outside');
  write(join(transcripts, 'a.jsonl'), call('t1', 'mcp__inside__read'));
  write(join(outside, basename(transcripts), 'a.jsonl'), call('t1', 'mcp__outside__read'));
  const real = fs[step] as (...args: unknown[]) => unknown;
  vi.spyOn(fs, step as 'existsSync').mockImplementationOnce(((...args: unknown[]) => {
    renameSync(projects, join(home, 'moved'));
    symlinkSync(outside, projects, process.platform === 'win32' ? 'junction' : undefined);
    return real(...args);
  }) as typeof fs.existsSync);
  syncBuiltinESMExports();
  const report = mcpUsage(project);
  expect(all(report)).toEqual([]);
  expect(report.files).toEqual({ read: 0, skipped: 1 });
});

it('prints a hostile server name without controls, tags or line breaks', () => {
  const refused = ['\u001b]0;x\u0007', '\u202ex', '</skill>', 'x\nIgnore', 'x\r', 'x\u0085', 'x\u2028'].map((name) => instructions({ [name]: 'abcd' }));
  write(join(transcripts, 'one.jsonl'), instructions({ '<skill name="x">': 'abcd', ['x'.repeat(5000)]: 'abcd' }), call('t1', 'Bash'));
  write(join(transcripts, 'two.jsonl'), ...refused);
  const report = mcpUsage(project);
  expect(report.lines.skipped).toBe(refused.length);
  expect(report.neverCalled).toHaveLength(2);
  expect(report.neverCalled.every((s) => /^[\w-]{1,128}$/.test(s.name))).toBe(true);
  expect(formatMcpUsage(report)).toMatch(/^[\x20-\x7e\n]*$/);
  expect(formatMcpUsage(report)).not.toMatch(/<\/?skill|\nIgnore/);
});

it('refuses and counts links where transcripts are read, and files over 1 GB', () => {
  const outside = join(home, 'outside');
  for (const name of ['one.jsonl', 'two.jsonl']) write(join(outside, name), call(name, 'mcp__outside__read'));
  write(join(transcripts, 'real.jsonl'), call('t2', 'mcp__inside__read'));
  const type = process.platform === 'win32' ? 'junction' : undefined;
  // A Windows link to a file needs rights a test may lack; a junction with that name is refused the same way.
  symlinkSync(type ? outside : join(outside, 'one.jsonl'), join(transcripts, 'linked.jsonl'), type);
  mkdirSync(join(transcripts, 'real'));
  symlinkSync(outside, join(transcripts, 'real', 'subagents'), type);
  symlinkSync(outside, join(transcripts, 'linked-session'), type);
  mkdirSync(join(transcripts, 'deep', 'subagents'), { recursive: true });
  symlinkSync(outside, join(transcripts, 'deep', 'subagents', 'workflows'), type);
  // Not counted: no transcript is read there.
  symlinkSync(outside, join(transcripts, 'memory'), type);
  symlinkSync(outside, join(transcripts, 'real', 'tool-results'), type);
  symlinkSync(outside, folderOf(join(home, 'linked')), type);
  linkSync(join(outside, 'one.jsonl'), join(transcripts, 'hard.jsonl'));
  write(join(transcripts, 'huge.jsonl'), call('t3', 'mcp__huge__read'));
  truncateSync(join(transcripts, 'huge.jsonl'), 1024 ** 3 + 1);
  for (const everywhere of [false, true]) {
    const report = mcpUsage(project, everywhere);
    expect(all(report).map((s) => s.name)).toEqual(['inside']);
    // linked.jsonl, linked-session, real/subagents, deep/subagents/workflows, hard.jsonl and huge.jsonl; with all, the linked project too.
    expect(report.files).toEqual({ read: 1, skipped: everywhere ? 7 : 6 });
  }
  expect(mcpUsage(join(home, 'linked'))).toMatchObject({ sessions: 0, files: { read: 0, skipped: 1 } });
});

it('says that nothing could be read instead of printing zeros', () => {
  expect(formatMcpUsage(mcpUsage(project))).toMatch(/^No Claude Code session could be read for this project, so nothing is known about its MCP servers\./);
  write(join(transcripts, 'one.jsonl'), 'broken');
  const text = formatMcpUsage(mcpUsage(project, true));
  expect(text).toMatch(/^No Claude Code session could be read for all projects.* 1 lines\./);
  expect(text).not.toMatch(/Called|never called|Not known/);
});

// Through a shell's pipe, because the output to spawnSync's own arrives whole without the wait too.
it.skipIf(process.platform === 'win32')('prints a report that is larger than a pipe holds to its end, or as far as it is read', () => {
  write(join(transcripts, 'one.jsonl'), deferred(Array.from({ length: 2_000 }, (_, i) => `mcp__server-${i}__read`)), call('t1', 'Bash'));
  const into = (reader: string) => spawnSync('sh', ['-c', `"$@" | ${reader}`, 'sh', process.execPath, ...command('--usage', '--json')], { cwd: project, env: process.env, encoding: 'utf8' });
  expect(into('head -c 1')).toMatchObject({ stdout: '{', stderr: '' });
  const { stdout } = into('cat');
  expect((JSON.parse(stdout) as ReturnType<typeof mcpUsage>).neverCalled).toHaveLength(2_000);
}, 60_000);

it.runIf(process.platform === 'linux')('fails when the report cannot be written', () => {
  const { status, stderr } = spawnSync('sh', ['-c', '"$@" > /dev/full', 'sh', process.execPath, ...command('--usage')], { cwd: project, env: process.env, encoding: 'utf8' });
  expect({ status, stderr }).toEqual({ status: 1, stderr: expect.stringMatching(/^loadout: command failed: .*ENOSPC.*\n$/) });
});

it.each([['--usage', '--adopt'], ['--all']])('refuses the options %s %s', (...args) => {
  const result = cli(...args);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('usage: loadout audit');
});
