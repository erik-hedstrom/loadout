/**
 * Offline smoke test of the npm package (E22): packs the built checkout, installs the tarball into an
 * empty project outside it, and runs the installed `loadout` the way both plugins declare it.
 *
 *   npm run build && npm run smoke:package
 *
 * Needs the npm cache that `npm ci` fills. Not a vitest file, because `npm test` must pass without that
 * cache. It does not replace a real `npm install -g`: that resolves versions from the registry and runs
 * install scripts, and here the lockfile pins them and scripts are off.
 */
import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SEARCH_TOOLS } from '../src/launch.js';

const ROOT = realpathSync(join(import.meta.dirname, '..'));
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const files = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => relative(dir, join(e.parentPath, e.name)).replaceAll('\\', '/')).sort();

/** Runs a command that must succeed without a word on stderr, and returns its stdout. */
function run(command: string, args: string[], options: SpawnSyncOptions): string {
  const r = spawnSync(command, args, { timeout: 120_000, ...options, encoding: 'utf8' });
  assert.ifError(r.error);
  assert.equal(r.status, 0, `${command}: exit ${r.status}\n${r.stderr}`);
  assert.equal(r.stderr, '', `${command}: unexpected stderr`);
  return r.stdout;
}

// Real path: macOS's tmpdir is a link (/var -> /private/var).
const work = realpathSync(mkdtempSync(join(tmpdir(), 'loadout-package-smoke-')));
const [project, home, loadoutHome, temp, cwd] = ['project', 'home', 'loadout', 'tmp', 'cwd'].map((d) => join(work, d)) as [string, string, string, string, string];

