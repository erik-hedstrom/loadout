/**
 * F3: does putting load_skill (or both search tools) in the first request pay? Method: METHOD.md. Adapted from E25's session.ts
 * (part C, loadout arm); its --setup builds the home that --setup here copies. Paid; nothing runs without --run.
 *
 *   npx tsx session.ts --setup
 *   npx tsx session.ts --run --split dev --needs 0:18 --quiet 0:6 --arms today,load,both --out rows-dev-haiku.jsonl
 *   npx tsx session.ts --run --split dev --needs 0:8 --quiet 0:0 --arms today,load --model sonnet --opening --out rows-dev-sonnet.jsonl
 *   npx tsx session.ts --run --split test --needs 20:38 --quiet 8:14 --arms today,load --out rows-test-haiku.jsonl
 */
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG } from '../../../src/config.js';
import { JEV_USAGE_MARKER, JEV_USAGE_MARKER_TEXT } from '../../../src/jev-usage.js';
import { copyOutputs, openedSkills } from '../../ab.js';
import { DATA, readJsonl, RESULTS, splitOf } from '../../lib.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { NOTE } from '../../pairwise.js';
import { heldSecrets } from '../../redact.js';
import { hookFailure, toolEvents } from '../../stream.js';
import { counter } from '../../usage.js';
import { type Arm, buildArms, cliOf, HOME, REPO, ROOT, shimOf } from './arms.js';

const HERE = import.meta.dirname;
const LOAD = 'mcp__loadout__load_skill', FIND = 'mcp__loadout__find_tools';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const { values: v } = parseArgs({ options: {
  setup: { type: 'boolean' }, run: { type: 'boolean' }, split: { type: 'string', default: 'dev' }, needs: { type: 'string', default: '0:0' }, quiet: { type: 'string', default: '0:0' },
  arms: { type: 'string', default: 'today,load' }, model: { type: 'string', default: 'haiku' }, opening: { type: 'boolean' }, out: { type: 'string' }, 'max-usd': { type: 'string', default: '1.2' },
} });

interface Stamped { at: number; e: any }

/** One prompt, one process. Lines are stamped on arrival. `stop` ends the process early (Sonnet's opening phase). */
function drive(args: string[], cwd: string, env: NodeJS.ProcessEnv, message: string, stop: (e: any) => boolean): Promise<{ stdout: string; stamped: Stamped[]; stopped: boolean }> {
  return new Promise((done, fail) => {
    const { bin, prefix } = cli('claude');
    const child = spawn(bin, [...prefix, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const start = performance.now(), stamped: Stamped[] = [];
    let stdout = '', partial = '', stopped = false;
    const timer = setTimeout(() => child.kill(), 480_000);
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); fail(new Error('claude could not start')); });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
      const lines = (partial + chunk).split('\n');
      partial = lines.pop()!;
      for (const line of lines) {
        let e: any;
        try { e = JSON.parse(line); } catch { continue; }
        if (stopped) continue;
        stamped.push({ at: performance.now() - start, e });
        if (e.type === 'result') child.stdin.end();
        else if (stop(e)) { stopped = true; child.kill(); }
      }
    });
    child.on('close', () => { clearTimeout(timer); done({ stdout, stamped, stopped }); });
    child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: message }] } }) + '\n');
  });
}

interface Req { uncached: number; write: number; read: number; output: number; tools: string[]; at: number }

function measure(stamped: Stamped[]) {
  const reqs = new Map<string, Req>(), calls = new Map<string, { tool: string; req: number }>();
  let context = '', hookAt = 0, skillAt: number | null = null, skillReq: number | null = null, toolSearchMs = 0;
  let searchAt: number | null = null;
  for (const { at, e } of stamped) {
    if (e.type === 'system' && e.hook_event === 'UserPromptSubmit' && e.subtype === 'hook_response') {
      hookAt = at;
      try { context = JSON.parse(e.stdout).hookSpecificOutput?.additionalContext ?? ''; } catch { /* a silent hook */ }
    } else if (e.type === 'assistant' && e.message?.model !== '<synthetic>') {
      const u = e.message.usage, id = String(e.message.id);
      const r = reqs.get(id) ?? { uncached: 0, write: 0, read: 0, output: 0, tools: [], at: Math.round(at) };
      Object.assign(r, { uncached: counter(u.input_tokens, 'input'), write: counter(u.cache_creation_input_tokens, 'write'), read: counter(u.cache_read_input_tokens, 'read'), output: Math.max(r.output, counter(u.output_tokens, 'output')) });
      reqs.set(id, r);
      for (const b of e.message.content ?? []) if (b.type === 'tool_use') { r.tools.push(b.name); calls.set(b.id, { tool: b.name, req: [...reqs.keys()].indexOf(id) + 1 }); if (b.name === 'ToolSearch') searchAt ??= at; }
    } else if (e.type === 'user') {
      for (const b of Array.isArray(e.message?.content) ? e.message.content : []) {
        const call = b.type === 'tool_result' && !b.is_error ? calls.get(b.tool_use_id) : undefined;
        if (call?.tool === LOAD && skillAt === null) { skillAt = at; skillReq = call.req; }
      }
    }
  }
  // Between a request that only looked tools up and the next request's first output: what the detour takes.
  const list = [...reqs.values()];
  if (searchAt !== null) { const i = list.findIndex((r) => r.tools.includes('ToolSearch')); if (list[i + 1]) toolSearchMs = list[i + 1]!.at - list[i]!.at; }
  return { requests: list, context, hookAt, skillAt, skillReq, toolSearchMs };
}

