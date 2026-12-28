#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, writeDefaultConfig, type Config } from './config.js';
import { jevClient } from './jev.js';
import { jevUsageJournal } from './jev-usage.js';
import { BATCH_REFUSAL, claudeArgs, CLAUDE_USE_HOOK, codexArgs, hostSetup, HOSTS, isolateConflict, launch, materialize, pathTranslator, printable, windowsPath, type Agent, type Host } from './launch.js';
import { addFromGitHub, addSkills, librarySources, parseGitHub, scanLibrary, skillExcerpt, type AddResult } from './library.js';
import { repoSignals } from './repo.js';
import { route } from './route.js';
import { libraryEmbeddings, stopEmbeddings } from './embed.js';
import { doctor, formatDoctor, onPath } from './doctor.js';
import { detectHosts, interactive, PACKS, packSources, wizard } from './init.js';
import { resetSession, type HookInput } from './hook.js';
import { answerPrompt, warmPromptHook, withinDeadline } from './prompt-hook.js';
import { reportJson, type Capability, type RouteDecision } from './types.js';
import { systemError } from './system-error.js';
import { labelDecisions, readJournal, recordUse, summary } from './trial.js';

const USAGE = `loadout — pick the model, skills and MCP servers for each agent session

Usage:
  loadout init [--key-file <path>] [--pack <name>]...
                                          Write ~/.loadout/config.json and add starter packs
                                          (${PACKS.map((p) => p.name).join(', ')}); with no flags in a
                                          terminal, asks, then prints host setup
  loadout add <dir|github-url>...         Copy skills into the library (searches recursively)
  loadout list [--json] [--sources]       Show the library (--sources: the add commands that rebuild it)
  loadout audit [--json] [--adopt]        Estimate installed listings; optionally copy skills to ~/.loadout
  loadout audit --usage [--all] [--json]  Count which MCP servers Claude Code connected and called, from its
                                          local transcripts of this project (--all: of every project)
  loadout route [--json] [--lexical] <task>
                                          Show what would be selected, without launching
  loadout claude [--dry-run] [--headless] [--isolate] <task> [-- <claude args>]
  loadout codex  [--dry-run] [--headless] [--isolate] <task> [-- <codex args>]
                                          --headless runs once and exits (claude -p / codex exec)
                                          --isolate hides your own MCP servers (codex: needs --headless)
  loadout mcp [--lexical]                 Serve the library over MCP (stdio): find_tools, load_skill,
                                          and a gateway to the library's MCP servers
  loadout mcp --http [--port 8787] [--host 127.0.0.1] [--token-file f] [--allowed-host h]
                                          The same over Streamable HTTP (skills only), for remote hosts
                                          such as ChatGPT behind a tunnel
  loadout hook claude|codex [--windows-paths]
                                          UserPromptSubmit hook: routes each prompt and adds the skills
                                          that fit as context (reads the hook JSON on stdin).
                                          SessionStart hook: after a compaction, lets them be added again
  loadout setup <host> [--windows]        Print plugin, hook and MCP setup instructions for a host:
                                          ${HOSTS.join(', ')}
  loadout trial                           Summarise the opt-in trial journal (docs/trial.md)
  loadout trial label                     Judge its decisions, drawn at random
  loadout trial hook                      Print the Claude Code hook that records which skills the agent opens
  loadout doctor                          Check the key (one Jev call), library, index and hosts; read-only

The library lives in ~/.loadout/library (override with LOADOUT_HOME):
  skills/<name>/SKILL.md   and   mcp.json ({"mcpServers": {...}}, optional "description" per server)

Jev routing needs TYPESAFE_API_KEY, or "jev.apiKeyFile" in the config.`;

function fail(message: string): never {
  console.error(`loadout: ${message}`);
  process.exit(1);
}

function splitPassthrough(argv: string[]): [string[], string[]] {
  const i = argv.indexOf('--');
  return i === -1 ? [argv, []] : [argv.slice(0, i), argv.slice(i + 1)];
}

/** The Jev client, or undefined (lexical routing) when switched off or no key is set. Notes go to stderr. */
function router(config: Config, lexical: boolean) {
  const apiKey = lexical || config.router === 'lexical' ? undefined : resolveApiKey(config);
  if (!apiKey && !lexical && config.router === 'jev') {
    console.error('loadout: no TypeSafe API key found; falling back to the lexical router');
  }
  return apiKey ? jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: config.jev.model, onUsage: jevUsageJournal(config.jev.inputPricePerMTok) }) : undefined;
}