try {
  assert.ok(!work.startsWith(ROOT + sep), 'the temp folder is inside the checkout');
  for (const dir of [project, home, loadoutHome, temp, cwd]) mkdirSync(dir);

  const npmCli = process.env.npm_execpath;
  assert.ok(npmCli, 'run this with `npm run smoke:package`');
  const npm = (args: string[], at: string) =>
    run(process.execPath, [npmCli, ...args, '--offline', '--ignore-scripts', '--no-update-notifier', '--loglevel=error'], { cwd: at });

  // --- What is packed. release.yml also packs an existing build without scripts.
  const manifest = json(join(ROOT, 'package.json'));
  // npm 12 keys the report by package name; earlier versions return an array.
  const [packed] = Object.values(JSON.parse(npm(['pack', '--json', '--pack-destination', project], ROOT))) as [{ filename: string; integrity: string; files: { path: string }[] }];
  const modules = files(join(ROOT, 'src')).map((f) => f.replace(/\.(c?)ts$/, '.$1js'));
  // Both ways: a missing module breaks the package, and tsc leaves a deleted module's old output in dist/.
  assert.deepEqual(packed.files.map((f) => f.path).sort(), ['LICENSE', 'NOTICE', 'README.md', 'package.json', ...modules.map((m) => `dist/${m}`)].sort());

  // --- A fresh install of it. The lockfile is the checkout's, with the tarball in place of the root.
  const spec = { [manifest.name]: `file:${packed.filename}` };
  const root = { name: 'smoke', version: '0.0.0', dependencies: spec };
  const { bin, version, dependencies, optionalDependencies } = manifest;
  const { '': _root, ...locked } = json(join(ROOT, 'package-lock.json')).packages;
  writeFileSync(join(project, 'package.json'), JSON.stringify(root));
  writeFileSync(join(project, 'package-lock.json'), JSON.stringify({
    ...root, lockfileVersion: 3, requires: true,
    packages: { '': root, [`node_modules/${manifest.name}`]: { version, resolved: spec[manifest.name], integrity: packed.integrity, bin, dependencies, optionalDependencies }, ...locked },
  }));
  npm(['ci', '--omit=optional', '--no-audit', '--no-fund'], project);

  const installed = join(project, 'node_modules', manifest.name);
  assert.equal(realpathSync(installed), installed, 'the installed package is a link');
  // The lockfile above was written from the checkout's manifest, so the installed one must be the same.
  assert.deepEqual(json(join(installed, 'package.json')), manifest);
  // By manifest: npm 10 leaves an empty scope folder behind for an omitted package.
  assert.deepEqual(Object.keys(locked).filter((p) => locked[p].optional && existsSync(join(project, p, 'package.json'))), [], 'optional dependencies were installed');

  // --- Running it without this process's environment, except what the platform needs. The MCP client
  // adds a few names of its own, such as USERNAME, but these values win over its defaults.
  const binDir = join(project, 'node_modules/.bin');
  const { SystemRoot, ComSpec, PATHEXT } = process.env;
  const env: Record<string, string> = {
    ...(process.platform === 'win32' ? { SystemRoot: SystemRoot!, ComSpec: ComSpec!, PATHEXT: PATHEXT! } : {}),
    PATH: [binDir, dirname(process.execPath)].join(delimiter),
    HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData/Roaming'), LOCALAPPDATA: join(home, 'AppData/Local'),
    TEMP: temp, TMP: temp, TMPDIR: temp, LOADOUT_HOME: loadoutHome,
  };

  // Every module loads, including those only some commands import, with only production dependencies installed.
  const imports = modules.filter((m) => m !== 'cli.js').map((m) => pathToFileURL(join(installed, 'dist', m)).href);
  run(process.execPath, ['--input-type=module', '-e', 'for (const m of process.argv.slice(1)) await import(m)', ...imports], { cwd, env });

  // Synthetic host setup. The home must hold exactly this afterwards, new folders included.
  const hostFiles = { '.claude/settings.json': '{"smoke":true}', '.codex/config.toml': 'smoke = true\n', '.agents/skills/own/SKILL.md': '---\nname: own\ndescription: The user\'s own skill\n---\n' };
  for (const [path, text] of Object.entries(hostFiles)) {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), text);
  }
  const homeState = () => readdirSync(home, { recursive: true, encoding: 'utf8' }).sort().map((f) => [f, lstatSync(join(home, f)).isFile() && readFileSync(join(home, f), 'utf8')]);
  const before = homeState();
  writeFileSync(join(loadoutHome, 'config.json'), JSON.stringify({ router: 'lexical' }));
  for (const [name, front, body] of [['release-steps', 'disable-model-invocation: true\n', 'MANUAL-BODY'], ['invoice-tables', '', 'AUTO-BODY']] as const) {
    mkdirSync(join(loadoutHome, 'library/skills', name), { recursive: true });
    writeFileSync(join(loadoutHome, 'library/skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: Extract invoice tables from supplier documents\n${front}---\n${body}\n`);
  }

  for (const [plugin, host] of [['loadout', 'claude'], ['loadout-codex', 'codex']] as const) {
    const command: string = json(join(ROOT, 'plugins', plugin, 'hooks/hooks.json')).hooks.UserPromptSubmit[0].hooks[0].command;
    // A failing hook also exits 0 and adds nothing, but says so on stderr, which run() refuses.
    const hook = (prompt: string) => {
      const out = run(command, [], { shell: true, cwd, env, input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: randomUUID(), cwd, prompt }) });
      return out && (JSON.parse(out).hookSpecificOutput.additionalContext as string);
    };
    assert.match(hook('/release-steps for the next version'), /MANUAL-BODY/, `${host}: a leading command adds a manual skill`);
    // Both in one prompt, so the manual skill's absence cannot come from a hook that finds nothing.
    const prose = hook('use the invoice-tables skill, then the release-steps skill');
    assert.match(prose, /AUTO-BODY/, `${host}: prose adds a named skill`);
    assert.doesNotMatch(prose, /MANUAL-BODY|release-steps/, `${host}: prose does not add a manual skill`);

    const server = json(join(ROOT, 'plugins', plugin, '.mcp.json')).mcpServers.loadout as { command: string; args: string[]; env: Record<string, string> };
    const transport = new StdioClientTransport({ command: server.command, args: server.args, cwd, env: { ...env, ...server.env }, stderr: 'pipe' });
    let stderr = '';
    transport.stderr?.on('data', (chunk) => { stderr += chunk; });
    const client = new Client({ name: 'package-smoke', version: '1' });
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, JSON.stringify(result));
      return JSON.stringify(result.content);
    };
    try {
      await client.connect(transport);
      const { tool, input } = json(join(ROOT, 'plugins', plugin, 'hooks/server.json')).hooks.UserPromptSubmit[0].hooks[0] as { tool: string; input: Record<string, string> };
      assert.deepEqual((await client.listTools()).tools.map((t) => t.name), [...SEARCH_TOOLS, tool]);
      const found = await call('find_tools', { goal: 'Extract invoice tables from supplier documents' });
      assert.match(found, /invoice-tables/);
      assert.doesNotMatch(found, /release-steps/);
      assert.match(await call('load_skill', { skill: 'invoice-tables' }), /AUTO-BODY/);
      // The plugin's other hook handler, with the arguments it declares. A skill named with / needs no Jev.
      const event: Record<string, string> = { '${session_id}': randomUUID(), '${prompt_id}': randomUUID(), '${turn_id}': randomUUID(), '${prompt}': '/release-steps for the next version', '${cwd}': cwd };
      const args = Object.fromEntries(Object.entries(input).map(([name, field]) => [name, event[field]]));
      assert.match(await call(tool, args), /MANUAL-BODY/, `${host}: the running server answers the prompt hook`);
    } finally {
      await client.close();
    }
    assert.equal(stderr, '', `${host}: the MCP server wrote to stderr`);
  }

  assert.deepEqual(homeState(), before);

  // `npm link` can put another `loadout` beside node. Mark the installed one, to show that it is what
  // the commands above ran.
  writeFileSync(join(installed, 'dist/cli.js'), '#!/usr/bin/env node\nprocess.exit(42);\n');
  assert.equal(spawnSync('loadout', { shell: true, cwd, env, timeout: 30_000 }).status, 42, 'another loadout answered');

  console.log(`package smoke passed: ${packed.filename}, ${packed.files.length} files, node ${process.version}, ${process.platform}`);
} finally {
  // Windows can hold the server's files briefly after it exits.
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
