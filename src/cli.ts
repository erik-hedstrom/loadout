#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, writeDefaultConfig, type Config } from './config.js';
import { jevClient, UnknownModelError, type SystemOneClient } from './jev.js';
import { jevUsageJournal } from './jev-usage.js';
import { BATCH_REFUSAL, claudeArgs, CLAUDE_USE_HOOK, codexArgs, hostSetup, HOSTS, isolateConflict, launch, materialize, pathTranslator, printable, which, windowsPath, type Agent, type Host } from './launch.js';
import { addFromGitHub, addSkills, librarySources, parseGitHub, scanLibrary, skillExcerpt, type AddResult } from './library.js';
import { repoSignals } from './repo.js';
import { route } from './route.js';
import { cachedEmbeddings, libraryEmbeddings } from './embed.js';
import { doctor, formatDoctor, onPath } from './doctor.js';
import { detectHosts, interactive, PACKS, packSources, wizard } from './init.js';
import { HOOK_DEADLINE_NOTE, HOOK_FAILURE_NOTE, hookOutput, isFollowUp, noKeyWarning, promptContext, resetSession, unknownModelWarning, type HookInput, type Routed } from './hook.js';
import { reportJson, type Capability, type RouteDecision } from './types.js';
import { systemError } from './system-error.js';
import { labelDecisions, readJournal, recordDecision, recordUse, summary } from './trial.js';

const USAGE = `loadout — pick the model, skills and MCP servers for each agent session

Usage:
  loadout init [--key-file <path>] [--pack <name>]...
                                          Write ~/.loadout/config.json and add starter packs
                                          (${PACKS.map((p) => p.name).join(', ')}); with no flags in a
                                          terminal, asks, then prints host setup
  loadout add <dir|github-url>...         Copy skills into the library (searches recursively)
  loadout list [--json] [--sources]       Show the library (--sources: the add commands that rebuild it)
  loadout audit [--json] [--adopt]        Estimate installed listings; optionally copy skills to ~/.loadout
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

/** A prompt hook gives up after this long, adding nothing: the host waits for it before every prompt. */
const HOOK_DEADLINE_MS = 20_000;

/**
 * `loadout hook claude|codex`. Everything, config loading included, is inside
 * one boundary: any problem or the deadline means no output and exit 0.
 */
async function runHook(rest: string[]): Promise<number> {
  // Set once a prompt is to be routed with a trial on; cleared by the first record, so a prompt has only one.
  let journal: ((result: Routed | 'error' | 'deadline') => void) | undefined;
  const deadline = setTimeout(() => {
    console.error(HOOK_DEADLINE_NOTE);
    journal?.('deadline');
    process.exit(0);
  }, HOOK_DEADLINE_MS);
  try {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { 'windows-paths': { type: 'boolean' } } });
    // Claude Code and Codex send the same fields (session_id, prompt, cwd) and read the same output.
    if (positionals[0] !== 'claude' && positionals[0] !== 'codex') {
      note('usage: loadout hook claude|codex');
      return 0;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as HookInput;
    const stateDir = join(paths.sessions(), 'hook');
    if (input.hook_event_name === 'SessionStart') {
      // No output: the hosts would add it to the context.
      resetSession(input, stateDir);
      return 0;
    }
    const host: Agent = positionals[0];
    if (input.hook_event_name === 'PostToolUse') {
      const { trial } = loadConfig();
      if (trial !== 'off') recordUse(input, host, trial, scanLibrary(paths.library(), { cache: true }));
      return 0;
    }
    const prompt = input.prompt?.trim();
    if (!prompt) return 0;
    const config = loadConfig();
    const { trial } = config;
    const shadow = trial === 'shadow';
    let routed: Routed | undefined;
    if (trial !== 'off' && !isFollowUp(prompt)) {
      journal = (result) => {
        journal = undefined;
        recordDecision(input, host, trial, result);
      };
    }
    const apiKey = config.router === 'jev' ? resolveApiKey(config) : undefined;
    // No retries and a short timeout: two Jev requests must fit well inside the deadline.
    const jev = apiKey ? jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: config.jev.model, timeoutMs: 8_000, retries: 0, onUsage: jevUsageJournal(config.jev.inputPricePerMTok, 'hook') }) : undefined;
    // route() turns every Jev failure into a keyword fallback; this one lasts until the user acts, so it is noted here.
    let modelRejected = false;
    const client: SystemOneClient | undefined = jev && {
      ask: (...args) => jev.ask(...args).catch((err: unknown) => {
        modelRejected ||= err instanceof UnknownModelError;
        throw err;
      }),
    };
    let context: string | undefined;
    // Follow-ups add no context, so skip the library and embedding startup cost.
    if (!isFollowUp(prompt)) {
      const library = scanLibrary(paths.library(), { cache: true });
      // Embeddings and repository signals only rank skills route() may pick by itself. Without one, skip
      // loading the embedding package and running git; a manual skill can still be named.
      const ranked = library.some((c) => c.kind === 'skill' && !c.disableModelInvocation);
      const embeddings = ranked && client && config.embeddings ? await cachedEmbeddings(paths.embeddings()) : undefined;
      // After that wait, in case the folder comes or goes meanwhile. Not skipped: process.cwd() throws if it is gone.
      const cwd = input.cwd && existsSync(input.cwd) ? input.cwd : process.cwd();
      // Shadow keeps no session state: nothing was added, so nothing may count as already added.
      context = await promptContext(shadow ? { ...input, session_id: undefined } : input, {
        library,
        config,
        client,
        embeddings,
        repo: ranked ? repoSignals(cwd) : undefined,
        stateDir,
        onRouted: (r) => { routed = r; },
        ...(values['windows-paths'] ? { toPath: windowsPath } : {}),
      });
    }
    // After promptContext, so a throw there cannot use up the once-per-session marker unseen.
    const warning = modelRejected ? unknownModelWarning(input, stateDir) : noKeyWarning(input, { config, client, stateDir });
    // Shadow adds nothing for the agent. The warning goes to the user only, and without it a trial could record
    // nothing but keyword fallbacks unnoticed.
    const answer = shadow ? undefined : context;
    if (answer || warning) console.log(hookOutput(answer, warning));
    if (routed) journal?.(routed);
  } catch {
    console.error(HOOK_FAILURE_NOTE);
    journal?.('error');
  } finally {
    clearTimeout(deadline);
  }
  return 0;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'hook') return runHook(rest);
  if (command === 'audit') {
    const { values } = parseArgs({ args: rest, options: { json: { type: 'boolean' }, adopt: { type: 'boolean' } } });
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

      const bin = which(agent);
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
      await serveStdio({
        library,
        config,
        client,
        toolIndex: paths.index(),
        repo: repoSignals(process.cwd()),
        // Loaded in the background: the host's startup timeout must not wait for the model.
        embeddings: client ? embeddingsFor(library, config) : undefined,
        ...(toPath ? { toPath } : {}),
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
  (code) => process.exit(code),
  (err: unknown) => {
    // Node's argument-parser messages quote both unknown options and unexpected values.
    if (err instanceof Error && 'code' in err && String(err.code).startsWith('ERR_PARSE_ARGS_')) fail('invalid arguments; run loadout --help for usage');
    if (err instanceof Error && 'code' in err) fail(`command failed: ${systemError(err)}`);
    fail(err instanceof Error ? err.message : String(err));
  },
);
