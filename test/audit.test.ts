import { spawnSync } from 'node:child_process';
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse as parseToml } from 'smol-toml';
import { audit, CLAUDE_PRICES, claudeListingCost, claudeSettingsScopes, formatAudit } from '../src/audit.js';
import { addSkills, findSkillDirs, LIMITS, parseFrontmatter, parseSkill, readConfined } from '../src/library.js';
import { repoSignals } from '../src/repo.js';
import { leadsToNetwork } from '../src/safefs.js';

let home: string;
let project: string;
const cli = resolve('src/cli.ts');
function file(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}
function skill(root: string, name: string, description = 'abcd') {
  file(join(root, name, 'SKILL.md'), `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n---\nUncounted body\n`);
}
function json(path: string, value: unknown) {
  file(path, JSON.stringify(value));
}
function run(...args: string[]) {
  return spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), cli, 'audit', ...args], { cwd: project, env: process.env, encoding: 'utf8' });
}
function applyClaudeSnippets(output: string) {
  for (const match of output.matchAll(/Claude Code: merge into (.*?) \(keep other settings[\s\S]*?```json\n([\s\S]*?)\n```/g)) {
    const path = JSON.parse(match[1]!);
    const snippet = JSON.parse(match[2]!);
    const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    json(path, { ...existing, skillOverrides: { ...existing.skillOverrides, ...snippet.skillOverrides } });
  }
}
function mergedOverrides(files: string[]): Record<string, unknown> {
  return Object.fromEntries(files.flatMap((path) => existsSync(path) ? Object.entries(JSON.parse(readFileSync(path, 'utf8')).skillOverrides ?? {}) : []));
}
beforeEach(() => {
  // Real path: macOS's tmpdir() is under the /var -> /private/var link, and audit reports real paths.
  home = realpathSync(mkdtempSync(join(tmpdir(), 'loadout-audit-')));
  project = join(home, 'repo');
  mkdirSync(join(project, '.git'), { recursive: true });
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, 'claude-custom'));
  vi.stubEnv('CODEX_HOME', join(home, 'codex-custom'));
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'));
  vi.stubEnv('LOADOUT_HOME', join(home, '.loadout'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe('Claude session settings scopes', () => {
  it.each([
    { name: 'POSIX repository subdirectory with legacy cwd local before root local', platform: 'linux', cwd: '/fixture/repo/package', gitRoot: '/fixture/repo', home: '/fixture', claudeHome: '/fixture/.claude', expected: ['/fixture/.claude/settings.json', '/fixture/repo/package/.claude/settings.json', '/fixture/repo/package/.claude/settings.local.json', '/fixture/repo/.claude/settings.local.json'] },
    { name: 'Windows repository subdirectory', platform: 'win32', cwd: 'C:\\fixture\\repo\\package', gitRoot: 'C:\\fixture\\repo', home: 'C:\\fixture', claudeHome: 'C:\\fixture\\.claude', expected: ['C:\\fixture\\.claude\\settings.json', 'C:\\fixture\\repo\\package\\.claude\\settings.json', 'C:\\fixture\\repo\\package\\.claude\\settings.local.json'] },
    { name: 'outside Git', platform: 'linux', cwd: '/fixture/scratch', gitRoot: undefined, home: '/fixture', claudeHome: '/fixture/.claude', expected: ['/fixture/.claude/settings.json', '/fixture/scratch/.claude/settings.json', '/fixture/scratch/.claude/settings.local.json'] },
    { name: 'repository root is home', platform: 'linux', cwd: '/fixture/package', gitRoot: '/fixture', home: '/fixture', claudeHome: '/fixture/.claude', expected: ['/fixture/.claude/settings.json', '/fixture/package/.claude/settings.json', '/fixture/package/.claude/settings.local.json'] },
    { name: 'cwd is home, user and shared deduplicated without dropping local', platform: 'linux', cwd: '/fixture', gitRoot: undefined, home: '/fixture', claudeHome: '/fixture/.claude', expected: ['/fixture/.claude/settings.json', '/fixture/.claude/settings.local.json'] },
  ])('$name', ({ expected, name: _name, ...input }) => {
    expect(claudeSettingsScopes(input)).toEqual(expected);
  });
});

describe('audit', () => {
  it('covers all hosts, compatibility skill directories and project MCP overrides without writing', async () => {
    skill(join(home, 'claude-custom', 'skills'), 'user');
    skill(join(home, '.claude', 'skills'), 'compat');
    skill(join(project, '.claude', 'skills'), 'project');
    skill(join(home, 'codex-custom', 'skills'), 'codex');
    skill(join(home, '.agents', 'skills'), 'shared');
    skill(join(project, '.agents', 'skills'), 'repo');
    skill(join(home, '.config', 'opencode', 'skills'), 'open');
    skill(join(project, '.opencode', 'skills'), 'local');
    skill(join(home, '.cursor', 'skills'), 'cursor');
    skill(join(project, '.cursor', 'skills'), 'editor');
    json(join(home, 'claude-custom', '.claude.json'), { mcpServers: { global: { env: { KEY: 'SECRET' } } }, projects: { [project]: { mcpServers: { local: {}, global: {} } }, elsewhere: { mcpServers: { ignored: {} } } } });
    json(join(project, '.mcp.json'), { mcpServers: { local: {}, project: {} } });
    file(join(home, 'codex-custom', 'config.toml'), '[mcp_servers.one]\ncommand="SECRET"\n[mcp_servers.one.env]\nKEY="SECRET"\n[mcp_servers."two.dot"]\nurl="SECRET"\n');
    json(join(home, '.config', 'opencode', 'opencode.json'), { mcp: { open: { type: 'local', command: ['SECRET'] } } });
    file(join(project, 'opencode.jsonc'), '{ // comment\n"mcp": {"local": {"url": "https://SECRET",},},}');
    json(join(home, '.cursor', 'mcp.json'), { mcpServers: { cursor: { headers: { Authorization: 'SECRET' } } } });
    json(join(project, '.cursor', 'mcp.json'), { mcpServers: { cursor: {}, editor: {} } });
    const result = await audit(project);
    const hosts = Object.fromEntries(result.hosts.map((h) => [h.host, h]));
    expect(hosts['Claude Code']?.skills.map((s) => s.name).sort()).toEqual(['project', 'user']);
    expect(hosts.Codex?.skills.map((s) => s.name).sort()).toEqual(['codex', 'repo', 'shared']);
    expect(hosts.OpenCode?.skills.map((s) => s.name).sort()).toEqual(['compat', 'local', 'open', 'project', 'repo', 'shared']);
    expect(hosts.Cursor?.skills.map((s) => s.name).sort()).toEqual(['compat', 'cursor', 'editor', 'project', 'repo', 'shared']);
    expect(hosts['Claude Code']?.servers.map((s) => s.name).sort()).toEqual(['global', 'local', 'project']);
    expect(hosts.Codex?.servers.map((s) => s.name).sort()).toEqual(['one', 'two.dot']);
    expect(hosts.OpenCode?.servers).toHaveLength(2);
    expect(hosts.Cursor?.servers).toHaveLength(2);
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('SECRET');
    expect(existsSync(join(home, '.loadout'))).toBe(false);
  });

  it('includes only enabled applicable Claude plugins, namespaced skills, commands, agents and MCP', async () => {
    const plugin = join(home, 'plugins', 'pack');
    skill(join(plugin, 'skills'), 'folded', 'Use this skill.');
    file(join(plugin, 'commands', 'do.md'), '---\ndescription: Do a thing\n---\nDo not count this body');
    file(join(plugin, 'agents', 'helper.md'), '---\nname: helper\ndescription: Help with a thing\n---\nHidden body');
    json(join(plugin, '.mcp.json'), { mcpServers: { tools: { env: { TOKEN: 'SECRET' } } } });
    skill(join(home, 'plugins', 'disabled', 'skills'), 'disabled');
    skill(join(home, 'plugins', 'other', 'skills'), 'other');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { version: 2, plugins: {
      'pack@market': [{ scope: 'user', installPath: plugin }],
      'disabled@market': [{ scope: 'user', installPath: join(home, 'plugins', 'disabled') }],
      'other@market': [{ scope: 'project', projectPath: join(home, 'other-project'), installPath: join(home, 'plugins', 'other') }],
    } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@market': true, 'disabled@market': true, 'other@market': true } });
    json(join(project, '.claude', 'settings.json'), { enabledPlugins: { 'disabled@market': false } });
    const host = (await audit(project)).hosts[0]!;
    expect(host.skills.map((s) => s.name)).toEqual(['pack:folded']);
    expect(host.listings.map((s) => s.name).sort()).toEqual(['pack:do', 'pack:helper']);
    expect(host.servers.map((s) => s.name)).toEqual(['plugin:pack:tools']);
    expect(host.estimatedTokens).toBe(host.skills[0]!.tokens);
  });

  it('does not miscount TOML nested tables, comments or multiline strings as servers', async () => {
    file(join(home, 'codex-custom', 'config.toml'), `notes = """\n[mcp_servers.fake]\n"""\n# [mcp_servers.comment]\n[ mcp_servers . 'real.dot' ] # note\ncommand = "#not-comment"\n[mcp_servers.'real.dot'.http_headers]\nTOKEN="SECRET"\n[mcp_servers.off]\nenabled = false\n[mcp_servers.off.env]\nenabled = "true"\n[mcp_servers."quo\\\"te"]\nurl="SECRET"\n`);
    const host = (await audit(project)).hosts.find((h) => h.host === 'Codex')!;
    expect(host.servers.map((s) => s.name).sort()).toEqual(['quo"te', 'real.dot']);
  });

  it('rejects escaped skill symlinks and strips terminal controls from third-party listings', async () => {
    const root = join(home, 'claude-custom', 'skills');
    file(join(root, 'safe', 'SKILL.md'), '---\nname: "safe\\u001b[31m\\u202e"\ndescription: "text\\n\\u0007description"\n---\n');
    skill(join(home, 'outside'), 'escaped');
    mkdirSync(join(root, 'manifest-link'), { recursive: true });
    symlinkSync(join(home, 'outside', 'escaped', 'SKILL.md'), join(root, 'manifest-link', 'SKILL.md'));
    symlinkSync(join(home, 'outside', 'escaped'), join(root, 'directory-link'), process.platform === 'win32' ? 'junction' : 'dir');
    const result = await audit(project);
    expect(result.hosts[0]!.skills).toHaveLength(1);
    expect(formatAudit(result)).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202e]/);
    expect(JSON.stringify(result)).not.toContain('escaped');
  });

  it('uses real serialized tools and the three largest descriptions for a bounded comparison', async () => {
    for (const [name, description] of [['a', 'abc'], ['b', 'abcdefg'], ['c', 'abcdefghijk'], ['d', 'abcdefghijklmno']]) skill(join(home, 'claude-custom', 'skills'), name!, description!);
    const result = await audit(project);
    expect(result.loadout.skillTokens).toBe(12);
    expect(result.loadout.pickedSkills).toBe(3);
  });

  it('adopts through safe add, keeps provenance and resources, and leaves host files untouched', async () => {
    const root = join(home, 'claude-custom', 'skills');
    skill(root, 'adopted');
    file(join(root, 'adopted', 'reference.txt'), 'kept');
    file(join(root, 'adopted', 'run.js'), 'throw new Error("must not execute")');
    file(join(home, 'outside.txt'), 'SECRET');
    symlinkSync(join(home, 'outside.txt'), join(root, 'adopted', 'escape.txt'));
    const before = readFileSync(join(root, 'adopted', 'SKILL.md'), 'utf8');
    const result = await audit(project, true);
    expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 0 });
    const destination = join(home, '.loadout', 'library', 'skills', 'adopted');
    expect(readFileSync(join(destination, 'reference.txt'), 'utf8')).toBe('kept');
    expect(existsSync(join(destination, 'escape.txt'))).toBe(false);
    expect(JSON.parse(readFileSync(join(destination, '.loadout-source.json'), 'utf8')).origin).toBe(join(root, 'adopted'));
    expect(readFileSync(join(root, 'adopted', 'SKILL.md'), 'utf8')).toBe(before);
    expect(readdirSync(join(home, '.loadout'))).toEqual(['library']);
    expect(formatAudit(result)).not.toContain('Project entries apply');
    expect(formatAudit(result)).toContain('user-invocable-only');
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 1, skipped: 0 });
  });

  it('prints scoped Claude hide snippets only for adopted skills without a restrictive override', async () => {
    const root = join(home, 'claude-custom', 'skills');
    for (const name of ['personal', 'explicit-on', 'short', 'manual', 'off', '__proto__']) skill(root, name);
    skill(join(project, '.claude', 'skills'), 'project');
    const nested = join(project, 'packages', 'app');
    skill(join(nested, '.claude', 'skills'), 'nested');
    const userFile = join(home, 'claude-custom', 'settings.json');
    const projectFile = join(project, '.claude', 'settings.local.json');
    json(userFile, { skillOverrides: { 'explicit-on': 'on', short: 'name-only', manual: 'user-invocable-only', off: 'off' } });
    json(projectFile, { permissions: { allow: [] } });
    const before = [userFile, projectFile].map((f) => readFileSync(f, 'utf8'));
    const result = await audit(nested, true);
    expect(result.disable?.claude.settings).toEqual([
      { file: userFile, skillOverrides: { ['__proto__']: 'user-invocable-only', 'explicit-on': 'user-invocable-only', personal: 'user-invocable-only' } },
      { file: process.platform === 'win32' ? join(nested, '.claude', 'settings.local.json') : projectFile, skillOverrides: { project: 'user-invocable-only', nested: 'user-invocable-only' } },
    ]);
    const output = formatAudit(result);
    for (const setting of result.disable!.claude.settings) {
      expect(output).toContain(JSON.stringify({ skillOverrides: setting.skillOverrides }, null, 2));
      expect(output).toContain(JSON.stringify(setting.file));
    }
    expect(output).toContain('Printed only; no host configs were changed.');
    expect([userFile, projectFile].map((f) => readFileSync(f, 'utf8'))).toEqual(before);
    expect(existsSync(join(nested, '.claude', 'settings.local.json'))).toBe(false);
  });

  it.each(['settings.json', 'settings.local.json'])('hides a personal skill after applying snippets despite project %s setting it on', async (settings) => {
    skill(join(home, 'claude-custom', 'skills'), 'example');
    const userFile = join(home, 'claude-custom', 'settings.json');
    const projectFile = join(project, '.claude', settings);
    const localFile = join(project, '.claude', 'settings.local.json');
    json(userFile, { skillOverrides: { preserved: 'off' } });
    json(projectFile, { skillOverrides: { example: 'on' }, permissions: { allow: [] } });
    const before = [userFile, projectFile].map((path) => readFileSync(path, 'utf8'));
    const report = await audit(project, true);
    expect(report.disable?.claude.settings.map((s) => s.file)).toEqual([userFile, localFile]);
    expect([userFile, projectFile].map((path) => readFileSync(path, 'utf8'))).toEqual(before);
    applyClaudeSnippets(formatAudit(report));
    expect(mergedOverrides([userFile, join(project, '.claude', 'settings.json'), localFile]).example).toBe('user-invocable-only');
    expect((await audit(project)).hosts[0]!.skills).toEqual([]);
    expect(JSON.parse(readFileSync(userFile, 'utf8')).skillOverrides.preserved).toBe('off');
  });

  it('hides an ancestor project skill through the effective local file for the session platform', async () => {
    skill(join(project, '.claude', 'skills'), 'example');
    const nested = join(project, 'package');
    // Ancestor shared settings are not session settings, even when the skill lives there.
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { example: 'off' } });
    json(join(nested, '.claude', 'settings.json'), { skillOverrides: { example: 'on' } });
    const rootLocal = join(project, '.claude', 'settings.local.json');
    const cwdLocal = join(nested, '.claude', 'settings.local.json');
    const report = await audit(nested, true);
    expect(report.disable?.claude.settings.map((s) => s.file)).toEqual([process.platform === 'win32' ? cwdLocal : rootLocal]);
    expect(formatAudit(report)).toContain(`Project entries apply to Claude sessions started in ${JSON.stringify(nested)}.`);
    applyClaudeSnippets(formatAudit(report));
    const files = [join(home, 'claude-custom', 'settings.json'), join(nested, '.claude', 'settings.json'), cwdLocal];
    if (process.platform !== 'win32') files.push(rootLocal);
    expect(mergedOverrides(files).example).toBe('user-invocable-only');
    expect((await audit(nested)).hosts[0]!.skills).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')('lets root local override the legacy cwd local file', async () => {
    skill(join(project, '.claude', 'skills'), 'example');
    const nested = join(project, 'package');
    const cwdLocal = join(nested, '.claude', 'settings.local.json');
    const rootLocal = join(project, '.claude', 'settings.local.json');
    json(cwdLocal, { skillOverrides: { example: 'on' } });
    json(rootLocal, { skillOverrides: { example: 'off' } });
    expect(mergedOverrides([cwdLocal, rootLocal]).example).toBe('off');
    const report = await audit(nested, true);
    expect(report.hosts[0]!.skills).toEqual([]);
    expect(report.disable?.claude.settings).toEqual([]);
  });

  it.skipIf(process.platform === 'win32').each(['regular', 'symlink', 'dangling symlink', 'FIFO', 'lstat failure'])('omits project settings for a non-directory Git marker (%s) without opening metadata', async (kind) => {
    rmSync(join(project, '.git'), { recursive: true });
    const outside = join(home, 'main');
    const gitdir = join(outside, '.git', 'worktrees', 'linked');
    const marker = join(project, '.git');
    const target = join(gitdir, 'pointer');
    file(target, `gitdir: ${relative(project, gitdir)}\n\n`);
    if (kind === 'symlink' || kind === 'dangling symlink') symlinkSync(kind === 'symlink' ? target : join(gitdir, 'missing'), marker);
    else if (kind === 'FIFO') expect(spawnSync('mkfifo', [marker], { timeout: 5_000 }).status).toBe(0);
    else if (kind === 'lstat failure') mkdirSync(marker);
    else file(marker, readFileSync(target, 'utf8'));
    if (kind !== 'regular') file(join(gitdir, 'commondir'), '../..\n');
    file(join(gitdir, 'gitdir'), `${join(project, '.git')}\n`);
    const outsideSettings = join(outside, '.claude', 'settings.local.json');
    json(outsideSettings, { skillOverrides: { personal: 'on', project: 'off' }, sentinel: 'UNREAD-SETTINGS-SENTINEL' });
    const before = readFileSync(outsideSettings, 'utf8');
    skill(join(home, 'claude-custom', 'skills'), 'personal');
    skill(join(home, 'claude-custom', 'skills'), 'user-hidden');
    skill(join(project, '.claude', 'skills'), 'project');
    skill(join(project, '.claude', 'skills'), 'shared-hidden');
    const userSettings = join(home, 'claude-custom', 'settings.json');
    json(userSettings, { skillOverrides: { 'user-hidden': 'off' } });
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { personal: 'on', project: 'on', 'shared-hidden': 'off' } });
    json(join(project, '.claude', 'settings.local.json'), { skillOverrides: { personal: 'off', project: 'off' } });
    const warning = 'This checkout\'s .git is not a plain directory or could not be inspected (for example a linked worktree, submodule or separate Git directory), so loadout prints no project-local destinations here. Its local settings are not read; they, or a shared "on" here, may defeat personal snippets. For a linked worktree, run `loadout audit --adopt` from the main checkout.';
    const stats = kind === 'lstat failure' ? vi.spyOn(fs, 'lstatSync').mockImplementationOnce(() => { throw Object.assign(new Error('unreadable marker'), { code: 'EACCES' }); }) : undefined;
    const reads = vi.spyOn(fs, 'openSync');
    syncBuiltinESMExports();
    let report: Awaited<ReturnType<typeof audit>>;
    try {
      report = await audit(project, true);
      const opened = reads.mock.calls.map(([path]) => String(path));
      expect(opened).toContain(userSettings);
      for (const sentinel of [marker, target, outsideSettings, join(gitdir, 'commondir'), join(gitdir, 'gitdir')]) expect(opened).not.toContain(sentinel);
    } finally {
      reads.mockRestore();
      stats?.mockRestore();
      syncBuiltinESMExports();
    }
    expect(report.hosts[0]!.skills.map((s) => s.name).sort()).toEqual(['personal', 'project']);
    expect(report.hosts[0]!.warnings).toEqual([warning]);
    expect(report.disable?.claude.settings).toEqual([{ file: userSettings, skillOverrides: { personal: 'user-invocable-only' } }]);
    const output = formatAudit(report);
    expect(output.split(warning)).toHaveLength(2);
    expect(output).not.toContain('UNREAD-');
    expect(readFileSync(outsideSettings, 'utf8')).toBe(before);
    applyClaudeSnippets(output);
    expect(mergedOverrides([userSettings]).personal).toBe('user-invocable-only');
    expect(mergedOverrides([userSettings, outsideSettings]).personal).toBe('on');
  });

  it.each([false, true])('reads home local on and prints an effective hide change (home is Git root: %s)', async (gitRootIsHome) => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
    if (gitRootIsHome) mkdirSync(join(home, '.git'));
    skill(join(home, '.claude', 'skills'), 'example');
    const userFile = join(home, '.claude', 'settings.json');
    const localFile = join(home, '.claude', 'settings.local.json');
    json(userFile, { skillOverrides: { example: 'off' } });
    json(localFile, { skillOverrides: { example: 'on' } });
    expect(mergedOverrides([userFile, localFile]).example).toBe('on');
    const report = await audit(home, true);
    expect(report.hosts[0]!.skills.map((s) => s.name)).toEqual(['example']);
    expect(report.disable?.claude.settings.map((s) => s.file)).toEqual([userFile, localFile]);
    applyClaudeSnippets(formatAudit(report));
    expect(mergedOverrides([userFile, localFile]).example).toBe('user-invocable-only');
    expect((await audit(home)).hosts[0]!.skills).toEqual([]);
  });

  it.each([false, true])('reads home local off without suggesting a hide change (home is Git root: %s)', async (gitRootIsHome) => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
    if (gitRootIsHome) mkdirSync(join(home, '.git'));
    skill(join(home, '.claude', 'skills'), 'example');
    const userFile = join(home, '.claude', 'settings.json');
    const localFile = join(home, '.claude', 'settings.local.json');
    json(userFile, { skillOverrides: { example: 'on' } });
    json(localFile, { skillOverrides: { example: 'off' } });
    expect(mergedOverrides([userFile, localFile]).example).toBe('off');
    const report = await audit(home, true);
    expect(report.hosts[0]!.skills).toEqual([]);
    expect(report.disable?.claude.settings).toEqual([]);
  });

  it('skips hide instructions when the effective project override is already restrictive', async () => {
    skill(join(home, 'claude-custom', 'skills'), 'example');
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { example: 'on' } });
    json(join(project, '.claude', 'settings.local.json'), { skillOverrides: { example: 'name-only' } });
    expect((await audit(project, true)).disable?.claude.settings).toEqual([]);
  });

  it('displays reversible terminal-safe destination labels for Claude and Codex', async () => {
    const claudeHome = join(home, 'claude\u202e-home');
    const codexHome = join(home, 'codex\u202e-home');
    vi.stubEnv('CLAUDE_CONFIG_DIR', claudeHome);
    vi.stubEnv('CODEX_HOME', codexHome);
    skill(join(claudeHome, 'skills'), 'example');
    skill(join(project, '.claude', 'skills'), 'project');
    skill(join(codexHome, 'skills'), 'checks');
    const session = join(project, 'session\u202e-dir');
    mkdirSync(session);
    const output = formatAudit(await audit(session, true));
    expect(output).not.toMatch(/[\p{Cf}\p{Zl}\p{Zp}]/u);
    const claudeLabel = output.match(/Claude Code: merge into (.*?) \(keep other settings/)!;
    const codexLabel = output.match(/Codex: merge these entries into (.*?) \(update any existing entry/)!;
    expect(JSON.parse(claudeLabel[1]!)).toBe(join(claudeHome, 'settings.json'));
    expect(JSON.parse(codexLabel[1]!)).toBe(join(codexHome, 'config.toml'));
    const sessionLabel = output.match(/Project entries apply to Claude sessions started in (.*?)\.\n/)!;
    expect(JSON.parse(sessionLabel[1]!)).toBe(session);
  });

  it('does not treat the Claude home as a second project settings destination', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
    skill(join(home, '.claude', 'skills'), 'example');
    const report = await audit(home, true);
    expect(report.disable?.claude.settings).toEqual([
      { file: join(home, '.claude', 'settings.json'), skillOverrides: { example: 'user-invocable-only' } },
    ]);
  });

  it.each(['pack', 'pa"ck\n\u001b[31m\u202e'])('names Claude plugin %j once in /plugin guidance rather than adding skillOverrides', async (name) => {
    const plugin = join(home, 'plugins', 'pack');
    skill(join(plugin, 'skills'), 'first');
    skill(join(plugin, 'skills'), 'second');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { [`${name}@market`]: [{ scope: 'user', installPath: plugin }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { [`${name}@market`]: true }, skillOverrides: { [`${name}:first`]: 'off' } });
    const result = await audit(project, true);
    expect(result.disable?.claude).toEqual({ sessionDirectory: project, settings: [], plugins: [name] });
    expect(formatAudit(result)).toContain('Disable these plugins via /plugin (skillOverrides does not apply):');
    const printed = formatAudit(result).split('does not apply):\n  ')[1]!.split('\n')[0]!;
    expect(JSON.parse(printed)).toBe(name);
    expect(formatAudit(result)).not.toMatch(/[\u001b\u202e]/);
  });

  it('prints parseable Codex entries for active adopted skills and leaves config untouched', async () => {
    const root = join(home, 'codex-custom', 'skills');
    for (const name of ['active', 'hidden']) skill(root, name);
    skill(join(project, '.agents', 'skills'), 'project');
    const configFile = join(home, 'codex-custom', 'config.toml');
    const config = `[[skills.config]]\npath = ${JSON.stringify(join(root, 'hidden', 'SKILL.md'))}\nenabled = false\n`;
    file(configFile, config);
    const result = await audit(project, true);
    const entries = [join(root, 'active', 'SKILL.md'), join(project, '.agents', 'skills', 'project', 'SKILL.md')].map((path) => ({ path, enabled: false }));
    expect(result.disable?.codex).toEqual({ file: configFile, skills: entries });
    const snippet = formatAudit(result).split('```toml\n')[1]!.split('\n```')[0]!;
    expect(parseToml(snippet)).toEqual({ skills: { config: entries } });
    expect(formatAudit(result)).toContain('Restart Codex');
    expect(readFileSync(configFile, 'utf8')).toBe(config);
  });

  it('round-trips hostile names and paths without terminal controls or snippet injection', async () => {
    const name = 'quo"te\\\n\u001b[31m\u0007\u202e\u2028\u{e0001}" : { "injected" : "off" }';
    file(join(home, 'claude-custom', 'skills', 'safe-folder', 'SKILL.md'), `---\nname: ${JSON.stringify(name)}\ndescription: normal\n---\nbody`);
    const folder = process.platform === 'win32' ? "quo'te [skills.config] # \u202e\u{e0001}" : 'quo"te\n\u001b[31m\u0007\u202e\u{e0001} [skills.config] #';
    skill(join(home, 'codex-custom', 'skills'), folder);
    const result = await audit(project, true);
    const output = formatAudit(result);
    expect(output).not.toMatch(/[\p{Cf}\p{Zl}\p{Zp}]/u);
    expect(output).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202e\u2028]/);
    const claude = JSON.parse(output.split('```json\n')[1]!.split('\n```')[0]!);
    expect(claude).toEqual({ skillOverrides: { [name]: 'user-invocable-only' } });
    const codex = parseToml(output.split('```toml\n')[1]!.split('\n```')[0]!);
    expect(codex).toEqual({ skills: { config: [{ path: join(home, 'codex-custom', 'skills', folder, 'SKILL.md'), enabled: false }] } });
    expect(JSON.parse(JSON.stringify(result)).disable.claude.settings[0].skillOverrides).toEqual(claude.skillOverrides);
    const cliResult = run('--json', '--adopt');
    expect(cliResult.status, cliResult.stderr).toBe(0);
    expect(cliResult.stdout).not.toMatch(/[\p{Cf}\p{Zl}\p{Zp}\u001b\u0007]/u);
    expect(JSON.parse(cliResult.stdout).disable).toEqual(result.disable);
  });

  it('does not suggest hiding a skill whose adoption was skipped', async () => {
    const root = join(home, 'claude-custom', 'skills');
    skill(root, 'oversized');
    const resource = join(root, 'oversized', 'large.bin');
    file(resource, '');
    truncateSync(resource, 21 * 1024 * 1024);
    const result = await audit(project, true);
    expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect(result.disable?.claude.settings).toEqual([]);
  });

  it('targets the default user settings files when host homes are not overridden', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', '');
    vi.stubEnv('CODEX_HOME', '');
    skill(join(home, '.claude', 'skills'), 'personal');
    skill(join(home, '.agents', 'skills'), 'shared');
    const result = await audit(project, true);
    expect(result.disable?.claude.settings[0]?.file).toBe(join(home, '.claude', 'settings.json'));
    expect(result.disable?.codex.file).toBe(join(home, '.codex', 'config.toml'));
  });

  it('refuses adoption through a redirected loadout directory or an outside LOADOUT_HOME', async () => {
    skill(join(home, 'claude-custom', 'skills'), 'safe');
    const outside = join(home, 'outside');
    mkdirSync(outside);
    vi.stubEnv('LOADOUT_HOME', outside);
    await expect(audit(project, true)).rejects.toThrow(/under ~\/\.loadout/);
    expect(readdirSync(outside)).toEqual([]);
    vi.stubEnv('LOADOUT_HOME', join(home, '.loadout'));
    symlinkSync(outside, join(home, '.loadout'), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(audit(project, true)).rejects.toThrow(/symlink/);
    expect(readdirSync(outside)).toEqual([]);
  });

  it.skipIf(process.platform !== 'win32')('adopts into a case-variant LOADOUT_HOME without looping past its boundary', () => {
    skill(join(home, 'claude-custom', 'skills'), 'safe');
    vi.stubEnv('LOADOUT_HOME', join(home, '.LOADOUT'));
    const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), cli, 'audit', '--json', '--adopt'], { cwd: project, env: process.env, encoding: 'utf8', timeout: 15_000 });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout).adopted.added).toBe(1);
    expect(existsSync(join(home, '.loadout', 'library', 'skills', 'safe', 'SKILL.md'))).toBe(true);
  });

  it('keeps source-bearing YAML warnings out of audit and add stdout/stderr while rejecting parse errors', () => {
    vi.stubEnv('NODE_NO_WARNINGS', undefined);
    vi.stubEnv('NODE_OPTIONS', undefined);
    const root = join(home, 'claude-custom', 'skills');
    file(join(root, 'safe', 'SKILL.md'), '---\nname: safe\ndescription: normal\ncredential: !private TOP-SECRET\n---\nbody');
    file(join(home, 'claude-custom', 'commands', 'legacy.md'), '---\ndescription: normal\ncredential: !private TOP-SECRET\n---\nbody');
    const script = `import { audit, formatAudit } from ${JSON.stringify(import.meta.resolve('../src/audit.ts'))};
import { addSkills } from ${JSON.stringify(import.meta.resolve('../src/library.ts'))};
const report = await audit(${JSON.stringify(project)});
console.log(formatAudit(report));
console.log(JSON.stringify(report));
console.log(JSON.stringify(addSkills(${JSON.stringify(root)}, ${JSON.stringify(join(home, '.loadout', 'library'))})));
await new Promise(setImmediate);`;
    const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script], { cwd: project, env: process.env, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).not.toContain('TOP-SECRET');
    expect(result.stderr).not.toContain('TOP-SECRET');
    expect(parseFrontmatter('---\nname: [TOP-SECRET\n---')).toEqual({});
  });

  it('CLI JSON is parseable, secret-free and adoption writes only in the fake loadout home', () => {
    skill(join(home, 'codex-custom', 'skills'), 'safe');
    file(join(home, 'codex-custom', 'config.toml'), '[mcp_servers.secret]\nhttp_headers={ Authorization="TOP-SECRET" }\n');
    json(join(home, 'claude-custom', '.claude.json'), { mcpServers: { secret: { env: { KEY: 'TOP-SECRET' } } } });
    const scanned = run('--json');
    expect(scanned.status, scanned.stderr).toBe(0);
    expect(JSON.parse(scanned.stdout).hosts).toHaveLength(4);
    expect(scanned.stdout + scanned.stderr).not.toContain('TOP-SECRET');
    expect(existsSync(join(home, '.loadout'))).toBe(false);
    const adopted = run('--json', '--adopt');
    expect(adopted.status, adopted.stderr).toBe(0);
    expect(JSON.parse(adopted.stdout).adopted.added).toBe(1);
    expect(JSON.parse(adopted.stdout).disable).toEqual({
      notice: 'Printed only; no host configs were changed.',
      claude: { sessionDirectory: project, settings: [], plugins: [] },
      codex: { file: join(home, 'codex-custom', 'config.toml'), skills: [{ path: join(home, 'codex-custom', 'skills', 'safe', 'SKILL.md'), enabled: false }] },
      guidance: [
        'OpenCode: deny adopted skill names under permission.skill, or move their folders out of discovery directories.',
        'Cursor: move adopted folders out of .cursor/.claude/.codex/.agents skill directories at user and project scope.',
      ],
    });
    expect(existsSync(join(home, '.loadout', 'library', 'skills', 'safe', 'SKILL.md'))).toBe(true);
  });

  it('reports unreadable configs without leaking parse errors or treating the scan as complete', async () => {
    file(join(home, 'claude-custom', '.claude.json'), '{ "TOKEN": "TOP-SECRET", broken');
    const result = await audit(project);
    expect(result.hosts[0]!.warnings.length).toBeGreaterThan(0);
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET');
    expect(result.caveats.join(' ')).toContain('Claude Code can shorten or omit descriptions');
  });

  it('counts custom plugin command/agent files and direct Claude descriptions', async () => {
    const plugin = join(home, 'plugins', 'pack');
    file(join(plugin, 'extras', 'command.md'), '---\ndescription: command description\n---\nbody');
    file(join(plugin, 'extras', 'agent.md'), '---\nname: custom-agent\ndescription: agent description\n---\nbody');
    json(join(plugin, '.claude-plugin', 'plugin.json'), { commands: ['./extras/command.md'], agents: './extras/agent.md' });
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@market': [{ scope: 'user', installPath: plugin }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@market': true } });
    file(join(home, 'claude-custom', 'commands', 'user.md'), '---\ndescription: user command\n---\nbody');
    file(join(project, '.claude', 'agents', 'project.md'), '---\ndescription: project agent\n---\nbody');
    const host = (await audit(project)).hosts[0]!;
    expect(host.listings.map((s) => s.name).sort()).toEqual(['pack:command', 'pack:custom-agent', 'project', 'user']);
  });

  it('copies every host once, retaining colliding skill names and leaving host configs byte-identical', async () => {
    const roots = [join(home, 'claude-custom', 'skills'), join(home, 'codex-custom', 'skills'), join(home, '.config', 'opencode', 'skills'), join(home, '.cursor', 'skills')];
    for (const root of roots) skill(root, 'same');
    const configFile = join(home, '.cursor', 'mcp.json');
    json(configFile, { mcpServers: { tools: { env: { SECRET: 'do not print' } } } });
    const before = readFileSync(configFile);
    const result = await audit(project, true);
    expect(result.adopted?.added).toBe(4);
    expect(result.adopted?.updated).toBe(0);
    expect(readFileSync(configFile)).toEqual(before);
    expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toHaveLength(4);
  });

  it('never exposes invalid library MCP config values through CLI errors', () => {
    file(join(home, '.loadout', 'library', 'mcp.json'), '{"TOKEN":"TOP-SECRET",broken');
    const result = run('--json');
    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain('TOP-SECRET');
  });

  it('finds project-scoped plugins and Claude project MCP entries when invoked from a subdirectory', async () => {
    const plugin = join(home, 'plugins', 'project');
    skill(join(plugin, 'skills'), 'project-plugin');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@market': [{ scope: 'project', projectPath: project, installPath: plugin }] } });
    json(join(project, '.claude', 'settings.json'), { enabledPlugins: { 'pack@market': false } });
    json(join(home, 'claude-custom', '.claude.json'), { projects: { [project]: { mcpServers: { project: {} } } } });
    const nested = join(project, 'src');
    json(join(nested, '.claude', 'settings.json'), { enabledPlugins: { 'pack@market': true } });
    const host = (await audit(nested)).hosts[0]!;
    expect(host.skills.map((s) => s.name)).toEqual(['pack:project-plugin']);
    expect(host.servers.map((s) => s.name)).toEqual(['project']);
  });

  it('merges Codex project MCP tables, including overrides and disabled servers', async () => {
    file(join(home, 'codex-custom', 'config.toml'), '[mcp_servers.user]\ncommand="SECRET"\n[mcp_servers.overridden]\ncommand="SECRET"\n');
    file(join(project, '.codex', 'config.toml'), '[mcp_servers.project]\nurl="SECRET"\n[mcp_servers.overridden]\nenabled=false\n');
    const host = (await audit(project)).hosts.find((h) => h.host === 'Codex')!;
    expect(host.servers.map((s) => s.name).sort()).toEqual(['project', 'user']);
  });

  it('does not count a user skill twice when auditing outside a git repository', async () => {
    skill(join(home, '.claude', 'skills'), 'one');
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
    const host = (await audit(home)).hosts[0]!;
    expect(host.skills).toHaveLength(1);
  });

  it('includes loadout gateway definitions without executing a configured server', async () => {
    const sentinel = join(home, 'server-was-started');
    json(join(home, '.loadout', 'library', 'mcp.json'), { mcpServers: { canary: { gateway: true, command: process.execPath, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(sentinel)}, 'bad')`], env: { TOKEN: 'TOP-SECRET' } } } });
    const result = await audit(project);
    rmSync(join(home, '.loadout', 'library', 'mcp.json'));
    const bare = await audit(project);
    expect(result.loadout.toolTokens).toBeGreaterThan(bare.loadout.toolTokens);
    expect(existsSync(sentinel)).toBe(false);
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET');
  });

  it('counts plugin MCP config arrays without exposing connection settings', async () => {
    const plugin = join(home, 'plugins', 'pack');
    json(join(plugin, 'one.json'), { mcpServers: { one: { url: 'TOP-SECRET' } } });
    json(join(plugin, 'two.json'), { mcpServers: { two: { env: { KEY: 'TOP-SECRET' } } } });
    json(join(plugin, '.claude-plugin', 'plugin.json'), { mcpServers: ['./one.json', './two.json'] });
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@market': [{ scope: 'user', installPath: plugin }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@market': true } });
    const result = await audit(project);
    expect(result.hosts[0]!.servers.map((s) => s.name).sort()).toEqual(['plugin:pack:one', 'plugin:pack:two']);
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET');
  });

  it('counts overlapping default and custom plugin descriptions only once', async () => {
    const plugin = join(home, 'plugins', 'pack');
    file(join(plugin, 'commands', 'review.md'), '---\ndescription: Review code\n---\nbody');
    file(join(plugin, 'agents', 'nested', 'helper.md'), '---\ndescription: Help with code\n---\nbody');
    json(join(plugin, '.claude-plugin', 'plugin.json'), { commands: ['./commands/review.md'], agents: ['./agents/nested'] });
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@market': [{ scope: 'user', installPath: plugin }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@market': true } });
    const host = (await audit(project)).hosts[0]!;
    expect(host.listings.map((s) => s.name).sort()).toEqual(['pack:helper', 'pack:review']);
  });

  it('preserves disabled Codex servers through partial project overrides and permits explicit re-enabling', async () => {
    file(join(home, 'codex-custom', 'config.toml'), '[mcp_servers.off]\nenabled=false\n[mcp_servers.on]\nenabled=false\n');
    file(join(project, '.codex', 'config.toml'), '[mcp_servers.off]\ncommand="SECRET"\n[mcp_servers.on]\nenabled=true\n');
    const host = (await audit(project)).hosts.find((h) => h.host === 'Codex')!;
    expect(host.servers.map((s) => s.name)).toEqual(['on']);
  });

  it('reports adoption failures without printing filesystem paths derived from host sources', () => {
    skill(join(home, 'claude-custom', 'skills'), 'safe');
    file(join(home, '.loadout', 'library', 'skills', '.lock'), 'held');
    const result = run('--adopt');
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/adopt|copy/);
    expect(result.stderr).not.toContain(home);
  });

  it('discovers available synced plugins, generation folders and installed duplicates, honoring disables', async () => {
    const bucket = join(home, 'claude-custom', 'plugins', 'synced', 'account');
    json(join(bucket, 'manifest.json'), { plugins: [
      { name: 'sync', installationPreference: 'available' },
      { name: 'generation', installationPreference: 'available' },
      { name: 'disabled', installationPreference: 'available' },
      { name: 'hidden', installationPreference: 'unavailable' },
      { name: 'installed', installationPreference: 'available' },
    ] });
    for (const name of ['sync', 'generation~g2', 'disabled', 'hidden', 'installed']) skill(join(bucket, name, 'skills'), name);
    const installed = join(home, 'installed');
    skill(join(installed, 'skills'), 'installed');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'installed@market': [{ scope: 'user', installPath: installed }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'installed@market': true, disabled: false } });
    json(join(bucket, 'sync', '.mcp.json'), { mcpServers: { synced: { env: { KEY: 'TOP-SECRET' } } } });
    const result = await audit(project);
    expect(result.hosts[0]!.skills.map((s) => s.name).sort()).toEqual(['generation:generation~g2', 'installed:installed', 'sync:sync']);
    expect(result.hosts[0]!.servers.map((s) => s.name)).toEqual(['plugin:sync:synced']);
    expect(result.caveats.join(' ')).toMatch(/claude\.ai.*not counted/);
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET');
  });

  it('uses only the overridden Claude MCP location, or the home file without an override', async () => {
    json(join(home, '.claude.json'), { mcpServers: { old: {} } });
    json(join(home, 'claude-custom', '.claude.json'), { mcpServers: { current: {} } });
    expect((await audit(project)).hosts[0]!.servers.map((s) => s.name)).toEqual(['current']);
    vi.stubEnv('CLAUDE_CONFIG_DIR', '');
    expect((await audit(project)).hosts[0]!.servers.map((s) => s.name)).toEqual(['old']);
  });

  it('reports inventory only, with documented listing rules and short per-host summaries', async () => {
    skill(join(home, 'codex-custom', 'skills'), 'large', 'x'.repeat(8100));
    skill(join(home, 'codex-custom', 'skills'), 'small', 'abcd');
    const result = await audit(project);
    const host = result.hosts.find((h) => h.host === 'Codex')!;
    expect(host.descriptionCharacters).toBe(8118);
    expect(host.estimatedTokens).toBe(2030);
    expect(host).not.toHaveProperty('budget');
    expect(host.skills[0]).not.toHaveProperty('listingCharacters');
    expect(result.summary).toMatch(/cap|truncate/);
    expect(result.summary).not.toMatch(/per request|loadout/i);
    expect(result.summary.split('\n')).toHaveLength(4);
    expect(result.summary).toContain('Codex: 2 skills found, ~2,030 inventory tokens before listing caps');
    expect(result.summary).toContain('MCP schemas not counted');
    expect(result.summary).toContain('0 MCP servers configured');
    expect(formatAudit(result)).toContain('0 MCP servers configured');
    expect(result.caveats.join(' ')).toContain('Servers awaiting authentication add no tools');
    expect(formatAudit(result)).not.toMatch(/tokens\/request|tokens per request|at most.*fit|16,000/);
    expect(formatAudit(result)).toContain('Codex CLI 0.176.0 and later lists names and locations by default');
    expect(result.caveats.join(' ')).toMatch(/bundled skills.*claude\.ai connectors.*not counted/i);
  });

  it('keeps overlapping host inventories without copying restricted sources through another host', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', '');
    vi.stubEnv('CODEX_HOME', '');
    const root = join(home, '.claude', 'skills');
    skill(root, 'short');
    skill(root, 'hidden');
    skill(join(project, '.claude', 'skills'), 'private');
    file(join(root, 'manual', 'SKILL.md'), '---\nname: manual\ndisable-model-invocation: true\n---\nmanual body');
    json(join(home, '.claude', 'settings.json'), { skillOverrides: { short: 'name-only', hidden: 'off' } });
    json(join(project, '.claude', 'settings.local.json'), { skillOverrides: { private: 'user-invocable-only' } });
    skill(join(home, '.codex', 'skills'), 'disabled');
    file(join(home, '.codex', 'config.toml'), '[[skills.config]]\npath = "skills/disabled/SKILL.md"\nenabled = false\n');
    const shared = join(project, '.agents', 'skills');
    skill(shared, 'active');
    skill(shared, 'blocked');
    const alias = join(home, '.codex', 'skills', 'alias');
    symlinkSync(join(shared, 'blocked'), alias, process.platform === 'win32' ? 'junction' : 'dir');
    file(join(project, '.codex', 'config.toml'), `[[skills.config]]\npath = ${JSON.stringify(alias)}\nenabled = false\n`);
    const result = await audit(project, true);
    const names = result.hosts.map(h => h.skills.map(s => s.name).sort());
    expect(names[0]).toEqual(['short']);
    expect(names[1]).toEqual(['active']);
    expect(names[2]).toContain('private');
    expect(names[3]).toEqual(['active', 'blocked', 'disabled', 'hidden', 'manual', 'private', 'short']);
    expect(result.adopted).toEqual({ added: 2, updated: 0, skipped: 5 });
    expect(result.loadout.pickedSkills).toBe(2);
    expect(formatAudit(result)).toMatch(/skipped 5.*restricted/i);
    expect(result.disable?.claude.settings).toEqual([]);
    expect(result.disable?.codex.skills).toEqual([{ path: join(shared, 'active', 'SKILL.md'), enabled: false }]);
    const library = join(home, '.loadout', 'library');
    expect(readdirSync(join(library, 'skills')).sort()).toEqual(['active', 'short']);
    expect(addSkills(join(root, 'manual'), library).added).toEqual(['manual']);
  });

  it('refreshes only the original local copies after hiding, including a parent add and a new manual flag', async () => {
    const root = join(home, 'claude-custom', 'skills');
    skill(root, 'hidden');
    skill(root, 'changed');
    const library = join(home, '.loadout', 'library');
    expect((await audit(project, true)).adopted?.added).toBe(2);
    const shared = join(project, '.agents', 'skills');
    skill(shared, 'disabled');
    expect(addSkills(shared, library).added).toEqual(['disabled']);
    file(join(project, '.codex', 'config.toml'), '[[skills.config]]\npath = "../.agents/skills/disabled"\nenabled = false\n');
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'user-invocable-only' } });
    skill(join(project, '.claude', 'skills'), 'hidden', 'different source');
    skill(root, 'hidden', 'updated');
    skill(shared, 'disabled', 'updated');
    file(join(root, 'changed', 'SKILL.md'), '---\nname: changed\ndisable-model-invocation: true\n---\nnow manual');
    const result = await audit(project, true);
    expect(result.adopted).toEqual({ added: 0, updated: 3, skipped: 1 });
    const dest = join(library, 'skills');
    expect(readdirSync(dest).sort()).toEqual(['changed', 'disabled', 'hidden']);
    expect(parseSkill(join(dest, 'hidden'))?.description).toBe('updated');
    expect(parseSkill(join(dest, 'disabled'))).toMatchObject({ description: 'updated', origin: shared });
    expect(parseSkill(join(dest, 'changed'))?.disableModelInvocation).toBe(true);
    expect(addSkills(shared, library).updated).toEqual(['disabled']);
  });

  it('updates a parent add through a linked .agents home when the source becomes manual', async () => {
    const agents = join(home, 'dotfiles', 'agents');
    skill(join(agents, 'skills'), 'changed');
    symlinkSync(agents, join(home, '.agents'), process.platform === 'win32' ? 'junction' : 'dir');
    const root = join(home, '.agents', 'skills');
    const library = join(home, '.loadout', 'library');
    expect(addSkills(root, library).added).toEqual(['changed']);
    file(join(root, 'changed', 'SKILL.md'), '---\nname: changed\ndisable-model-invocation: true\n---\nnow manual');
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 1, skipped: 0 });
    expect(parseSkill(join(library, 'skills', 'changed'))).toMatchObject({ origin: root, disableModelInvocation: true });
  });

  it('refreshes both copies when the skill and its parent were added before it became manual', async () => {
    const root = join(home, 'claude-custom', 'skills');
    const library = join(home, '.loadout', 'library');
    skill(root, 'changed');
    addSkills(root, library);
    addSkills(join(root, 'changed'), library);
    file(join(root, 'changed', 'SKILL.md'), '---\nname: changed\ndisable-model-invocation: true\n---\nnow manual');
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 2, skipped: 0 });
    const dest = join(library, 'skills');
    for (const dir of readdirSync(dest)) expect(parseSkill(join(dest, dir))?.disableModelInvocation).toBe(true);
  });

  it.each(['skill', 'root', 'linked parent'])('recognizes a restricted Claude %s alias without importing through a link or suppressing unrelated names', async (kind) => {
    const root = join(home, 'claude-custom', 'skills');
    if (kind === 'linked parent') {
      const agents = join(home, 'dotfiles', 'agents');
      mkdirSync(agents, { recursive: true });
      symlinkSync(agents, join(home, '.agents'), process.platform === 'win32' ? 'junction' : 'dir');
    }
    const shared = join(home, '.agents', 'skills');
    skill(shared, 'hidden');
    skill(join(project, '.agents', 'skills'), 'hidden', 'unrelated');
    const alias = kind === 'root' ? root : join(root, 'alias');
    mkdirSync(dirname(alias), { recursive: true });
    symlinkSync(kind === 'root' ? shared : join(shared, 'hidden'), alias, process.platform === 'win32' ? 'junction' : 'dir');
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off' } });
    const result = await audit(project, true);
    expect(result.hosts[0]!.skills).toHaveLength(0);
    expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(parseSkill(join(home, '.loadout', 'library', 'skills', 'hidden'))?.description).toBe('unrelated');
  });

  it.each(['off', 'user-invocable-only'])('respects Claude %s across a linked group containing linked skills', async (visibility) => {
    const shared = join(home, '.agents', 'skills');
    const group = join(home, 'dotfiles', 'group');
    const root = join(project, '.claude', 'skills');
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    skill(shared, 'hidden');
    skill(shared, 'visible');
    skill(group, 'only-in-group');
    mkdirSync(root, { recursive: true });
    const target = join(shared, 'hidden');
    symlinkSync(process.platform === 'win32' ? target.toUpperCase() : target, join(group, 'alias'), link);
    symlinkSync(group, join(root, 'shared'), link);
    symlinkSync(root, join(group, 'cycle'), link);
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { hidden: visibility } });
    const result = await audit(project, true);
    expect(result.hosts[0]!.skills).toEqual([]);
    expect(result.hosts[1]!.skills.map(s => s.name).sort()).toEqual(['hidden', 'visible']);
    expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toEqual(['visible']);
  });

  it('respects a hidden skill whose Claude link is named like a build folder', async () => {
    const shared = join(home, '.agents', 'skills');
    const root = join(home, 'claude-custom', 'skills');
    skill(shared, 'hidden');
    mkdirSync(root, { recursive: true });
    symlinkSync(join(shared, 'hidden'), join(root, 'build'), process.platform === 'win32' ? 'junction' : 'dir');
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off' } });
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
  });

  it('respects a hidden skill in a linked group whose folder and link are named like build output', async () => {
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    const group = join(home, 'dotfiles', 'build');
    skill(group, 'hidden');
    for (const [target, path] of [[group, join(home, 'claude-custom', 'skills', 'build')], [join(group, 'hidden'), join(home, '.agents', 'skills', 'hidden')]] as const) {
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(target, path, link);
    }
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off' } });
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
  });

  it.each<[string, string[], () => void]>([
    ['malformed Claude settings', ['codex-only'], () => file(join(home, 'claude-custom', 'settings.json'), '{ "skillOverrides": { "claude-only": "off" } broken')],
    ['oversized project Claude settings', ['codex-only'], () => file(join(project, '.claude', 'settings.local.json'), ' '.repeat(4 * 1024 * 1024 + 1))],
    ['a linked folder in place of Claude settings', ['codex-only'], () => {
      mkdirSync(join(home, 'dotfiles'));
      symlinkSync(join(home, 'dotfiles'), join(home, 'claude-custom', 'settings.json'), process.platform === 'win32' ? 'junction' : 'dir');
    }],
    ['a malformed Codex config', ['claude-only'], () => file(join(home, 'codex-custom', 'config.toml'), 'skills = [broken')],
    ['a malformed project Codex config', ['claude-only'], () => file(join(project, '.codex', 'config.toml'), 'skills = [broken')],
  ])('withholds new copies of a host\'s skills under %s, but refreshes earlier ones', async (_, added, spoil) => {
    const shared = join(home, '.agents', 'skills'), claude = join(home, 'claude-custom', 'skills');
    skill(claude, 'claude-only');
    skill(shared, 'codex-only');
    // Listed by both hosts, for Claude only through a link.
    skill(shared, 'both');
    symlinkSync(join(shared, 'both'), join(claude, 'both'), process.platform === 'win32' ? 'junction' : 'dir');
    skill(shared, 'earlier');
    const library = join(home, '.loadout', 'library');
    addSkills(join(shared, 'earlier'), library);
    skill(shared, 'earlier', 'changed');
    spoil();
    const result = await audit(project, true);
    expect(readdirSync(join(library, 'skills')).sort()).toEqual([...added, 'earlier'].sort());
    expect(parseSkill(join(library, 'skills', 'earlier'))?.description).toBe('changed');
    expect(result.caveats.join(' ')).toContain('host settings that could not be read');
    // Still counted: only copying is held back.
    expect(result.hosts[0]!.skills.map((s) => s.name)).toEqual(['claude-only']);
    expect(result.hosts[1]!.skills.map((s) => s.name).sort()).toEqual(['both', 'codex-only', 'earlier']);
  });

  it('withholds plugin skills too when an unread settings file could disable the plugin', async () => {
    const plugin = join(home, 'plugins', 'pack');
    skill(join(plugin, 'skills'), 'from-plugin');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@market': [{ scope: 'user', installPath: plugin }] } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@market': true } });
    file(join(project, '.claude', 'settings.local.json'), '{ "enabledPlugins": { "pack@market": false } broken');
    const result = await audit(project, true);
    expect(result.hosts[0]!.skills.map((s) => s.name)).toEqual(['pack:from-plugin']);
    expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
  });

  // Root can search any folder, so the case does not exist there.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0).each([
    { folder: '.codex', restrict: () => file(join(project, '.codex', 'config.toml'), '[[skills.config]]\npath = "../.agents/skills/shared"\nenabled = false\n') },
    { folder: '.claude', restrict: () => {
      json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { shared: 'off' } });
      mkdirSync(join(project, '.claude', 'skills'), { recursive: true });
      symlinkSync(join(project, '.agents', 'skills', 'shared'), join(project, '.claude', 'skills', 'shared'));
    } },
  ])('withholds new copies when the project\'s $folder folder cannot be searched', async ({ folder, restrict }) => {
    skill(join(project, '.agents', 'skills'), 'shared');
    restrict();
    chmodSync(join(project, folder), 0);
    try {
      const result = await audit(project, true);
      expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
      expect(result.hosts[1]!.skills.map((s) => s.name)).toEqual(['shared']);
    } finally {
      chmodSync(join(project, folder), 0o700);
    }
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0).each(['another folder', 'its own folder'])('withholds a hidden skill whose Claude link cannot be reached through %s', async (through) => {
    const source = join(home, '.agents', 'skills', 'shared');
    const links = join(home, 'claude-custom', 'skills');
    skill(dirname(source), 'shared');
    skill(links, 'visible');
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { shared: 'off' } });
    const locked = through === 'its own folder' ? join(links, 'shared') : join(home, 'locked');
    mkdirSync(locked);
    if (through === 'its own folder') symlinkSync(join(source, 'SKILL.md'), join(locked, 'SKILL.md'));
    else {
      symlinkSync(source, join(locked, 'shared'));
      symlinkSync(join(locked, 'shared'), join(links, 'shared'));
    }
    // Readable but not searchable: its names can be listed, nothing in it can be reached.
    chmodSync(locked, 0o600);
    try {
      const result = await audit(project, true);
      expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 1 });
      expect(result.hosts[0]!.skills.map((s) => s.name)).toEqual(['visible']);
      expect(result.hosts[0]!.warnings.join(' ')).toContain('Could not check all Claude aliases');
    } finally {
      chmodSync(locked, 0o700);
    }
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('fails an add that cannot reach a folder, but not one with a looping manifest link', () => {
    const pack = join(home, 'pack');
    const library = join(home, '.loadout', 'library');
    for (const name of ['good', 'sealed']) skill(pack, name);
    skill(join(pack, 'loop'), 'nested');
    symlinkSync('SKILL.md', join(pack, 'loop', 'SKILL.md'));
    chmodSync(join(pack, 'sealed'), 0);
    try {
      expect(() => addSkills(pack, library)).toThrow('EACCES');
    } finally {
      chmodSync(join(pack, 'sealed'), 0o700);
    }
    rmSync(join(pack, 'sealed'), { recursive: true });
    expect(addSkills(pack, library).added.sort()).toEqual(['good', 'nested']);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('warns about a skill folder that cannot be reached, and counts its siblings', async () => {
    const skills = join(home, 'claude-custom', 'skills');
    for (const name of ['sealed', 'visible']) skill(skills, name);
    chmodSync(join(skills, 'sealed'), 0o600);
    try {
      const [host] = (await audit(project)).hosts;
      expect(host!.skills.map((s) => s.name)).toEqual(['visible']);
      expect(host!.warnings.join(' ')).toContain('cannot be resolved');
    } finally {
      chmodSync(join(skills, 'sealed'), 0o700);
    }
  });

  it('withholds the source of a disabled Codex manifest link when the Codex scan is cut short', async () => {
    const claude = join(home, 'claude-custom', 'skills');
    const links = join(home, 'codex-custom', 'skills');
    skill(claude, 'claude-only');
    for (const name of ['linked', 'one', 'two', 'three']) mkdirSync(join(links, name), { recursive: true });
    symlinkSync(join(claude, 'claude-only', 'SKILL.md'), join(links, 'linked', 'SKILL.md'));
    file(join(home, 'codex-custom', 'config.toml'), '[[skills.config]]\npath = "skills/linked/SKILL.md"\nenabled = false\n');
    const limit = LIMITS.discoveryEntries;
    try {
      LIMITS.discoveryEntries = 2;
      const result = await audit(project, true);
      expect(result.hosts[1]!.warnings.join(' ')).toContain('could not be fully scanned');
      expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
    } finally {
      LIMITS.discoveryEntries = limit;
    }
  });

  it('does not adopt a skill that turns manual while it is copied, but still refreshes one', () => {
    const source = join(home, 'source', 'changing');
    const library = join(home, '.loadout', 'library');
    // The copy starts by making its staging folder.
    const mkdir = fs.mkdirSync;
    const change = vi.spyOn(fs, 'mkdirSync').mockImplementation((...args) => {
      if (basename(String(args[0])).startsWith('.staging-')) file(join(source, 'SKILL.md'), '---\nname: changing\ndisable-model-invocation: true\n---\nnow manual');
      return mkdir(...args);
    });
    syncBuiltinESMExports();
    try {
      skill(dirname(source), 'changing');
      expect(addSkills(source, library, { adopt: 'visible' })).toMatchObject({ added: [], skipped: [{ reason: 'restricted' }] });
      expect(readdirSync(join(library, 'skills'))).toEqual([]);
      skill(dirname(source), 'changing');
      expect(addSkills(source, library).added).toEqual(['changing']);
      expect(addSkills(source, library, { adopt: 'visible' }).updated).toEqual(['changing']);
    } finally {
      change.mockRestore();
      syncBuiltinESMExports();
    }
  });

  it('adopts a linked skill whose own folder is named like build output', async () => {
    skill(join(home, 'elsewhere'), 'build');
    skill(join(home, 'elsewhere', 'build'), 'dist');
    mkdirSync(join(home, '.agents', 'skills'), { recursive: true });
    symlinkSync(join(home, 'elsewhere', 'build'), join(home, '.agents', 'skills', 'build'), process.platform === 'win32' ? 'junction' : 'dir');
    expect((await audit(project, true)).adopted).toEqual({ added: 1, updated: 0, skipped: 0 });
    expect(readdirSync(join(home, '.loadout', 'library', 'skills', 'build')).sort()).toEqual(['.loadout-source.json', 'SKILL.md']);
  });

  it('withholds a new copy whose manifest cannot be read once it is copied', () => {
    const source = join(home, 'source', 'changing');
    const library = join(home, '.loadout', 'library');
    skill(dirname(source), 'changing');
    // The copy starts by making its staging folder.
    const mkdir = fs.mkdirSync;
    const change = vi.spyOn(fs, 'mkdirSync').mockImplementation((...args) => {
      if (basename(String(args[0])).startsWith('.staging-')) file(join(source, 'SKILL.md'), `---\ndisable-model-invocation: true\n---\n${'x'.repeat(LIMITS.manifestBytes)}`);
      return mkdir(...args);
    });
    syncBuiltinESMExports();
    try {
      expect(addSkills(source, library, { adopt: 'visible' })).toMatchObject({ added: [], skipped: [{ path: '.' }] });
      expect(readdirSync(join(library, 'skills'))).toEqual([]);
    } finally {
      change.mockRestore();
      syncBuiltinESMExports();
    }
  });

  it.each(['inside', 'is'])('respects a hidden skill that %s a linked node_modules, whatever else links to it', async (place) => {
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    const modules = join(home, 'elsewhere', 'node_modules');
    const root = join(home, 'claude-custom', 'skills');
    const shared = join(home, '.agents', 'skills');
    for (const dir of [root, shared]) mkdirSync(dir, { recursive: true });
    symlinkSync(modules, join(root, 'node_modules'), link);
    if (place === 'inside') {
      skill(modules, 'hidden');
      symlinkSync(modules, join(root, 'tools'), link);
    } else skill(dirname(modules), 'node_modules');
    symlinkSync(place === 'inside' ? join(modules, 'hidden') : modules, join(shared, 'hidden'), link);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off', node_modules: 'off' } });
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
  });

  // Windows keeps the casing a junction was made with, which need not be the one on disk.
  it.each(process.platform === 'win32' ? [['node_modules', 'NODE_MODULES'], ['NODE_MODULES', 'node_modules']] : [['node_modules', 'node_modules']])('does not search dependencies through a linked node_modules (%s on disk, linked as %s)', async (onDisk, linked) => {
    const repo = join(home, '.agents', 'skills', 'repo');
    skill(repo, 'own');
    skill(join(home, 'elsewhere', onDisk!), 'dependency');
    symlinkSync(join(home, 'elsewhere', linked!), join(repo, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    expect((await audit(project)).hosts[1]!.skills.map((s) => s.name)).toEqual(['own']);
  });

  it('warns and withholds new copies matching hidden names on an incomplete alias scan', async () => {
    const shared = join(home, '.agents', 'skills');
    const root = join(home, 'claude-custom', 'skills');
    const group = join(home, 'dotfiles', 'group');
    skill(shared, 'hidden');
    skill(shared, 'visible');
    skill(group, 'first');
    skill(group, 'second');
    mkdirSync(root, { recursive: true });
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(join(shared, 'hidden'), join(group, 'alias'), link);
    symlinkSync(group, join(root, 'shared'), link);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off' } });
    const limit = LIMITS.discoveryEntries;
    try {
      LIMITS.discoveryEntries = 2;
      const result = await audit(project, true);
      expect(result.hosts[0]!.warnings.join(' ')).toMatch(/aliases.*hidden names/);
      expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toEqual(['visible']);
    } finally {
      LIMITS.discoveryEntries = limit;
    }
  });

  it.each([
    ['off', 'a renamed folder', (shared: string, root: string) => symlinkSync(join(shared, 'hidden', 'SKILL.md'), join(root, 'renamed', 'SKILL.md'))],
    ['user-invocable-only', 'a linked group and a chain of links', (shared: string, root: string) => {
      const group = join(home, 'dotfiles', 'group');
      const target = join(shared, 'hidden', 'SKILL.md');
      mkdirSync(join(group, 'renamed'), { recursive: true });
      symlinkSync(process.platform === 'win32' ? target.toUpperCase() : target, join(group, 'hop.md'));
      symlinkSync(join(group, 'hop.md'), join(group, 'renamed', 'SKILL.md'));
      symlinkSync(group, join(root, 'group'), process.platform === 'win32' ? 'junction' : 'dir');
    }],
  ] as const)('respects Claude %s when only the manifest is linked through %s', async (visibility, _layout, alias) => {
    const shared = join(home, '.agents', 'skills');
    const root = join(home, 'claude-custom', 'skills');
    const library = join(home, '.loadout', 'library');
    skill(shared, 'hidden');
    skill(join(project, '.agents', 'skills'), 'hidden', 'unrelated');
    mkdirSync(join(root, 'renamed'), { recursive: true });
    alias(shared, root);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: visibility } });
    const result = await audit(project, true);
    expect(result.hosts[0]!.skills).toEqual([]);
    expect(result.hosts[1]!.skills.map(s => s.description).sort()).toEqual(['abcd', 'unrelated']);
    expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(parseSkill(join(library, 'skills', 'hidden'))?.description).toBe('unrelated');
    // Only new copies are withheld: a deliberate add still works, and adoption then refreshes it.
    expect(addSkills(join(shared, 'hidden'), library).added).toHaveLength(1);
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 2, skipped: 0 });
  });

  it.each(['another file in the source', 'a separate package', 'name-only'])('does not withhold a source for a linked Claude manifest: %s', async (control) => {
    const shared = join(home, '.agents', 'skills');
    skill(shared, 'hidden');
    const target = control === 'another file in the source' ? join(shared, 'hidden', 'template', 'SKILL.md')
      : control === 'a separate package' ? join(home, 'elsewhere', 'hidden', 'SKILL.md') : join(shared, 'hidden', 'SKILL.md');
    if (control !== 'name-only') skill(dirname(dirname(target)), basename(dirname(target)));
    const link = join(home, 'claude-custom', 'skills', 'hidden', 'SKILL.md');
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(target, link);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: control === 'name-only' ? 'name-only' : 'off' } });
    expect((await audit(project, true)).adopted).toEqual({ added: 1, updated: 0, skipped: 0 });
  });

  it('withholds the source of a disabled Codex manifest link without changing the Codex inventory', async () => {
    const shared = join(project, '.agents', 'skills');
    const claude = join(home, 'claude-custom', 'skills');
    const links = join(home, 'codex-custom', 'skills');
    const config: string[] = [];
    for (const [root, name] of [[shared, 'listed'], [shared, 'reenabled'], [claude, 'claude-only'], [claude, 'link-enabled']] as const) {
      skill(root, name);
      mkdirSync(join(links, name), { recursive: true });
      symlinkSync(join(root, name, 'SKILL.md'), join(links, name, 'SKILL.md'));
      config.push(`[[skills.config]]\npath = ${JSON.stringify(join(links, name, 'SKILL.md'))}\nenabled = ${name === 'link-enabled'}\n`);
    }
    // An entry for the source itself is more specific than one for a link to it.
    config.push(`[[skills.config]]\npath = ${JSON.stringify(join(shared, 'reenabled'))}\nenabled = true\n`);
    file(join(home, 'codex-custom', 'config.toml'), config.join(''));
    const result = await audit(project, true);
    expect(result.hosts[1]!.skills.map(s => s.name).sort()).toEqual(['listed', 'reenabled']);
    expect(result.adopted).toEqual({ added: 2, updated: 0, skipped: 2 });
    expect(readdirSync(join(home, '.loadout', 'library', 'skills')).sort()).toEqual(['link-enabled', 'reenabled']);
  });

  describe.runIf(process.platform === 'win32')('links to a network path', () => {
    const share = '\\\\server.invalid\\share';
    let links: string[];
    let denied: string[];
    let contacts: string[];
    let spies: { mockRestore(): void }[];
    function toShare(path: string, type: 'file' | 'dir', target = share) {
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(target, path, type);
      links.push(path);
    }
    // Records a call that would reach the server and fails it, so that not even a broken build contacts anything.
    function guard(owner: unknown, name: string, follows = true) {
      const target = owner as Record<string, (...args: unknown[]) => unknown>;
      const original = target[name]!;
      const spy = vi.spyOn(target, name).mockImplementation((...args) => {
        const path = String(args[0]);
        if (denied.includes(path)) throw new Error('EPERM');
        if (path.startsWith('\\\\') || links.some(link => path.startsWith(link + '\\') || (follows && path === link))) {
          contacts.push(`${name} ${path}`);
          if (name === 'existsSync') return false;
          throw new Error('ENOENT');
        }
        return original(...args);
      });
      spies.push(spy);
      return spy;
    }
    function watch() {
      const native = guard(fs.realpathSync, 'native') && fs.realpathSync.native;
      Object.assign(guard(fs, 'realpathSync'), { native });
      for (const name of ['existsSync', 'openSync', 'statSync', 'readFileSync', 'readdirSync']) guard(fs, name);
      guard(fs, 'lstatSync', false);
      guard(fs, 'readlinkSync', false);
      syncBuiltinESMExports();
    }
    beforeEach(() => {
      links = []; denied = []; contacts = []; spies = [];
    });
    afterEach(() => {
      for (const spy of spies.reverse()) spy.mockRestore();
      syncBuiltinESMExports();
    });

    it('does not follow a linked manifest, and keeps what other links prove', async () => {
      const shared = join(home, '.agents', 'skills');
      const claude = join(home, 'claude-custom', 'skills');
      for (const name of ['proven', 'hidden', 'visible', 'sealed']) skill(shared, name);
      mkdirSync(join(claude, 'proven'), { recursive: true });
      symlinkSync(join(shared, 'proven', 'SKILL.md'), join(claude, 'proven', 'SKILL.md'), 'file');
      toShare(join(claude, 'hidden', 'SKILL.md'), 'file', join(share, 'SKILL.md'));
      toShare(join(home, 'offsite'), 'dir');
      toShare(join(home, 'codex-custom', 'skills', 'away', 'SKILL.md'), 'file', join(home, 'offsite', 'SKILL.md'));
      // Windows can refuse even metadata of a protected target; that must not end the scan of its siblings.
      denied = [join(home, 'denied', 'SKILL.md'), join(shared, 'sealed', 'SKILL.md')];
      mkdirSync(join(shared, 'blocked'));
      symlinkSync(denied[0]!, join(shared, 'blocked', 'SKILL.md'), 'file');
      json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off', proven: 'off' } });
      file(join(home, 'codex-custom', 'config.toml'), '[[skills.config]]\npath = "skills/away"\nenabled = false\n');
      watch();
      const result = await audit(project, true);
      expect(contacts).toEqual([]);
      expect(result.hosts[0]!.warnings.join(' ')).toMatch(/manifest was skipped.*all Claude links/);
      expect(result.hosts[1]!.warnings.join(' ')).toMatch(/manifest was skipped.*disabled Codex manifest links/);
      expect(result.adopted).toEqual({ added: 2, updated: 0, skipped: 1 });
      expect(readdirSync(join(home, '.loadout', 'library', 'skills')).sort()).toEqual(['hidden', 'visible']);
      expect(addSkills(claude, join(home, '.loadout', 'library')).skipped.map(s => s.path)).toEqual(['hidden', 'proven']);
      expect(contacts).toEqual([]);
    });

    it('does not follow links, or paths in config files, that a project supplies', async () => {
      const codex = join(project, '.agents', 'skills');
      skill(codex, 'local');
      toShare(join(codex, 'folder'), 'dir');
      toShare(join(codex, 'relay.md'), 'file', join(codex, 'folder', 'SKILL.md'));
      toShare(join(codex, 'local', '.loadout-source.json'), 'file', join(share, 'x.json'));
      toShare(join(project, '.claude'), 'dir');
      toShare(join(project, '.cursor', 'skills'), 'dir');
      toShare(join(project, '.mcp.json'), 'file', join(share, 'mcp.json'));
      toShare(join(project, 'opencode.json'), 'file', join(share, 'opencode.json'));
      file(join(project, '.codex', 'config.toml'), `[[skills.config]]\npath = ${JSON.stringify(join(share, 'x', 'SKILL.md'))}\nenabled = false\n`);
      rmSync(join(project, '.git'), { recursive: true });
      toShare(join(project, '.git'), 'file', join(share, 'git'));
      watch();
      const result = await audit(project, true);
      expect(contacts).toEqual([]);
      expect(result.hosts[1]!.skills.map(s => s.name)).toEqual(['local']);
      expect(result.adopted).toEqual({ added: 1, updated: 0, skipped: 0 });
      for (const host of result.hosts) expect(host.warnings.join(' ')).toMatch(/network path/);
      expect(result.hosts[0]!.warnings.join(' ')).toMatch(/Could not read project MCP config/);
    });

    it.each(['folder', 'parent'])('does not follow an earlier import whose %s became a link', async (kind) => {
      const vendor = join(project, 'vendor');
      const library = join(home, '.loadout', 'library');
      skill(vendor, 'foo');
      addSkills(join(vendor, 'foo'), library);
      rmSync(vendor, { recursive: true });
      toShare(kind === 'folder' ? join(vendor, 'foo') : vendor, 'dir');
      skill(join(project, '.agents', 'skills'), 'foo', 'another source');
      watch();
      expect((await audit(project, true)).adopted).toEqual({ added: 1, updated: 0, skipped: 0 });
      expect(contacts).toEqual([]);
    });

    it('does not follow a plugin installation that became a link', async () => {
      const plugin = join(project, 'tools', 'plugin');
      toShare(dirname(plugin), 'dir');
      json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: { 'pack@one': [{ scope: 'user', installPath: plugin }] } });
      json(join(project, '.claude', 'settings.json'), { enabledPlugins: { 'pack@one': true } });
      watch();
      expect((await audit(project)).hosts[0]!.warnings.join(' ')).toMatch(/enabled plugin has no readable installation/);
      expect(contacts).toEqual([]);
    });

    it.each(['network path', 'link loop'])('warns about a %s in config.toml', async (kind) => {
      const loop = join(project, 'loop');
      symlinkSync(loop, loop, 'file');
      file(join(project, '.codex', 'config.toml'), `[[skills.config]]\npath = ${JSON.stringify(kind === 'link loop' ? loop : join(share, 'x'))}\nenabled = false\n`);
      watch();
      expect((await audit(project)).hosts[1]!.warnings.join(' ')).toMatch(/config\.toml.*network path or could not be resolved/);
      expect(contacts).toEqual([]);
    });

    it('honours a disabled manifest link in a Codex home that is itself on a share', async () => {
      const local = join(home, 'codex-custom');
      const target = join(home, 'claude-custom', 'skills', 'claude-only', 'SKILL.md');
      skill(join(home, 'claude-custom', 'skills'), 'claude-only');
      mkdirSync(join(local, 'skills', 'linked'), { recursive: true });
      symlinkSync(target, join(local, 'skills', 'linked', 'SKILL.md'), 'file');
      file(join(local, 'config.toml'), '[[skills.config]]\npath = "skills/linked/SKILL.md"\nenabled = false\n');
      vi.stubEnv('CODEX_HOME', share);
      // The local folder stands in for the share in every call, and in the paths it returns.
      const swap = (value: unknown, from: string, to: string) => typeof value === 'string' && value.toLowerCase().startsWith(from.toLowerCase()) ? to + value.slice(from.length) : value;
      const map = (owner: unknown, name: string) => {
        const calls = owner as Record<string, (...args: unknown[]) => unknown>;
        const original = calls[name]!;
        const spy = vi.spyOn(calls, name).mockImplementation((path, ...rest) => swap(original(swap(path, share, local), ...rest), local, share));
        spies.push(spy);
        return spy;
      };
      const native = map(fs.realpathSync, 'native') && fs.realpathSync.native;
      Object.assign(map(fs, 'realpathSync'), { native });
      for (const name of ['existsSync', 'openSync', 'statSync', 'readFileSync', 'readdirSync', 'lstatSync', 'readlinkSync']) map(fs, name);
      syncBuiltinESMExports();
      expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
    });

    it('leaves linked project files out of the repo signals', () => {
      toShare(join(project, 'package.json'), 'file', join(share, 'package.json'));
      toShare(join(project, 'go.mod'), 'file', join(share, 'go.mod'));
      // Windows follows these to the same server, but Node does not report them as \\\\server paths.
      toShare(join(project, 'Gemfile'), 'file', '\\\\?\\GLOBAL\\UNC\\server.invalid\\share\\Gemfile');
      toShare(join(project, 'pyproject.toml'), 'file', '\\\\?\\GLOBALROOT\\Device\\Mup\\server.invalid\\share\\pyproject.toml');
      file(join(project, 'Cargo.toml'), '');
      watch();
      expect(repoSignals(project).dependencies).toEqual(['Cargo.toml']);
      expect(contacts).toEqual([]);
    });

    it('still reads a project the user opened through a link to a share', () => {
      const opened = join(home, 'opened');
      file(join(project, 'package.json'), '{"dependencies":{"vite":"1"}}');
      symlinkSync(project, opened, 'junction');
      // A local folder stands in for the share; only the link's metadata names a server.
      const readlink = fs.readlinkSync;
      spies.push(vi.spyOn(fs, 'readlinkSync').mockImplementation(((path: string) => path === opened ? share : readlink(path)) as never));
      syncBuiltinESMExports();
      expect(repoSignals(opened).dependencies).toEqual(['vite']);
    });

    it('does not reach the network through a folder link inside a skill', () => {
      const root = join(home, 'skills');
      skill(root, 'one');
      toShare(join(root, 'one', 'refs'), 'dir');
      watch();
      expect(() => readConfined(join(root, 'one'), 'refs/a.md', 1000)).toThrow('no such file in the skill');
      expect(contacts).toEqual([]);
    });
  });

  it('allows the share a path is already on, but no other, and nothing it cannot resolve', () => {
    if (process.platform !== 'win32') return expect(leadsToNetwork('//server/share/x')).toBe(false);
    const loop = join(home, 'loop');
    symlinkSync(loop, loop, 'file');
    expect(leadsToNetwork(loop)).toBe(true);
    const spy = vi.spyOn(fs, 'lstatSync').mockReturnValue(undefined as never);
    syncBuiltinESMExports();
    try {
      expect(leadsToNetwork('\\\\server.invalid\\share\\repo\\.mcp.json')).toBe(false);
      expect(leadsToNetwork('\\\\server.invalid\\share\\x', '\\\\SERVER.invalid\\share\\repo')).toBe(false);
      expect(leadsToNetwork('\\\\other.invalid\\share\\x', '\\\\server.invalid\\share\\repo')).toBe(true);
      expect(leadsToNetwork('\\\\server.invalid\\share\\x', project)).toBe(true);
    } finally {
      spy.mockRestore();
      syncBuiltinESMExports();
    }
  });

  it('keeps proven Codex restrictions when another manifest cannot be resolved', async () => {
    const claude = join(home, 'claude-custom', 'skills');
    const links = join(home, 'codex-custom', 'skills');
    const config: string[] = [];
    for (const name of ['gone', 'kept']) {
      skill(claude, name);
      mkdirSync(join(links, name), { recursive: true });
      symlinkSync(join(claude, name, 'SKILL.md'), join(links, name, 'SKILL.md'));
      config.push(`[[skills.config]]\npath = "skills/${name}"\nenabled = false\n`);
    }
    skill(claude, 'broken');
    file(join(home, 'codex-custom', 'config.toml'), config.join(''));
    const native = fs.realpathSync.native;
    const failing = [join(links, 'gone', 'SKILL.md'), join(claude, 'broken', 'SKILL.md')];
    const spy = vi.spyOn(fs.realpathSync, 'native').mockImplementation(((path: string) => {
      if (failing.includes(path)) throw new Error('ENOENT');
      return native(path);
    }) as typeof native);
    try {
      const result = await audit(project, true);
      expect(result.hosts[1]!.warnings.join(' ')).toMatch(/disabled Codex manifest links/);
      expect(result.adopted).toEqual({ added: 2, updated: 0, skipped: 1 });
      expect(readdirSync(join(home, '.loadout', 'library', 'skills')).sort()).toEqual(['broken', 'gone']);
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses a manifest linked inside its own folder and withholds the skill a disabled one points to', async () => {
    const root = join(home, 'codex-custom', 'skills');
    skill(join(root, 'group'), 'nested');
    symlinkSync(join(root, 'group', 'nested', 'SKILL.md'), join(root, 'group', 'SKILL.md'));
    symlinkSync(join(root, 'group', 'nested'), join(root, 'nested'), process.platform === 'win32' ? 'junction' : 'dir');
    file(join(root, 'internal', 'notes.md'), '---\nname: internal\ndescription: abcd\n---\nbody');
    symlinkSync(join(root, 'internal', 'notes.md'), join(root, 'internal', 'SKILL.md'));
    file(join(home, 'codex-custom', 'config.toml'), '[[skills.config]]\npath = "skills/group/SKILL.md"\nenabled = false\n');
    const result = await audit(project, true);
    expect(result.hosts[1]!.skills.map(s => s.name)).toEqual(['nested']);
    expect(result.hosts[1]!.warnings.filter(w => w.includes('manifest was skipped'))).toHaveLength(2);
    expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
    // An explicit add refuses it too; it used to install the folder without its SKILL.md on Windows.
    const explicit = addSkills(join(root, 'internal'), join(home, '.loadout', 'library'));
    expect(explicit).toMatchObject({ added: [], skipped: [{ reason: expect.stringContaining('symlink') }] });
  });

  it('searches a linked group from its shallowest alias, once, within the entry budget', () => {
    const root = join(home, 'codex-custom', 'skills');
    const group = join(home, 'dotfiles', 'group');
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    skill(group, 'top');
    skill(join(group, 'nested'), 'below');
    // Windows keeps a junction's own spelling of its target; it is still the same folder.
    symlinkSync(process.platform === 'win32' ? group.toUpperCase() : group, join(group, 'cycle'), link);
    mkdirSync(join(root, 'a'), { recursive: true });
    symlinkSync(group, join(root, 'a', 'deep'), link);
    symlinkSync(group, join(root, 'z'), link);
    const limit = LIMITS.discoveryEntries;
    try {
      // a, z, deep, cycle, nested, top and below: seven entries, however many links lead to them.
      LIMITS.discoveryEntries = 7;
      expect(findSkillDirs(root, 3, true).sort()).toEqual([join(group, 'nested', 'below'), join(group, 'top')]);
      expect(findSkillDirs(root, 2, true)).toEqual([join(group, 'top')]);
    } finally {
      LIMITS.discoveryEntries = limit;
    }
  });

  it('respects a Claude override for a group linked at the depth limit and again near the root', async () => {
    const shared = join(home, '.agents', 'skills');
    const root = join(home, 'claude-custom', 'skills');
    const link = process.platform === 'win32' ? 'junction' : 'dir';
    skill(shared, 'hidden');
    skill(shared, 'visible');
    const deep = join(root, 'a', 'b', 'c', 'd', 'e', 'f', 'g');
    mkdirSync(deep, { recursive: true });
    symlinkSync(shared, join(deep, 'first'), link);
    symlinkSync(shared, join(root, 'z'), link);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { hidden: 'off' } });
    expect((await audit(project, true)).adopted).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toEqual(['visible']);
  });

  it('merges Claude skill overrides through user, project and local settings before counting and adoption', async () => {
    const root = join(home, 'claude-custom', 'skills');
    for (const name of ['off', 'manual', 'short', 'project-on', 'local-on', 'local-off']) skill(root, name);
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { off: 'off', manual: 'user-invocable-only', short: 'name-only', 'project-on': 'off', 'local-on': 'off' } });
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { 'project-on': 'on', 'local-off': 'on' } });
    json(join(project, '.claude', 'settings.local.json'), { skillOverrides: { 'local-on': 'on', 'local-off': 'off' } });
    const result = await audit(project, true);
    expect(result.hosts[0]!.skills.map((s) => s.name).sort()).toEqual(['local-on', 'project-on', 'short']);
    expect(result.hosts[0]!.skills.find((s) => s.name === 'short')).toEqual({ name: 'short', description: '', characters: 5, tokens: 2 });
    expect(result.adopted?.added).toBe(3);
    expect(readdirSync(join(home, '.loadout', 'library', 'skills')).sort()).toEqual(['local-on', 'project-on', 'short']);
  });

  it('keeps plugin skills and commands unaffected by visibility overrides and honors marketplace-specific disables', async () => {
    const one = join(home, 'plugins', 'one');
    const two = join(home, 'plugins', 'two');
    skill(join(one, 'skills'), 'one');
    skill(join(two, 'skills'), 'two');
    skill(join(two, 'skills'), 'off');
    file(join(two, 'commands', 'command.md'), '---\ndescription: plugin command\n---\nbody');
    json(join(home, 'claude-custom', 'plugins', 'installed_plugins.json'), { plugins: {
      'pack@one': [{ scope: 'user', installPath: one }], 'pack@two': [{ scope: 'user', installPath: two }],
    } });
    json(join(home, 'claude-custom', 'settings.json'), { enabledPlugins: { 'pack@one': false, 'pack@two': true }, skillOverrides: { 'pack:two': 'name-only', 'pack:off': 'off', 'pack:command': 'user-invocable-only' } });
    const host = (await audit(project)).hosts[0]!;
    expect(host.skills.map((s) => [s.name, s.description]).sort()).toEqual([['pack:off', 'abcd'], ['pack:two', 'abcd']]);
    expect(host.listings.map((s) => [s.name, s.description])).toEqual([['pack:command', 'plugin command']]);
  });

  it('applies Claude user/project/local visibility overrides to legacy commands, but not agents', async () => {
    const user = join(home, 'claude-custom', 'commands');
    for (const name of ['off', 'manual', 'short', 'project-on', 'local-off']) file(join(user, `${name}.md`), `---\ndescription: command description\n---\nbody`);
    file(join(user, 'flagged.md'), '---\ndescription: manual command\ndisable-model-invocation: "yes"\n---\nbody');
    file(join(project, '.claude', 'commands', 'project-short.md'), '---\nname: project-short\ndescription: project command\n---\nbody');
    file(join(home, 'claude-custom', 'agents', 'agent.md'), '---\ndescription: agent description\n---\nbody');
    json(join(home, 'claude-custom', 'settings.json'), { skillOverrides: { off: 'off', manual: 'user-invocable-only', short: 'name-only', 'project-on': 'off', agent: 'off' } });
    json(join(project, '.claude', 'settings.json'), { skillOverrides: { 'project-on': 'on', 'project-short': 'name-only', 'local-off': 'on' } });
    json(join(project, '.claude', 'settings.local.json'), { skillOverrides: { 'local-off': 'off' } });
    const host = (await audit(project)).hosts[0]!;
    expect(host.listings.map((s) => [s.name, s.description]).sort()).toEqual([['agent', 'agent description'], ['project-on', 'command description'], ['project-short', ''], ['short', '']]);
    expect(host.listings.find((s) => s.name === 'short')).toEqual({ name: 'short', description: '', characters: 5, tokens: 2 });
  });

  it('excludes locally disabled Codex and Claude skills from inventories', async () => {
    const root = join(home, 'codex-custom', 'skills');
    skill(root, 'hidden');
    skill(root, 'kept');
    file(join(home, 'codex-custom', 'config.toml'), `[[skills.config]]\npath = ${JSON.stringify(join(root, 'hidden', 'SKILL.md'))}\nenabled = false\n`);
    file(join(home, 'claude-custom', 'skills', 'manual', 'SKILL.md'), '---\nname: manual\ndescription: Hidden from automatic listing\ndisable-model-invocation: true\n---\nbody');
    expect(parseSkill(join(home, 'claude-custom', 'skills', 'manual'))?.disableModelInvocation).toBe(true);
    const result = await audit(project, true);
    expect(result.hosts.find((h) => h.host === 'Codex')!.skills.map((s) => s.name)).toEqual(['kept']);
    expect(result.hosts[0]!.skills).toHaveLength(0);
    expect(result.adopted?.added).toBe(1);
    expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toEqual(['kept']);
  });

  it('finds Cursor packs in user and project .agents directories', async () => {
    skill(join(home, '.agents', 'skills'), 'user-agent');
    skill(join(project, '.agents', 'skills'), 'repo-agent');
    const cursor = (await audit(project)).hosts.find((h) => h.host === 'Cursor')!;
    expect(cursor.skills.map((s) => s.name).sort()).toEqual(['repo-agent', 'user-agent']);
  });

  it('follows external Codex folder links, confines manifests and adopts exactly the real skill folder', async () => {
    const root = join(home, 'codex-custom', 'skills');
    const real = join(home, 'external');
    skill(real, 'linked');
    file(join(real, 'linked', 'reference.txt'), 'kept');
    skill(real, 'sibling');
    symlinkSync(join(real, 'sibling', 'SKILL.md'), join(real, 'linked', 'outside.txt'));
    mkdirSync(root, { recursive: true });
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(join(real, 'linked'), join(root, 'alias'), linkType);
    symlinkSync(root, join(root, 'cycle'), linkType);
    const escape = join(real, 'escape');
    mkdirSync(escape);
    symlinkSync(join(real, 'linked', 'SKILL.md'), join(escape, 'SKILL.md'));
    symlinkSync(escape, join(root, 'escape'), linkType);
    expect(findSkillDirs(root)).toEqual([]);
    expect(findSkillDirs(root, 8, true)).toContain(join(real, 'linked'));
    const result = await audit(project, true);
    expect(result.hosts.find((h) => h.host === 'Codex')!.skills.map((s) => s.name)).toEqual(['linked']);
    const library = join(home, '.loadout', 'library', 'skills');
    expect(readdirSync(library)).toEqual(['linked']);
    expect(readdirSync(join(library, 'linked')).sort()).toEqual(['.loadout-source.json', 'SKILL.md', 'reference.txt']);
    expect(readFileSync(join(library, 'linked', 'reference.txt'), 'utf8')).toBe('kept');
    expect(JSON.parse(readFileSync(join(library, 'linked', '.loadout-source.json'), 'utf8')).origin).toBe(join(real, 'linked'));
  });

  it('does not copy the library back into itself when Codex links to its skills directory', async () => {
    const original = join(home, 'original');
    const library = join(home, '.loadout', 'library');
    skill(original, 'already');
    addSkills(original, library);
    const sourceFile = join(library, 'skills', 'already', '.loadout-source.json');
    const before = readFileSync(sourceFile, 'utf8');
    const codexSkills = join(home, 'codex-custom', 'skills');
    mkdirSync(dirname(codexSkills), { recursive: true });
    symlinkSync(join(library, 'skills'), codexSkills, process.platform === 'win32' ? 'junction' : 'dir');
    if (process.platform === 'win32') vi.stubEnv('LOADOUT_HOME', join(home, '.LOADOUT'));
    for (let i = 0; i < 2; i++) {
      const result = await audit(project, true);
      expect(result.hosts.find((h) => h.host === 'Codex')!.skills.map((s) => s.name)).toEqual(['already']);
      expect(result.adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
      expect(readdirSync(join(library, 'skills'))).toEqual(['already']);
      expect(readFileSync(sourceFile, 'utf8')).toBe(before);
    }
  });

  it('keeps OpenCode project name precedence without applying permission rules', async () => {
    const user = join(home, '.config', 'opencode', 'skills');
    const repo = join(project, '.opencode', 'skills');
    skill(user, 'same', 'user definition');
    skill(repo, 'same', 'project definition');
    skill(user, 'denied');
    skill(user, 'default-denied');
    json(join(home, '.config', 'opencode', 'opencode.json'), { permission: { skill: { '*': 'deny', same: 'allow', denied: 'deny' } } });
    const result = await audit(project);
    const host = result.hosts.find((h) => h.host === 'OpenCode')!;
    expect(host.skills.map((s) => [s.name, s.description]).sort()).toEqual([['default-denied', 'abcd'], ['denied', 'abcd'], ['same', 'project definition']]);
    expect(result.caveats).toContain('OpenCode permission rules are not applied.');
  });

  it('discloses unsupported OpenCode permission patterns without printing their config values', async () => {
    skill(join(project, '.opencode', 'skills'), 'kept');
    json(join(project, 'opencode.json'), { permission: { skill: { 'TOP-SECRET*': 'deny' } } });
    const result = await audit(project);
    expect(result.caveats).toContain('OpenCode permission rules are not applied.');
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET');
  });

  it('does not let skills.config arrays disable the preceding MCP server', async () => {
    file(join(home, 'codex-custom', 'config.toml'), '[mcp_servers.real]\ncommand="unused"\n[[skills.config]]\npath="ignored"\nenabled=false\n');
    expect((await audit(project)).hosts.find((h) => h.host === 'Codex')!.servers.map((s) => s.name)).toEqual(['real']);
  });

  it('redacts TOML parse errors and marks the config not parsed', async () => {
    file(join(home, 'codex-custom', 'config.toml'), 'TOP-SECRET-CONFIG-VALUE = "unterminated');
    const result = await audit(project);
    expect(result.hosts.find((h) => h.host === 'Codex')!.warnings).toContain('config.toml: not parsed');
    expect(JSON.stringify(result) + formatAudit(result)).not.toContain('TOP-SECRET-CONFIG-VALUE');
  });

  it('bounds Codex linked-directory depth', async () => {
    const root = join(home, 'codex-custom', 'skills');
    mkdirSync(root, { recursive: true });
    let previous = root;
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    for (let i = 0; i < 10; i++) {
      const next = join(home, `depth-${i}`);
      mkdirSync(next);
      symlinkSync(next, join(previous, 'next'), linkType);
      previous = next;
    }
    file(join(previous, 'SKILL.md'), '---\nname: too-deep\ndescription: not discoverable\n---\n');
    expect((await audit(project)).hosts.find((h) => h.host === 'Codex')!.skills).toHaveLength(0);
  });

  it('prices Claude listing tokens and sizes with Jev at the configured price, and no other host', async () => {
    skill(join(home, 'claude-custom', 'skills'), 'small');
    skill(join(home, 'codex-custom', 'skills'), 'other');
    json(join(home, '.loadout', 'config.json'), { jev: { inputPricePerMTok: 1 } });
    const result = await audit(project);
    expect(result.cost.jevUsdPerPrompt).toBeCloseTo(0.028, 10);
    const sonnet = result.cost.claude.find((m) => m.model === 'Sonnet 5.6')!;
    expect(sonnet.cheaperOver).toBe(result.loadout.estimatedTokens + 280_000);
    expect(result.cost.notShown).toEqual(['Codex', 'OpenCode', 'Cursor']);
    const output = formatAudit(result);
    expect(output).toContain(`Claude Code input cost at Anthropic list prices of ${CLAUDE_PRICES.date}`);
    expect(output).toContain('A subscription does not bill these amounts within its included usage.');
    expect(output).toContain('loadout costs more at every session length.');
    // At $1 a Jev call, no listing that fits in a short Haiku prompt makes loadout cheaper at every length.
    expect(output).toContain('Over that: less only in short sessions.');
    expect(output).toContain('Sonnet 5.6: 1,000 listing tokens cost $0.0025 on the first request (1-hour cache: $0.0040), then $0.00010 a request.');
    expect(output).toContain('less, before any skill text loadout adds.');
    expect(output).toContain('In E25, later requests cost more with loadout.');
    expect(output).toContain('For Haiku 5.5 the sizes hold only if the prompt is on the same side of 100,000 tokens with the listing as with loadout.');
    expect(output).toContain('Cost for Codex, OpenCode, Cursor: not shown.');
  });
});

describe('Claude listing cost', () => {
  const jev = 0.001176;
  const of = (model: string) => claudeListingCost(158, jev).find((m) => m.model === model)!;

  it('prices 1,000 listing tokens written on the first request and read later', () => {
    const { per1k } = of('Sonnet 5.6');
    expect(per1k.first5m).toBeCloseTo(0.0025, 10);
    expect(per1k.first1h).toBeCloseTo(0.004, 10);
    expect(per1k.later).toBeCloseTo(0.0001, 10);
  });

  // 158 is E25's measured size of loadout's two tools.
  it('gives the listing sizes under which loadout costs more and over which less, before injected skill text', () => {
    for (const { per1k, dearerUnder, cheaperOver } of claudeListingCost(158, jev)) {
      // How much more one request costs with loadout and Jev than with a listing of this size.
      const extra = (price: number, listing: number) => (158 - listing) * price / 1000 + jev;
      for (const price of [per1k.first5m, per1k.later]) {
        expect(extra(price, dearerUnder - 1)).toBeGreaterThan(0);
        expect(extra(price, cheaperOver + 1)).toBeLessThan(0);
      }
      expect(extra(per1k.first5m, dearerUnder + 1)).toBeLessThan(0);
      expect(extra(per1k.later, dearerUnder + 1)).toBeGreaterThan(0);
    }
    expect(of('Sonnet 5.6').dearerUnder).toBe(628);
    expect(of('Sonnet 5.6').cheaperOver).toBe(11_918);
  });

  it('prices a Haiku prompt over 100,000 tokens at five times the rate', () => {
    const short = of('Haiku 5.5, prompts up to 100,000 tokens').per1k;
    const long = of('Haiku 5.5, prompts over 100,000 tokens').per1k;
    expect(short.later).toBeCloseTo(0.00001, 10);
    expect(long.later).toBeCloseTo(0.00005, 10);
    expect(long.first5m).toBeCloseTo(0.000625, 10);
    expect(long.first1h).toBeCloseTo(0.001, 10);
  });

  // Why the audit limits the Haiku sizes to one price band.
  it('makes loadout cheaper under dearerUnder when only the listing takes a Haiku prompt over 100,000 tokens', () => {
    const short = of('Haiku 5.5, prompts up to 100,000 tokens');
    const long = of('Haiku 5.5, prompts over 100,000 tokens').per1k;
    const listing = 8_000, rest = 95_000;
    expect(listing).toBeLessThan(short.dearerUnder);
    expect(rest + listing).toBeGreaterThan(short.maxPrompt!);
    for (const price of ['first5m', 'later'] as const) {
      const withLoadout = (rest + 158) * short.per1k[price] / 1000 + jev;
      expect((rest + listing) * long[price] / 1000).toBeGreaterThan(withLoadout);
      // In one band, the same listing is the cheaper of the two.
      expect((rest + listing) * short.per1k[price] / 1000).toBeLessThan(withLoadout);
    }
  });
});