/** `loadout add` for each spec, printing what happened; returns how many failed. */
function addSources(specs: string[]): number {
  let failed = 0;
  for (const [index, spec] of specs.entries()) {
    let r: AddResult;
    const github = parseGitHub(spec);
    try {
      if (github) r = addFromGitHub(spec, paths.library());
      else {
        const source = resolve(spec);
        // addSkills treats a missing root as an empty pack; reject it with an errno reason instead.
        statSync(source);
        r = addSkills(source, paths.library());
      }
    } catch (err) {
      // A mistyped source or an underlying filesystem/git error can contain a pasted credential.
      console.error(`loadout: source ${index + 1} of ${specs.length}: ${github ? 'GitHub import failed' : 'could not add source'}: ${systemError(err)}`);
      failed++;
      continue;
    }
    const total = r.added.length + r.updated.length;
    console.log(`${spec}: ${total ? `${r.added.length} added, ${r.updated.length} updated` : 'no skills found'}`);
    for (const { name, folder } of r.renamed) console.log(`  "${printable(name)}" already exists from another source; installed as ${folder}`);
    for (const { path, reason } of r.skipped) console.log(`  skipped ${printable(path)}: ${reason}`);
  }
  return failed;
}

/** `loadout setup <host>`'s output. */
function setupText(host: Host, windowsFlag?: boolean): string {
  // Desktop apps on a WSL machine are Windows apps; the CLIs follow where they are installed.
  const desktop = host === 'claude-desktop' || host === 'cursor';
  const windows = windowsFlag ?? (Boolean(process.env.WSL_DISTRO_NAME) && (desktop || pathTranslator(onPath(host === 'claude-code' ? 'claude' : host))('/') !== '/'));
  const { where, snippet } = hostSetup(host, windows);
  return `# ${where}\n${snippet}`;
}

const note = (message: string) => console.error(`loadout: ${message}`);
const embeddingsFor = (library: Capability[], config: Config) => (config.embeddings ? libraryEmbeddings(library, paths.embeddings(), note) : Promise.resolve(undefined));

async function decide(task: string, config: Config, lexical: boolean): Promise<RouteDecision> {
  const library = scanLibrary(paths.library(), { cache: true });
  if (library.length === 0) note(`library is empty (${paths.library()}); continuing with no extra capabilities`);
  const client = router(config, lexical);
  // Embeddings only feed the Jev router's candidate list; keyword routing never waits for them.
  const embeddings = client ? await embeddingsFor(library, config) : undefined;
  return route({ task, repo: repoSignals(process.cwd()), library, config, client, excerpt: skillExcerpt, embeddings });
}

function explain(decision: RouteDecision, model?: string): string {
  const { stats } = decision;
  const n = (x: number) => x.toLocaleString('en');
  const cost = stats.costUsd !== undefined ? `, $${stats.costUsd.toFixed(6)}` : '';
  const tokens = stats.inputTokens !== undefined ? `, ${n(stats.inputTokens)} tokens` : '';
  const lines = [`router: ${decision.router} — ${n(stats.candidates)}/${n(stats.librarySize)} candidates in ${n(stats.ms)} ms${tokens}${cost}`];
  if (decision.need !== undefined) {
    lines.push(`need:   ${decision.need.toFixed(2)} — ${decision.quiet ? 'general coding is enough; nothing loaded' : 'a specialised skill is likely useful'}`);
  }
  lines.push(
    `tier:   ${decision.tier}${model ? ` → ${model}` : ''}${
      decision.tierProbabilities
        ? `  (${Object.entries(decision.tierProbabilities).map(([t, p]) => `${t} ${p?.toFixed(2)}`).join(', ')})`
        : ''
    }`,
  );
  if (decision.warning) lines.push(`warning: ${decision.warning}`);
  const loadedLabel = (s: { inject?: string }) => (s.inject === 'mentioned' ? 'loaded, injected (you named it)' : s.inject === 'clear' ? 'loaded, injected (clear winner)' : 'loaded ');
  const shown = [
    ...decision.selected.map((s) => ({ s, mark: s.inject ? '◆' : '●', label: loadedLabel(s) })),
    ...decision.suggested.map((s) => ({ s, mark: '○', label: 'offered' })),
  ];
  if (shown.length === 0) {
    lines.push('skills: none');
  } else {
    lines.push(decision.router === 'jev' ? 'skills: (fit: how well each matches the request, 0-1)' : 'skills: (relative lexical score)');
    // Same-named skills from different sources are told apart by where they came from.
    const counts = new Map<string, number>();
    for (const { s } of shown) counts.set(s.capability.name, (counts.get(s.capability.name) ?? 0) + 1);
    const display = (c: RouteDecision['selected'][number]['capability']) =>
      (counts.get(c.name) ?? 0) > 1 && c.origin ? `${c.name} (${c.origin.replace(/^github\.com\//, '')})` : c.name;
    const width = Math.max(...shown.map(({ s }) => display(s.capability).length));
    for (const { s, mark, label } of shown) {
      const share = s.share !== undefined ? `  share ${s.share.toFixed(2)}` : '';
      const kind = s.capability.kind === 'mcp' ? ' (MCP)' : '';
      lines.push(`  ${mark} ${s.p.toFixed(2)}  ${display(s.capability).padEnd(width)}  ${label}${kind}${share}`);
    }
  }
  return lines.join('\n');
}

