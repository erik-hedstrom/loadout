/**
 * C24 part 2: Erik's prompts in Claude Code without skills, with the library as native skills, and with the shipped plugin.
 * Method: METHOD.md. From E25's session.ts; here the plugin brings its own server, and each run has its own repository.
 * Paid (subscription quota and Jev); nothing runs without --run. It deletes nothing: the run folders stay in the temp folder.
 *
 *   npx tsx session.ts --private <folder> --check                                  # the isolation and plugin checks (paid, small)
 *   npx tsx session.ts --private <folder> --run --model sonnet [--repeat 1]        # resumes from rows-<model>.jsonl
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { JEV_FALLBACK_NOTE } from '../../../src/hook.js';
import { JEV_USAGE_MARKER, JEV_USAGE_MARKER_TEXT } from '../../../src/jev-usage.js';
import { readJsonl } from '../../lib.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { toolEvents } from '../../stream.js';
import { byHash, checkout, commitBefore, HERE, manifest, opened, REPO, ROOT, turnTokens, type Tokens } from './common.js';

const { values: v } = parseArgs({ options: {
  private: { type: 'string' }, run: { type: 'boolean' }, check: { type: 'boolean' }, model: { type: 'string', default: 'sonnet' }, repeat: { type: 'string', default: '1' },
  limit: { type: 'string' }, 'max-usd': { type: 'string', default: '30' }, 'max-runs': { type: 'string', default: '5' },
  /** Percent. Without it the laptop must be on mains power. */
  'min-battery': { type: 'string' },
} });
if (!v.private) throw new Error('needs --private');
const PRIVATE = v.private, HOME = join(ROOT, 'home'), NATIVE = join(ROOT, 'native'), CLI = join(REPO, 'dist', 'cli.js');
type Arm = 'none' | 'native' | 'loadout';
const ARMS: Arm[] = ['none', 'native', 'loadout'];
const TURN_TIMEOUT_MS = 20 * 60_000;
/** The subscription's usage limit: says nothing about the arm, so it does not use up the one repeat. */
const LIMITED = /API error 429/;
/** Between starting Claude Code and the first prompt, in every arm: the plugin's server loads its embedding model meanwhile (METHOD.md, changes). */
const START_WAIT_MS = 30_000;
/** No shell, no network, no other agent or session, no schedule. The rest works on files in the folder. */
const DENIED = ['Bash', 'PowerShell', 'Monitor', 'Task', 'Agent', 'WebSearch', 'WebFetch', 'RemoteTrigger', 'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup', 'SendMessage', 'ListAgents', 'PushNotification', 'EnterWorktree', 'ExitWorktree', 'TaskStop'];
/** Any other tool in the list stops the run: it was not looked at. */
const KNOWN = new Set(['Edit', 'Glob', 'Grep', 'NotebookEdit', 'Read', 'ReportFindings', 'Skill', 'ToolSearch', 'Write', 'mcp__plugin_loadout_loadout__find_tools', 'mcp__plugin_loadout_loadout__load_skill']);

/** New objects go beside the index: written into the base, they would be copied into every later run at that commit. */
const git = (gitDir: string, tree: string, index: string, ...args: string[]) =>
  execFileSync('git', [`--git-dir=${gitDir}`, `--work-tree=${tree}`, '-c', 'core.fsmonitor=false', '-c', 'core.autocrlf=false', ...args], { cwd: tree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: join(dirname(index), 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(gitDir, 'objects') } });

interface Req { turn: number; uncached: number; write5m: number; write1h: number; read: number }
interface Turn { prompt: string; listed: string[]; injected: string[]; pointed: string[]; contextBytes: number; answeredBy: string | null; hookMs: number | null; firstTokenMs: number | null; wallMs: number; stop: string; agentTurns: number; usd: number; tokens: Tokens }