async function one(arm: Arm, id: string, message: string, useful: string[]): Promise<Record<string, unknown>> {
  const dir = join(ROOT, 'work', arm);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const journal = mkdtempSync(join(ROOT, 'jev-'));
  writeFileSync(join(journal, JEV_USAGE_MARKER), JEV_USAGE_MARKER_TEXT, { flag: 'wx' });
  const servers = { loadout: { command: process.execPath, args: [cliOf(arm), 'mcp'], env: { LOADOUT_HOME: HOME, LOADOUT_BENCH_JEV_USAGE: journal } } };
  const settings = { disableBundledSkills: true, disableClaudeAiConnectors: true, pluginConfigs: { 'agents-md@builtin': { options: { instructionFiles: 'managed-only' } } } };
  const args = [...claudeIsolation(servers, settings, { restricted: false }).map((a, i, all) => (all[i - 1] === '--setting-sources' ? 'project' : a)),
    '--input-format', 'stream-json', '--include-hook-events', '--no-chrome', '--model', v.model!, '--max-turns', '15', '--permission-mode', 'acceptEdits',
    '--disallowedTools', 'Bash,PowerShell,Monitor,Task,WebSearch,WebFetch', '--allowedTools', 'Skill', 'Edit(./**)', 'Write(./**)', FIND, LOAD, '--plugin-dir', join(REPO, 'plugins', 'loadout')];
  const env = claudeEnv(childEnv(process.env, 'claude'));
  // The hook is the same code in every arm; it runs today's build.
  env.PATH = `${shimOf('today')}${delimiter}${env.PATH ?? env.Path ?? ''}`;
  delete env.Path;
  env.CLAUDE_CODE_ENABLE_CFC = '0';
  env.LOADOUT_BENCH_JEV_USAGE = journal;
  const pending = new Map<string, string>();
  const { stdout, stamped, stopped } = await drive(args, dir, env, message, (e) => {
    if (!v.opening) return false;
    if (e.type === 'assistant') for (const b of e.message?.content ?? []) if (b.type === 'tool_use') { pending.set(b.id, b.name); if (/^(Write|Edit)$/.test(b.name)) return true; }
    return e.type === 'user' && Array.isArray(e.message?.content) && e.message.content.some((b: any) => b.type === 'tool_result' && !b.is_error && pending.get(b.tool_use_id) === LOAD);
  });
  const name = `${v.split}-${v.model}-${arm}-${id}`;
  mkdirSync(join(HERE, 'streams'), { recursive: true });
  writeFileSync(join(HERE, 'streams', `${name}.jsonl`), stamped.map((s) => JSON.stringify({ at: Math.round(s.at), e: s.e })).join('\n'));

  const seen = toolEvents(stdout), m = measure(stamped);
  const init = stamped.find(({ e }) => e.type === 'system' && e.subtype === 'init')?.e, last = stamped.find(({ e }) => e.type === 'result')?.e;
  const records = readdirSync(journal).filter((f) => f !== JEV_USAGE_MARKER).map((f) => JSON.parse(readFileSync(join(journal, f), 'utf8')));
  rmSync(journal, { recursive: true, force: true });
  const hookErr = stamped.filter(({ e }) => e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit').map(({ e }) => String(e.stderr ?? '')).join('');
  const mcp = (init?.mcp_servers ?? []).map((s: any) => `${s.name}:${s.status}`), plugins = (init?.plugins ?? []).filter((p: any) => p.path !== 'builtin').map((p: any) => p.name);
  const problem = !init || !(last || stopped) || !m.requests.length ? 'no init, result or request'
    : last && ((last.is_error && last.subtype !== 'error_max_turns') || last.api_error_status) ? `API error ${last.api_error_status ?? last.terminal_reason}`
    : (init.skills ?? []).length > 40 ? `unexpected skill count ${init.skills.length}`
    : plugins.join() !== 'loadout' ? `plugins ${plugins.join()}`
    : mcp.length !== 1 || !/^loadout:(connected|pending)$/.test(mcp[0]) ? `mcp ${mcp.join()}`
    : seen.hooks.length !== 1 ? `${seen.hooks.length} hook runs`
    : hookFailure(1, seen.hooks.map((h) => h.exit_code ?? -1), hookErr) ?? (hookErr.includes('fell back to keyword') ? 'keyword fallback' : undefined);
  const opened = openedSkills(seen.events), injected = [...m.context.matchAll(/<skill name="([^"]*)"/g)].map((x) => x[1]!);
  const isUseful = (k: string) => useful.some((u) => u === k || u.split('--')[0] === k);
  const leak = !v.opening && !problem ? copyOutputs(dir, join(HERE, 'outputs', name), [[dir, '$WORK'], [ROOT, '$ROOT'], [REPO, '$REPO']], heldSecrets(undefined), seen.finalMessage) : null;
  const ms = (x: number | null) => (x === null ? null : Math.round(x - m.hookAt));
  return {
    split: v.split, arm, model: v.model, id, at: new Date().toISOString(), version: init?.claude_code_version, resolved: init?.model, stop: stopped ? 'opening' : last?.subtype, ...(problem ? { problem } : {}), ...(leak ? { leak: leak.rule } : {}),
    mcp, wallMs: Math.round(stamped.at(-1)?.at ?? 0), hookMs: Math.round(m.hookAt), claudeUsd: last?.total_cost_usd ?? null,
    opened, injected, listed: [...m.context.matchAll(/^- "([^"]+)" \(fit/gm)].map((x) => x[1]!), contextChars: m.context.length, useful, usefulOpened: opened.filter(isUseful), usefulInjected: injected.filter(isUseful),
    skillReq: m.skillReq, skillMs: ms(m.skillAt), toolSearchMs: m.toolSearchMs, calls: seen.events.map((e) => ({ tool: e.tool, ok: e.ok })), requests: m.requests,
    jev: { calls: records.filter((r) => r.type === 'call').length, inputTokens: records.reduce((n, r) => n + (r.type === 'finish' ? r.inputTokens ?? 0 : 0), 0) },
  };
}

if (v.setup) {
  const from = join(tmpdir(), 'loadout-e25', 'home');
  if (!existsSync(from)) throw new Error("build E25's home first: its session.ts --setup");
  rmSync(ROOT, { recursive: true, force: true });
  for (const part of ['library', 'models', 'index', 'config.json']) if (existsSync(join(from, part))) cpSync(join(from, part), join(HOME, part), { recursive: true });
  buildArms();
  const skills = readdirSync(join(HOME, 'library', 'skills')).sort();
  console.log(`${skills.length} skills, manifest ${sha(JSON.stringify(skills.map((s) => [s, sha(readFileSync(join(HOME, 'library', 'skills', s, 'SKILL.md'), 'utf8'))]))).slice(0, 16)}`);
} else {
  const labels = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(RESULTS, '2026-10-08T13-13-52-sweep', 'judge-blind.jsonl')).map((l) => [l.id, l]));
  const pool = readJsonl<{ id: string; request: string }>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === v.split).sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
  const range = (s: string) => s.split(':').map(Number) as [number, number];
  const prompts = [...pool.filter((r) => labels.get(r.id)!.need !== 'none').slice(...range(v.needs!)), ...pool.filter((r) => labels.get(r.id)!.need === 'none').slice(...range(v.quiet!))];
  const arms = v.arms!.split(',') as Arm[], out = join(HERE, v.out!);
  const done = existsSync(out) ? readJsonl<any>(out) : [];
  let spent = done.reduce((n, r) => n + (r.claudeUsd ?? 0), 0);
  console.log(`${prompts.length} prompts x ${arms.join(', ')} on ${v.model}: ${prompts.map((p) => p.id).join(', ')}`);
  if (v.run) for (const p of prompts) {
    // A valid row stands; an invalid one is repeated once.
    const todo = arms.filter((arm) => { const mine = done.filter((r) => r.arm === arm && r.id === p.id); return !mine.some((r) => !r.problem) && mine.length < 2; });
    if (spent > Number(v['max-usd'])) { console.log(`stopped at $${spent.toFixed(2)}`); break; }
    for (const row of await Promise.all(todo.map((arm) => one(arm, p.id, p.request + NOTE, labels.get(p.id)!.useful)))) {
      appendFileSync(out, JSON.stringify(row) + '\n');
      spent += Number(row.claudeUsd ?? 0);
      const r = row as any;
      console.log(`${r.arm}/${r.id} ${r.problem ?? r.stop} $${Number(r.claudeUsd ?? 0).toFixed(4)} jev $${(r.jev.inputTokens * DEFAULT_CONFIG.jev.inputPricePerMTok / 1e6).toFixed(4)} ${Math.round(r.wallMs / 1000)}s first=${r.requests[0]?.uncached + r.requests[0]?.write + r.requests[0]?.read} skill@${r.skillReq}/${r.skillMs}ms opened=${r.opened.join('|')} injected=${r.injected.join('|')} ${r.calls.slice(0, 5).map((c: any) => c.tool.replace('mcp__loadout__', '') + (c.ok ? '' : '!')).join(' ')}`);
    }
  }
}