/** `loadout hook claude|codex`. Always exits 0; config loading and reading stdin are inside the boundary too. */
async function runHook(rest: string[]): Promise<number> {
  const output = await withinDeadline(async (run) => {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { 'windows-paths': { type: 'boolean' } } });
    // Claude Code and Codex send the same fields (session_id, prompt, cwd) and read the same output.
    if (positionals[0] !== 'claude' && positionals[0] !== 'codex') {
      note('usage: loadout hook claude|codex');
      return undefined;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as HookInput;
    if (input.hook_event_name === 'SessionStart') {
      // No output: the hosts would add it to the context.
      // Also what shadow mode would have added; src/prompt-hook.ts names both folders.
      for (const dir of ['hook', 'hook-shadow']) resetSession(input, join(paths.sessions(), dir));
      return undefined;
    }
    const host: Agent = positionals[0];
    if (input.hook_event_name === 'PostToolUse') {
      const { trial } = loadConfig();
      if (trial !== 'off') recordUse(input, host, trial, scanLibrary(paths.library(), { cache: true }));
      return undefined;
    }
    return answerPrompt(input, run, { host, by: 'process', ...(values['windows-paths'] ? { toPath: windowsPath } : {}) });
  });
  if (output) console.log(output);
  return 0;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'hook') return runHook(rest);
  if (command === 'audit') {
    const { values } = parseArgs({ args: rest, options: { json: { type: 'boolean' }, adopt: { type: 'boolean' }, usage: { type: 'boolean' }, all: { type: 'boolean' } } });
    if (values.usage ? values.adopt : values.all) fail('usage: loadout audit [--json] [--adopt], or loadout audit --usage [--all] [--json]');
    if (values.usage) {
      const { mcpUsage, formatMcpUsage } = await import('./mcp-usage.js');
      const report = mcpUsage(process.cwd(), values.all);
      const text = values.json ? JSON.stringify(report, null, 2) : formatMcpUsage(report);
      // Waited for, because process.exit() cuts off what a pipe has not taken yet (E31: other commands still do).
      await new Promise<void>((resolve, reject) => {
        // A reader such as `head` may close the pipe before the end. Without the listener that is a crash.
        const done = (err?: Error | null) => (err && (err as NodeJS.ErrnoException).code !== 'EPIPE' ? reject(err) : resolve());
        process.stdout.once('error', done).write(`${text}\n`, done);
      });
      return 0;
    }
    const { audit, formatAudit, formatAuditJson } = await import('./audit.js');
    const report = await audit(process.cwd(), Boolean(values.adopt));
    console.log(values.json ? formatAuditJson(report) : formatAudit(report));
    return 0;
  }
  if (command === 'mcp-launch') {
    // Loaded on demand, like mcp.js: relay.js and the MCP SDK added about 90 ms to every hook run.
    const { launchMcp } = await import('./relay.js');
    await launchMcp(rest[0] ?? '', paths.library());
    return 0;
  }
  let config: Config;
  let configError: string | undefined;
  try {
    config = loadConfig();
  } catch (err) {
    // doctor exists to diagnose a broken setup, so it reports the config and checks the rest on defaults.
    if (command !== 'doctor') throw err;
    configError = err instanceof Error ? err.message : 'cannot be read';
    config = DEFAULT_CONFIG;
  }

  switch (command) {
    case 'init': {
      // Fixed text on every rejected argument here: a mistyped value can be a pasted key.
      let values: { 'key-file'?: string; pack?: string[] };
      try {
        ({ values } = parseArgs({ args: rest, options: { 'key-file': { type: 'string' }, pack: { type: 'string', multiple: true } } }));
      } catch {
        fail('usage: loadout init [--key-file <path>] [--pack <name>]...');
      }
      const index = () => embeddingsFor(scanLibrary(paths.library()), config).then(() => {});
      if (interactive(rest, process.stdin, process.stdout)) {
        return wizard(process.stdin, process.stdout, config, {
          add: addSources,
          index,
          hosts: detectHosts(onPath),
          setup: setupText,
        });
      }
      const keyFile = values['key-file'] ? resolve(values['key-file']) : undefined;
      if (keyFile && !existsSync(keyFile)) fail('key file not found; check the path given to --key-file');
      const { sources, unknown } = packSources(values.pack ?? []);
      if (unknown.length) fail(`unknown pack; packs: ${PACKS.map((p) => p.name).join(', ')}`);
      console.log(`wrote ${writeDefaultConfig(keyFile ? { apiKeyFile: keyFile } : {})}`);
      if (!sources.length) return 0;
      const failed = addSources(sources);
      await index();
      return failed ? 1 : 0;
    }

    case 'add': {
      if (rest.length === 0) fail('add needs at least one directory or GitHub URL');
      const failed = addSources(rest);
      // Index new skills now, so the next session does not wait for it.
      await embeddingsFor(scanLibrary(paths.library()), config);
      return failed ? 1 : 0;
    }

    case 'list': {
      const { values } = parseArgs({ args: rest, options: { json: { type: 'boolean' }, sources: { type: 'boolean' } } });
      if (values.sources) {
        const sources = librarySources(paths.library());
        if (values.json) console.log(JSON.stringify(sources, null, 2));
        else
          for (const s of sources) {
            const where = s.origin.startsWith('github.com/') ? `https://${s.origin}` : s.origin;
            console.log(`loadout add ${where}   # ${s.skills} skills${s.revisions.length ? ` @ ${s.revisions.map((r) => r.slice(0, 12)).join(', ')}` : ''}`);
          }
        return 0;
      }
      const library = scanLibrary(paths.library());
      if (values.json) console.log(reportJson(library));
      else {
        for (const c of library) console.log(`${c.kind.padEnd(5)} ${c.name}  ${c.description.slice(0, 80)}`);
        console.log(`${library.length} capabilities in ${paths.library()}`);
      }
      return 0;
    }

    case 'route': {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: { json: { type: 'boolean' }, lexical: { type: 'boolean' } },
      });
      const task = positionals.join(' ').trim();
      if (!task) fail('route needs a task');
      const decision = await decide(task, config, Boolean(values.lexical));
      console.log(values.json ? reportJson(decision) : explain(decision));
      return 0;
    }

    case 'claude':
    case 'codex': {
      const agent: Agent = command;
      if (config.trial === 'shadow') fail(`the config has "trial": "shadow", and a launched session would get skills. Start ${agent} directly, or change "trial"`);
      const [own, passthrough] = splitPassthrough(rest);
      const { values, positionals } = parseArgs({
        args: own,
        allowPositionals: true,
        options: { 'dry-run': { type: 'boolean' }, lexical: { type: 'boolean' }, headless: { type: 'boolean' }, isolate: { type: 'boolean' } },
      });
      const task = positionals.join(' ').trim();
      if (!task) fail(`${agent} needs a task`);
      // Refused before routing: that is a paid Jev call, and a session dir would be left behind.
      if (values.isolate && agent === 'codex' && !values.headless) fail('--isolate for codex needs --headless: interactive Codex has no flag to skip the user config');
      const conflict = values.isolate ? isolateConflict(agent, passthrough) : undefined;
      if (conflict) fail(`--isolate refuses ${conflict} after --: it would undo the isolation`);

      const bin = onPath(agent);
      // Generated arguments can contain arbitrary routed context. Require a native host
      // before routing or writing a session; dry runs only print the command.
      if (!values['dry-run'] && bin && process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)) fail(BATCH_REFUSAL);
      const toPath = pathTranslator(bin);
      const decision = await decide(task, config, Boolean(values.lexical));
      const session = materialize(decision, agent, config, paths.sessions(), toPath, Boolean(values.isolate));
      console.error(explain(decision, session.effort ? `${session.model} (${session.effort})` : session.model));
      console.error(`session: ${session.dir}`);

      const opts = { headless: Boolean(values.headless), isolate: Boolean(values.isolate), toPath };
      const args = agent === 'claude' ? claudeArgs(session, task, passthrough, opts) : codexArgs(session, task, passthrough, opts);
      if (values['dry-run']) {
        // POSIX single quotes: nothing inside is expanded, unlike JSON's double quotes.
        console.log([agent, ...args.map((a) => `'${a.replace(/'/g, `'\\''`)}'`)].join(' '));
        return 0;
      }
      if (!bin) fail(`${agent} not found on PATH`);
      return launch(bin, args, opts);
    }

    case 'mcp': {
      // stdout carries the protocol: everything else goes to stderr.
      const { values } = parseArgs({
        args: rest,
        options: {
          lexical: { type: 'boolean' },
          'windows-paths': { type: 'boolean' },
          http: { type: 'boolean' },
          port: { type: 'string', default: '8787' },
          host: { type: 'string', default: '127.0.0.1' },
          'token-file': { type: 'string' },
          'allowed-host': { type: 'string', multiple: true },
        },
      });
      const toPath = values['windows-paths'] ? windowsPath : undefined;
      const library = scanLibrary(paths.library(), { cache: true });
      // In shadow the server has no tools, so it needs neither the key nor the embedding model.
      const client = router(config, Boolean(values.lexical) || config.trial === 'shadow');
      // Loaded on demand: the MCP SDK is the heaviest import, and only this command needs it.
      const { serveHttp, serveStdio } = await import('./mcp.js');
      if (values.http) {
        let token: string | undefined;
        if (values['token-file']) {
          try {
            token = readFileSync(values['token-file'], 'utf8').trim();
          } catch {
            fail('could not read token file; check the path given to --token-file');
          }
          if (!token) fail('empty token file');
        }
        const { url } = await serveHttp(
          { library, config, client, repo: repoSignals(process.cwd()), embeddings: client ? embeddingsFor(library, config) : undefined },
          { port: Number(values.port), host: values.host!, token, allowedHosts: values['allowed-host'] },
        );
        note(`MCP (skills only) at ${url}${token ? ', bearer token required' : ''}; stop with Ctrl+C`);
        await new Promise(() => {});
      }
      // Set by the plugins' .mcp.json to the host whose hook asks this server. An environment variable, because an older
      // loadout ignores it, while an unknown argument would stop its server from starting.
      const hookHost = (['claude', 'codex'] as const).find((h) => h === process.env.LOADOUT_PROMPT_HOOK);
      if (hookHost && !values.lexical) void warmPromptHook(library, config);
      await serveStdio({
        library,
        config,
        client,
        toolIndex: paths.index(),
        repo: repoSignals(process.cwd()),
        // Loaded in the background: the host's startup timeout must not wait for the model.
        embeddings: client ? embeddingsFor(library, config) : undefined,
        ...(toPath ? { toPath } : {}),
        ...(hookHost ? { promptHook: (input, signal) => withinDeadline((run) => answerPrompt(input, run, { host: hookHost, by: 'server', lexical: values.lexical, ...(toPath ? { toPath } : {}) }), signal) } : {}),
      });
      return 0;
    }

    case 'setup': {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { windows: { type: 'boolean' } } });
      const host = positionals[0] as Host;
      if (!HOSTS.includes(host)) fail(`setup needs a host: ${HOSTS.join(', ')}`);
      console.log(setupText(host, values.windows));
      return 0;
    }

    case 'trial': {
      const { positionals } = parseArgs({ args: rest, allowPositionals: true });
      const action = positionals.join(' ');
      if (action === '') console.log(summary(readJournal(), config.trial));
      else if (action === 'hook') console.log(`# Merge into .claude/settings.local.json in each trial repository, not into ~/.claude/settings.json\n${JSON.stringify(CLAUDE_USE_HOOK, null, 2)}`);
      else if (action !== 'label') fail('usage: loadout trial [label|hook]');
      else if (config.trial === 'off') fail('set "trial" in the config to the mode whose decisions you want to label');
      else await labelDecisions(process.stdin, process.stdout, readJournal(), config.trial);
      return 0;
    }

    case 'doctor': {
      const checks = await doctor(config, (apiKey) => jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: config.jev.model, retries: 0 }));
      if (configError) checks.unshift({ name: 'config', ok: false, detail: configError, fix: `fix or delete ${paths.config()}; the other checks used the defaults` });
      console.log(formatDoctor(checks));
      return checks.every((c) => c.ok !== false) ? 0 : 1;
    }

    case undefined:
    case '-h':
    case '--help':
    case 'help':
      console.log(USAGE);
      return 0;

    default:
      fail(`unknown command\n\n${USAGE}`);
  }
}

main().then(
  async (code) => {
    await stopEmbeddings();
    process.exit(code);
  },
  async (err: unknown) => {
    // Node's argument-parser messages quote both unknown options and unexpected values.
    if (err instanceof Error && 'code' in err && String(err.code).startsWith('ERR_PARSE_ARGS_')) note('invalid arguments; run loadout --help for usage');
    else if (err instanceof Error && 'code' in err) note(`command failed: ${systemError(err)}`);
    else note(err instanceof Error ? err.message : String(err));
    await stopEmbeddings();
    process.exit(1);
  },
);