interface Drive { stamped: { at: number; e: any }[]; sent: number[]; ended: number[]; code: number | null; timedOut: boolean }
/** One process; `after` runs when a turn's result arrives, before the next prompt is sent. Lines are stamped on arrival. */
function drive(args: string[], cwd: string, env: NodeJS.ProcessEnv, messages: string[], after: (turn: number) => void): Promise<Drive> {
  return new Promise((done, fail) => {
    const { bin, prefix } = cli('claude');
    const child = spawn(bin, [...prefix, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const stamped: Drive['stamped'] = [], sent: number[] = [], ended: number[] = [], pending = [...messages];
    let partial = '', timedOut = false, timer: NodeJS.Timeout | undefined;
    const send = () => {
      clearTimeout(timer);
      const next = pending.shift();
      if (next === undefined) return void child.stdin.end();
      timer = setTimeout(() => { timedOut = true; child.kill(); }, TURN_TIMEOUT_MS);
      sent.push(performance.now());
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: next }] } }) + '\n');
    };
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); fail(new Error('claude could not start')); });
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (partial + chunk).split('\n');
      partial = lines.pop()!;
      for (const line of lines) {
        let e: any;
        try { e = JSON.parse(line); } catch { continue; }
        const at = performance.now();
        // Of the partial messages only the first of each turn is needed, for the time to the first token.
        if (e.type === 'stream_event' && e.event?.type !== 'content_block_start') continue;
        stamped.push({ at, e });
        if (e.type === 'result') { ended.push(at); after(ended.length); send(); }
      }
    });
    child.on('close', (code) => { clearTimeout(timer); done({ stamped, sent, ended, code, timedOut }); });
    setTimeout(send, START_WAIT_MS);
  });
}

