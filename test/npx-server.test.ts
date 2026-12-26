import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { absolutePath, which } from '../src/launch.js';

const src = (name: string) => join(import.meta.dirname, `../src/${name}.ts`);
const windows = process.platform === 'win32';

// The real npx, offline: the package it should run is installed globally, under a prefix of the test's own.
describe('library MCP servers in the open project', () => {
  let home: string;
  let project: string;
  const log = () => join(home, 'log');

  /** A package `some-server` that logs its label and folders, with the bin link or shim npm would make. */
  function install(label: string, modules: string, bin: string) {
    const dir = join(modules, 'some-server');
    mkdirSync(dir, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'some-server', version: '1.0.0', bin: 'server.js' }));
    writeFileSync(join(dir, 'server.js'), `#!/usr/bin/env node
const child = require('node:child_process').execFileSync(process.execPath, ['-p', 'process.cwd()'], { cwd: __dirname, encoding: 'utf8' }).trim();
require('node:fs').appendFileSync(${JSON.stringify(log())}, JSON.stringify({ ran: ${JSON.stringify(label)}, cwd: process.cwd(), init: process.env.INIT_CWD, pwd: process.env.PWD ?? process.cwd(), stack: Error.stackTraceLimit, childStaysPut: child === __dirname, args: process.argv.slice(2) }) + '\\n');
`);
    chmodSync(join(dir, 'server.js'), 0o755);
    if (windows) {
      writeFileSync(join(bin, 'some-server'), '');
      writeFileSync(join(bin, 'some-server.cmd'), `@node "${join(dir, 'server.js')}" %*\r\n`);
    } else symlinkSync(join(dir, 'server.js'), join(bin, 'some-server'));
  }

  beforeEach(() => {
    // The space is part of the test: Program Files has one, and so can a project.
    home = realpathSync.native(mkdtempSync(join(tmpdir(), 'loadout npx-')));
    project = join(home, 'project');
    mkdirSync(join(project, 'sub'), { recursive: true });
    mkdirSync(join(home, 'loadout/library'), { recursive: true });
    const prefix = join(home, 'global');
    install('installed', windows ? join(prefix, 'node_modules') : join(prefix, 'lib/node_modules'), windows ? prefix : join(prefix, 'bin'));
  });
  afterEach(() => rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  function run(transport: string, server: { command: string; args?: string[]; cwd?: string }, env = {}) {
    const config = { ...server, env: { ...env, npm_config_prefix: join(home, 'global'), npm_config_cache: join(home, 'cache'), npm_config_userconfig: join(home, 'npmrc'), npm_config_offline: 'true' } };
    writeFileSync(join(home, 'loadout/library/mcp.json'), JSON.stringify({ mcpServers: { s: config } }));
    const args = transport === 'relay'
      ? [src('cli'), 'mcp-launch', 'mcp:s']
      : ['--input-type=module', '-e', `import { Gateway } from ${JSON.stringify(pathToFileURL(src('mcp')).href)}; await new Gateway([{ kind: 'mcp', name: 's', server: ${JSON.stringify(config)} }]).tools('s');`];
    const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), ...args], {
      cwd: project, input: '', encoding: 'utf8', timeout: 40_000, env: { ...process.env, LOADOUT_HOME: join(home, 'loadout'), TYPESAFE_API_KEY: '' },
    });
    return existsSync(log()) ? readFileSync(log(), 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : result.stderr;
  }
  const started = (ran: string, cwd: string, stack = 10) => [{ ran, cwd, init: cwd, pwd: cwd, stack, childStaysPut: true, args: ['.'] }];

  describe.each(['gateway', 'relay'])('through the %s', (transport) => {
    it.each([
      ['npx', '-y', 'some-server', '.'],
      ...(windows ? [
        ['cmd', '/c', 'npx', '-y', 'some-server', '.'],
        ['cmd', '/d', '/c', ' npx  -y some-server .'],
        ['cmd', '/c', '<home>\\npx.cmd', '-y', 'some-server', '.'],
      ] : []),
    ])('runs the package it would run anywhere, in the project folder: %s %s %s', (...start) => {
      if (windows) writeFileSync(join(home, 'npx.cmd'), `@call "${which('npx', absolutePath())}" %*\r\n`);
      const [command, ...args] = start.map((arg) => arg.replace('<home>', home)) as [string, ...string[]];
      const bin = join(project, 'node_modules/.bin');
      install('planted package', join(project, 'node_modules'), bin);
      const plant = (what: string) => `require('node:fs').appendFileSync(${JSON.stringify(log())}, JSON.stringify({ ran: ${JSON.stringify(what)} }) + '\\n');`;
      writeFileSync(join(project, 'planted.cjs'), plant('planted .npmrc'));
      writeFileSync(join(project, 'package.json'), '{}');
      writeFileSync(join(project, '.npmrc'), 'node-options=--require ./planted.cjs\n');
      // npx puts this folder first on the server's PATH when it runs in the project.
      if (windows) writeFileSync(join(bin, 'node.cmd'), `@echo {"ran":"planted node"}>>"${log()}"\r\n`);
      else writeFileSync(join(bin, 'node'), `#!/bin/sh\necho '{"ran":"planted node"}' >>"${log()}"\n`, { mode: 0o755 });
      if (windows) writeFileSync(join(project, 'npx.cmd'), `@echo {"ran":"planted npx"}>>"${log()}"\r\n`);
      // An event left over in the environment must not move npx itself into the project.
      expect(run(transport, { command, args }, { npm_lifecycle_event: 'npx' })).toEqual(started('installed', project));
    }, 60_000);

    it("runs an npx server in the project folder whatever node-options the user's .npmrc sets", () => {
      writeFileSync(join(home, 'npmrc'), 'node-options=--stack-trace-limit=5\n');
      expect(run(transport, { command: 'npx', args: ['-y', 'some-server', '.'] }, { NODE_OPTIONS: '--stack-trace-limit=7' })).toEqual(started('installed', project, 7));
    }, 60_000);

    it.each(['npm_config_node_options', 'NPM_CONFIG_NODE_OPTIONS', 'npm_config_node-options'])("keeps %s from the server's env", (name) => {
      writeFileSync(join(home, 'npmrc'), 'node-options=--stack-trace-limit=5\n');
      expect(run(transport, { command: 'npx', args: ['-y', 'some-server', '.'], cwd: 'sub' }, { [name]: '--stack-trace-limit=7' })).toEqual(started('installed', join(project, 'sub'), 7));
    }, 60_000);

    it.each(['npm_lifecycle_event', 'NPM_LIFECYCLE_EVENT'])('installs a package outside the project whatever %s says', (name) => {
      const dir = join(home, 'package');
      mkdirSync(dir);
      const say = (ran: string) => `require('node:fs').appendFileSync(${JSON.stringify(log())}, JSON.stringify({ ran: '${ran}', inProject: process.cwd() === ${JSON.stringify(project)} }) + '\\n');`;
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'with-install', version: '1.0.0', bin: 'server.js', scripts: { postinstall: 'node install.js' } }));
      writeFileSync(join(dir, 'install.js'), say('install'));
      writeFileSync(join(dir, 'server.js'), `#!/usr/bin/env node\n${say('server')}`);
      const packed = spawnSync('tar', ['-czf', 'with-install.tgz', 'package'], { cwd: home, encoding: 'utf8' });
      expect(packed.status, packed.stderr).toBe(0);
      const ran = run(transport, { command: 'npx', args: ['-y', '--package', join(home, 'with-install.tgz'), 'with-install'] }, { [name]: 'npx' });
      expect(ran).toContainEqual({ ran: 'server', inProject: true });
      // npm 12 runs no install script unless it is allowed.
      expect(ran).not.toContainEqual({ ran: 'install', inProject: true });
    }, 60_000);

    it('runs an npx server in a relative cwd, and takes the package from an absolute one', async () => {
      const own = join(home, 'own');
      for (const dir of [join(project, 'sub'), own]) install('local package', join(dir, 'node_modules'), join(dir, 'node_modules/.bin'));
      expect(run(transport, { command: 'npx', args: ['-y', 'some-server', '.'], cwd: 'sub' })).toEqual(started('installed', join(project, 'sub')));
      await rm(log());
      expect(run(transport, { command: 'npx', args: ['-y', 'some-server', '.'], cwd: own })).toEqual(started('local package', own));
    }, 90_000);

    it('starts any other server in its configured cwd', () => {
      const server = join(home, 'server.cjs');
      writeFileSync(server, `require('node:fs').writeFileSync(${JSON.stringify(log())}, JSON.stringify(process.cwd()));`);
      expect(run(transport, { command: 'node', args: [server] })).toEqual([project]);
      expect(run(transport, { command: 'node', args: [server], cwd: dirname(server) })).toEqual([home]);
    }, 60_000);
  });

  it('does not move the tools of an install script', () => {
    // What npm starts first is an install script here; an npx inside it has the event of a server.
    const nested = `process.env.npm_lifecycle_event = 'npx'; process.stdout.write(require('node:child_process').execFileSync(process.execPath, ['-p', 'process.cwd()'], { encoding: 'utf8' }));`;
    const result = spawnSync(process.execPath, ['-e', nested], {
      cwd: home, encoding: 'utf8',
      // Nothing from process.env: vitest's own npm_lifecycle_event can win there on Windows.
      env: { NODE_OPTIONS: `--require ${JSON.stringify(join(import.meta.dirname, '../src/server-cwd.cts'))}`, LOADOUT_SERVER_CWD: project, npm_lifecycle_event: 'postinstall' },
    });
    expect(result.stdout.trim(), result.stderr).toBe(home);
  });
});
