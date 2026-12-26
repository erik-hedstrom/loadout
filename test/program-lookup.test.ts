import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverProgram, which } from '../src/launch.js';
import { repoSignals } from '../src/repo.js';

const src = (name: string) => join(import.meta.dirname, `../src/${name}.ts`);
const module = (name: string) => JSON.stringify(pathToFileURL(src(name)).href);

// Windows looks for a bare program name in the current folder before PATH, unless NoDefaultCurrentDirectoryInExePath
// is set. Claude Code sets it for what it starts, so these tests must unset it to see what other hosts get.
describe.skipIf(process.platform !== 'win32')('programs planted in the project folder', () => {
  let home: string;
  let project: string;
  let trusted: string;
  let preload: string;
  /** The stand-in programs that ran: copies of node.exe that log their own path and exit. */
  const ran = () => (existsSync(join(home, 'ran')) ? readFileSync(join(home, 'ran'), 'utf8').trim().split('\n') : []);

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'loadout lookup-'));
    project = join(home, 'project');
    trusted = join(home, 'trusted');
    mkdirSync(project);
    mkdirSync(trusted);
    copyFileSync(process.execPath, join(home, 'stand-in'));
    const script = join(home, 'log.cjs');
    writeFileSync(script, `if (process.execPath.startsWith(${JSON.stringify(home)})) { require('node:fs').appendFileSync(${JSON.stringify(join(home, 'ran'))}, process.execPath + '\\n'); process.exit(0); }`);
    preload = `--require "${script.replaceAll('\\', '/')}"`;
    vi.stubEnv('NoDefaultCurrentDirectoryInExePath', undefined);
    vi.stubEnv('NODE_OPTIONS', preload);
    vi.stubEnv('LOADOUT_HOME', join(home, 'loadout'));
    vi.stubEnv('TYPESAFE_API_KEY', '');
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    // As in launch.test.ts: Windows can hold a program file for a moment after it exits.
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const plant = (dir: string, name: string) => linkSync(join(home, 'stand-in'), join(dir, `${name}.exe`));

  describe('repository signals', () => {
    beforeEach(() => {
      const git = (...args: string[]) => expect(spawnSync(which('git.exe')!, ['-C', project, ...args]).status).toBe(0);
      writeFileSync(join(project, 'main.ts'), '');
      git('init', '--quiet');
      git('add', 'main.ts');
      plant(project, 'git');
    });

    it('lists files with the git on PATH, past a batch shim and unusable entries', () => {
      writeFileSync(join(trusted, 'git.cmd'), '@exit /b 1\r\n');
      vi.stubEnv('PATH', ['', '.', trusted, `"${dirname(which('git.exe')!)}"`].join(delimiter));
      expect(repoSignals(project).languages).toEqual({ ts: 1 });
      expect(ran()).toEqual([]);
    });

    it('finds no files, and does not fail, without a git on PATH', () => {
      vi.stubEnv('PATH', ['', '.', trusted].join(delimiter));
      expect(repoSignals(project).languages).toEqual({});
      expect(ran()).toEqual([]);
    });
  });

  const script = ['--input-type=module', '-e'];
  const server = (command: string, args?: string[]) => ({ command, args, env: { NODE_OPTIONS: preload } });
  const cmdExe = join(process.env.SystemRoot ?? '', 'System32', 'cmd.exe');
  const gateway = (config: object) => [...script, `import { Gateway } from ${module('mcp')}; await new Gateway([{ kind: 'mcp', name: 's', server: ${JSON.stringify(config)} }]).tools('s');`];
  it.each([
    ['loadout add', 'git', () => [...script, `import { addFromGitHub } from ${module('library')}; addFromGitHub('github:owner/repo', 'library');`]],
    ['the launcher', 'claude', () => [src('cli'), 'claude', '--lexical', '--headless', 'fix tests']],
    ['the MCP gateway', 'server', () => gateway(server('server'))],
    ['a batch shim behind the MCP gateway', 'node', () => gateway(server('shim'))],
    ['a missing program behind the MCP gateway', undefined, () => gateway(server(join(home, 'gone.exe')))],
    ['cmd /c behind the MCP gateway', 'node', () => gateway(server(cmdExe, ['/c', 'node']))],
    ['the MCP relay', 'server', () => [src('cli'), 'mcp-launch', 'mcp:exe']],
    ['a batch shim behind the MCP relay', 'node', () => [src('cli'), 'mcp-launch', 'mcp:batch']],
    ['a missing program behind the MCP relay', undefined, () => [src('cli'), 'mcp-launch', 'mcp:gone']],
    ['cmd /c behind the MCP relay', 'node', () => [src('cli'), 'mcp-launch', 'mcp:cmd']],
  ] as const)('does not run one from %s', (_caller, name, args) => {
    mkdirSync(join(home, 'loadout/library'), { recursive: true });
    writeFileSync(join(home, 'loadout/library/mcp.json'), JSON.stringify({ mcpServers: { exe: server('server'), batch: server('shim'), cmd: server(cmdExe, ['/c', 'node']), gone: server(join(home, 'gone.exe')) } }));
    for (const dir of [project, trusted]) {
      if (name) plant(dir, name);
      writeFileSync(join(dir, 'shim.cmd'), dir === project ? '@"%~dp0node.exe"\r\n' : '@node\r\n');
    }
    // cross-spawn starts a bare cmd.exe when loadout itself has no ComSpec, as under a host that uses the MCP SDK's
    // default environment.
    plant(project, 'cmd');
    vi.stubEnv('ComSpec', undefined);
    const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), ...args()], {
      cwd: project, input: '', encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, PATH: ['', '.', `"${trusted}"`].join(delimiter) },
    });
    // The launcher's first argument is an option that node refuses before it loads the logging script, naming itself.
    const refused = result.stderr.match(/^.*\.exe(?=: bad option)/gm) ?? [];
    expect(new Set([...ran(), ...refused]), result.stderr).toEqual(new Set(name ? [join(trusted, `${name}.exe`)] : []));
  }, 30_000);

  it('resolves an MCP server program as PATH orders it, and refuses one that is not there', () => {
    const file = (name: string) => writeFileSync(join(trusted, name), '');
    file('python3.12.exe');
    file('tool');
    file('tool.cmd');
    const env = { PATH: trusted };
    expect(serverProgram({ command: 'python3.12', env })).toEqual({ command: join(trusted, 'python3.12.exe'), env });
    expect(serverProgram({ command: 'tool', env })).toEqual({ command: join(trusted, 'tool.cmd'), env: { PATH: trusted, NoDefaultCurrentDirectoryInExePath: '1' } });
    expect(serverProgram({ command: '.\\bin\\server.exe', env })).toEqual({ command: '.\\bin\\server.exe', env });
    expect(() => serverProgram({ command: 'missing', env })).toThrow(expect.objectContaining({ code: 'ENOENT' }));
  });

  it.each([undefined, 'Windows'])('refuses a batch file when SystemRoot (%s) names no trusted cmd.exe', (root) => {
    writeFileSync(join(trusted, 'tool.cmd'), '');
    vi.stubEnv('SystemRoot', root);
    expect(() => serverProgram({ command: 'tool', env: { PATH: trusted } })).toThrow('no trusted cmd.exe');
  });
});