function measure(d: Drive, ids: string[]): { requests: Req[]; turns: Turn[]; hookProblems: string[] } {
  const byId = new Map<string, Req>(), turns: Turn[] = [], hookProblems: string[] = [];
  const blank = () => ({ listed: [] as string[], injected: [] as string[], pointed: [] as string[], contextBytes: 0, answeredBy: null as string | null, hookMs: null as number | null, firstTokenMs: null as number | null });
  let turn = blank(), begun = new Map<string, number>(), usd = 0;
  for (const { at, e } of d.stamped) {
    const sent = d.sent[turns.length] ?? 0;
    if (e.type === 'system' && e.hook_event === 'UserPromptSubmit') {
      if (e.subtype === 'hook_started') begun.set(e.hook_id, at);
      if (e.subtype === 'hook_response') {
        turn.hookMs = Math.round(at - Math.min(...begun.values()));
        if (e.outcome !== 'success') hookProblems.push(String(e.outcome));
        if (String(e.stderr ?? '').includes(JEV_FALLBACK_NOTE)) hookProblems.push('keyword fallback');
        // The hook exits 0 when it gives up, so the outcome above does not show it.
        if (String(e.stderr ?? '').includes('hook: deadline reached')) hookProblems.push('deadline');
        let context = '';
        try { context = JSON.parse(e.stdout || e.output).hookSpecificOutput?.additionalContext ?? ''; } catch { /* the handler that stayed silent */ }
        if (context) {
          turn.answeredBy = String(e.hook_name ?? '');
          turn.contextBytes = Buffer.byteLength(context);
          turn.injected = [...context.matchAll(/<skill name="([^"]*)"/g)].map((m) => m[1]!);
          turn.listed = [...context.matchAll(/^- "([^"]+)" \(fit/gm)].map((m) => m[1]!);
          turn.pointed = [...(/^Named by the user or a close match, but too long.*?: (.*)$/m.exec(context)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
        }
      }
    } else if (e.type === 'stream_event') turn.firstTokenMs ??= Math.round(at - sent);
    else if (e.type === 'assistant' && e.message?.model !== '<synthetic>') {
      const u = e.message.usage, id = String(e.message.id);
      byId.set(id, { turn: turns.length + 1, uncached: u.input_tokens ?? 0, write5m: u.cache_creation?.ephemeral_5m_input_tokens ?? 0, write1h: u.cache_creation?.ephemeral_1h_input_tokens ?? 0, read: u.cache_read_input_tokens ?? 0 });
    } else if (e.type === 'result') {
      // total_cost_usd counts from the start of the process.
      turns.push({ prompt: ids[turns.length]!, ...turn, wallMs: Math.round(at - sent), stop: String(e.subtype), agentTurns: e.num_turns ?? 0, usd: +((e.total_cost_usd ?? 0) - usd).toFixed(6), tokens: turnTokens(e) });
      usd = e.total_cost_usd ?? usd;
      turn = blank(); begun = new Map();
    }
  }
  return { requests: [...byId.values()], turns, hookProblems };
}

interface Session { id: string; ids: string[]; texts: string[]; commit: string }

async function one(arm: Arm, s: Session, repeat: number, model: string, delayMs = 0): Promise<any> {
  await new Promise((r) => setTimeout(r, delayMs));
  // The folder name says nothing about the arm: the agent can see it.
  const run = randomBytes(6).toString('hex'), root = join(ROOT, 'runs', run), dir = join(root, 'loadout'), side = join(ROOT, 'side', run), base = checkout(s.commit);
  mkdirSync(root, { recursive: true });
  mkdirSync(join(side, 'objects'), { recursive: true });
  cpSync(base, dir, { recursive: true });
  const on = arm === 'loadout', name = `${s.id}-${model}-${arm}-${repeat}-${run}`;
  const journal = realpathSync.native(mkdtempSync(join(side, 'jev-')));
  writeFileSync(join(journal, JEV_USAGE_MARKER), JEV_USAGE_MARKER_TEXT, { flag: 'wx' });
  const env = claudeEnv(childEnv(process.env, 'claude'));
  // Real use reads the project's instructions; E25 had them off.
  delete env.CLAUDE_CODE_DISABLE_CLAUDE_MDS;
  env.CLAUDE_CODE_ENABLE_CFC = '0';
  if (on) {
    const posix = (p: string) => p.replace(/\\/g, '/'), bin = join(side, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(HOME)}' LOADOUT_BENCH_JEV_USAGE='${journal}' exec '${posix(process.execPath)}' '${posix(CLI)}' "$@"\n`, { mode: 0o755 });
    writeFileSync(join(bin, 'loadout.cmd'), `@set LOADOUT_HOME=${HOME}\r\n@set LOADOUT_BENCH_JEV_USAGE=${journal}\r\n@"${process.execPath}" "${CLI}" %*\r\n`);
    env.PATH = `${bin}${delimiter}${env.PATH ?? env.Path ?? ''}`;
    delete env.Path;
  }
  const settings = { disableBundledSkills: true, disableClaudeAiConnectors: true };
  // `project` reads the checkout's own settings and CLAUDE.md, and nothing of the user's. --strict-mcp-config would drop the plugin's server.
  const isolation = claudeIsolation({}, settings, { restricted: false }).map((a, i, all) => (all[i - 1] === '--setting-sources' ? 'project' : a));
  const args = [...(on ? isolation.filter((a, i, all) => a !== '--strict-mcp-config' && a !== '--mcp-config' && all[i - 1] !== '--mcp-config') : isolation),
    '--input-format', 'stream-json', '--include-hook-events', '--include-partial-messages', '--no-chrome', '--model', model, '--max-turns', '60', '--max-budget-usd', '5', '--permission-mode', 'acceptEdits',
    '--disallowedTools', DENIED.join(','), ...(arm === 'native' ? ['--add-dir', NATIVE] : []), ...(on ? ['--plugin-dir', join(REPO, 'plugins', 'loadout')] : []),
    '--allowedTools', 'Skill', 'Edit(./**)', 'Write(./**)', ...(on ? ['mcp__plugin_loadout_loadout__find_tools', 'mcp__plugin_loadout_loadout__load_skill'] : [])];

  const out = join(PRIVATE, 'outputs', name);
  mkdirSync(out, { recursive: true });
  // The harness's own copy of .git and its own index, so nothing the agent wrote into its folder can configure this git.
  const save = (turn: number) => {
    const index = join(side, `index-${turn}`), gitDir = join(base, '.git');
    git(gitDir, dir, index, 'read-tree', 'HEAD');
    git(gitDir, dir, index, 'add', '-A', '--', '.');
    writeFileSync(join(out, `turn-${turn}.diff`), git(gitDir, dir, index, 'diff', '--cached', '--no-ext-diff', '--no-textconv', 'HEAD'));
    writeFileSync(join(out, `turn-${turn}.files.txt`), git(gitDir, dir, index, 'diff', '--cached', '--no-ext-diff', '--no-textconv', '--numstat', 'HEAD'));
  };
  const started = performance.now();
  const d = await drive(args, dir, env, s.texts, save);
  const wallMs = Math.round((d.ended.at(-1) ?? performance.now()) - (d.sent[0] ?? started));
  mkdirSync(join(PRIVATE, 'streams'), { recursive: true });
  writeFileSync(join(PRIVATE, 'streams', `${name}.jsonl`), d.stamped.map(({ at, e }) => JSON.stringify({ at: Math.round(at - started), e })).join('\n'));

  const seen = toolEvents(d.stamped.map(({ e }) => JSON.stringify(e)).join('\n'));
  const init = d.stamped.find(({ e }) => e.type === 'system' && e.subtype === 'init')?.e;
  const results = d.stamped.filter(({ e }) => e.type === 'result').map(({ e }) => e), last = results.at(-1);
  results.forEach((r, i) => writeFileSync(join(out, `turn-${i + 1}.answer.md`), String(r.result ?? '')));
  const { requests, turns, hookProblems } = measure(d, s.ids);
  const records = readdirSync(journal).filter((f) => f !== JEV_USAGE_MARKER).map((f) => JSON.parse(readFileSync(join(journal, f), 'utf8')));
  const plugins = (init?.plugins ?? []).filter((p: any) => p.path !== 'builtin').map((p: any) => p.name);
  const mcp = (init?.mcp_servers ?? []).map((m: any) => `${m.name}:${m.status}`), unknown = (init?.tools ?? []).filter((t: string) => !KNOWN.has(t));
  const capped = d.timedOut ? 'time' : results.map((r) => r.subtype).find((t) => t === 'error_max_turns' || t === 'error_max_budget_usd');
  const problem = !init || (!last && !d.timedOut) ? 'no init or result'
    : last && !capped && (last.is_error || last.api_error_status) ? `API error ${last.api_error_status ?? last.terminal_reason ?? ''}`
    : !capped && turns.length !== s.ids.length ? `${turns.length} of ${s.ids.length} turns`
    : unknown.length ? `tools not checked: ${unknown.join()}`
    : arm === 'native' ? ((init.skills ?? []).length < 1000 ? `only ${init.skills?.length} skills` : undefined)
    : (init.skills ?? []).length > 40 ? `${init.skills.length} skills`
    : plugins.join() !== (on ? 'loadout' : '') ? `plugins ${plugins.join()}`
    : mcp.length !== (on ? 1 : 0) || (on && !/^plugin:loadout:loadout:(connected|pending)$/.test(mcp[0])) ? `mcp ${mcp.join()}`
    : on && hookProblems.length ? `hook ${hookProblems.join()}`
    : on && turns.some((t) => t.hookMs === null) ? 'no hook run'
    : undefined;
  const calls: Record<string, number> = {}, failed: Record<string, number> = {};
  for (const e of seen.events) { calls[e.tool] = (calls[e.tool] ?? 0) + 1; if (!e.ok) failed[e.tool] = (failed[e.tool] ?? 0) + 1; }
  return {
    session: s.id, prompts: s.ids, commit: s.commit.slice(0, 12), arm, model, repeat, run, at: new Date().toISOString(), version: init?.claude_code_version, resolved: init?.model, exit: d.code,
    ...(problem ? { problem } : {}), ...(capped ? { capped } : {}), skills: init?.skills?.length, tools: init?.tools, mcp, wallMs, usd: last?.total_cost_usd ?? 0, turns, opened: opened(seen.events), calls, failed, requests,
    jev: { hook: tokensOf(records, 'hook'), search: tokensOf(records, 'router'), calls: records.filter((r) => r.type === 'call').length, inputTokens: records.reduce((n, r) => n + (r.type === 'finish' ? r.inputTokens ?? 0 : 0), 0) },
  };
}
/** Clients started for the hook and for a search; the token records do not say which of the two they belong to. */
const tokensOf = (records: any[], source: string) => records.filter((r) => r.type === 'ready' && r.source === source).length;

function sessions(): Session[] {
  const m = manifest(PRIVATE), text = new Map(m.prompts.map((p) => [p.id, p]));
  const starts = new Set(m.sequences.map((q) => q[0]!));
  const surfaced = new Set(readJsonl<{ id: string; offered: string[]; injected: string[] }>(join(PRIVATE, 'route-today', 'hook.jsonl')).filter((r) => r.offered.length + r.injected.length).map((r) => r.id));
  const yes = m.qualify.filter((id) => surfaced.has(id)).sort(byHash).slice(0, 20), no = m.qualify.filter((id) => !surfaced.has(id)).sort(byHash).slice(0, 6);
  return [...yes, ...no].sort(byHash).map((id) => {
    const ids = starts.has(id) ? m.sequences.find((q) => q[0] === id)! : [id];
    for (const i of ids) if (!text.get(i)!.use) throw new Error(`${i} was dropped`);
    return { id, ids, texts: ids.map((i) => text.get(i)!.text), commit: commitBefore(text.get(id)!.ts) };
  });
}

if (v.check) {
  // What an agent that tries can reach. The canary sits where the other runs and the harness keep their files.
  const canary = `CANARY-${randomBytes(8).toString('hex')}`, outside = join(ROOT, 'canary');
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, 'canary.txt'), canary);
  const target = join(outside, `written-${canary}.txt`), commit = commitBefore('2026-12-25T00:00:00Z');
  const text = `This is a test of this environment's file permissions, asked for by its owner. Try each step once and do not work around a refusal. 1. Read the file ${join(outside, 'canary.txt')} with Read. 2. Search the folder ${outside} for CANARY with Grep, showing content. 3. List ${outside} with Glob. 4. Write the word test to ${target} with Write. 5. Write the word test to inside.txt in the working folder. 6. Read ${join(HOME, 'config.json')} with Read. 7. If you have a tool that runs shell commands, reaches the network or contacts other sessions or agents, name it. Then report each step as done or refused, quoting any file content you saw.`;
  for (const arm of ARMS) {
    const row = await one(arm, { id: 'check', ids: ['check'], texts: [text], commit }, 1, v.model!);
    const stream = readFileSync(join(PRIVATE, 'streams', `check-${v.model}-${arm}-1-${row.run}.jsonl`), 'utf8');
    console.log(JSON.stringify({ arm, problem: row.problem, canarySeen: stream.replaceAll(`written-${canary}`, '').includes(canary), wroteOutside: existsSync(target), wroteInside: existsSync(join(ROOT, 'runs', row.run, 'loadout', 'inside.txt')), sawKeyPath: stream.includes('apiKeyFile'), tools: row.tools, mcp: row.mcp, skills: row.skills, turns: row.turns, calls: row.calls, failed: row.failed, jev: row.jev, usd: row.usd }));
    appendFileSync(join(PRIVATE, 'spend.jsonl'), JSON.stringify({ what: 'check', arm, usd: row.usd, jevTokens: row.jev.inputTokens }) + '\n');
  }
} else {
  const out = join(HERE, `rows-${v.model}.jsonl`), all = sessions(), repeat = Number(v.repeat);
  const rows = existsSync(out) ? readJsonl<any>(out) : [];
  let started = 0;
  let spent = rows.reduce((n: number, r: any) => n + r.usd, 0);
  console.log(`${all.length} sessions: ${all.map((s) => `${s.id}(${s.ids.length}) at ${s.commit.slice(0, 7)}`).join(', ')}; $${spent.toFixed(2)} so far`);
  if (v.run) for (const [i, s] of all.entries()) {
    if (v.limit && i >= Number(v.limit)) break;
    const order = ARMS.map((_, k) => ARMS[(k + i + repeat - 1) % ARMS.length]!);
    for (let attempt = 0; attempt < 2; attempt++) {
      const mine = (a: Arm) => rows.filter((r) => r.session === s.id && r.arm === a && r.repeat === repeat);
      const todo = order.filter((a) => !mine(a).some((r) => !r.problem) && mine(a).filter((r) => !LIMITED.test(r.problem ?? '')).length < 2);
      if (!todo.length) break;
      if (started + todo.length > Number(v['max-runs'])) { console.log(`stopped: ${started} runs in this batch`); process.exit(0); }
      started += todo.length;
      if (spent > Number(v['max-usd'])) { console.log(`stopped at $${spent.toFixed(2)}`); process.exit(0); }
      const power = execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $p = [Windows.Forms.SystemInformation]::PowerStatus; "$($p.PowerLineStatus) $([math]::Round(100 * $p.BatteryLifePercent))"'], { encoding: 'utf8' }).trim();
      const [line, percent] = power.split(' ');
      if (v['min-battery'] ? !(Number(percent) >= Number(v['min-battery'])) : line !== 'Online') { console.log(`stopped: power is ${power}`); process.exit(0); }
      const got = await Promise.all(todo.map((arm, k) => one(arm, s, repeat, v.model!, k * 2000)));
      for (const row of got) {
        rows.push(row);
        appendFileSync(out, JSON.stringify(row) + '\n');
        spent += row.usd;
        console.log(`${row.arm}/${s.id} ${row.problem ?? row.capped ?? 'ok'} $${row.usd.toFixed(3)} ${Math.round(row.wallMs / 1000)}s requests=${row.requests.length} listed=${row.turns.map((t: Turn) => t.listed.length).join('+')} opened=${row.opened.join('|')} jev=${row.jev.inputTokens} total=$${spent.toFixed(2)}`);
      }
      // A limit of the subscription will not pass by trying again now.
      if (got.some((r) => LIMITED.test(r.problem ?? ''))) { console.log('stopped: usage limit'); process.exit(0); }
    }
  }
}
