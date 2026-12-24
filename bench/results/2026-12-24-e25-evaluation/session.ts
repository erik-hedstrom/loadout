/**
 * E25 parts B and C: stock Claude Code with the library installed natively, through loadout, or not at all.
 * Method: METHOD.md. Paid (subscription quota and Jev); nothing runs without --run.
 *
 *   npx tsx session.ts --setup <library> --key-file <file>          # builds the study folders once, $0
 *   npx tsx session.ts --run --part B --model haiku --out rows-b.jsonl
 *   npx tsx session.ts --run --part C --model haiku --out rows-c-haiku.jsonl
 */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG } from '../../../src/config.js';
import { scanLibrary } from '../../../src/library.js';
import { JEV_USAGE_MARKER, JEV_USAGE_MARKER_TEXT } from '../../../src/jev-usage.js';
import { copyOutputs, openedSkills, readStudyLibrary } from '../../ab.js';
import { DATA, readJsonl, RESULTS, splitOf } from '../../lib.js';
import { writeSkillFile } from '../../listing.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { NOTE } from '../../pairwise.js';
import { heldSecrets } from '../../redact.js';
import { hookFailure, toolEvents } from '../../stream.js';
import { counter } from '../../usage.js';

const HERE = import.meta.dirname;
const REPO = resolve(HERE, '..', '..', '..');
const ROOT = join(tmpdir(), 'loadout-e25');
const HOME = join(ROOT, 'home'), SHIM = join(ROOT, 'shim'), CLI = join(REPO, 'dist', 'cli.js');
type Arm = 'none' | 'native' | 'loadout' | 'nudge';
/** Exploratory arm, added after the native arm opened nothing: the native listing plus one instruction, no router. */
const NUDGE = 'Before starting on a request, check whether an installed skill fits it. If one does, open it with the Skill tool first.';
const ARMS: Record<string, Arm[]> = { B: ['none', 'native', 'loadout'], C: ['native', 'loadout'] };
const SHORT = '\n\n(Answer in at most 40 words, from what you know. Do not use any tools.)';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const byHash = (a: { id: string }, b: { id: string }) => sha(a.id).localeCompare(sha(b.id));
const work = (arm: Arm) => join(ROOT, 'work', arm);

const { values: v } = parseArgs({ options: {
  setup: { type: 'string' }, 'key-file': { type: 'string' }, run: { type: 'boolean' }, part: { type: 'string', default: 'B' }, model: { type: 'string', default: 'haiku' },
  out: { type: 'string' }, lane: { type: 'string', default: '0/1' }, limit: { type: 'string' }, arms: { type: 'string' }, 'max-usd': { type: 'string', default: '6' },
} });

// --- Prompts, fixed by the method ----------------------------------------------------------------
const labels = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(RESULTS, '2026-10-08T13-13-52-sweep', 'judge-blind.jsonl')).map((l) => [l.id, l]));
const requests = readJsonl<{ id: string; request: string; seed: string }>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === 'test').sort(byHash);
const needs = requests.filter((r) => labels.get(r.id)!.need !== 'none'), quiet = requests.filter((r) => labels.get(r.id)!.need === 'none');
const turnsB = [0, 1, 2].flatMap((i) => [needs[i]!, quiet[i]!]);
const promptsC = v.model === 'haiku' ? [...needs.slice(0, 20), ...quiet.slice(0, 8)] : [...needs.slice(0, 10), ...quiet.slice(0, 2)];

function setup(library: string, keyFile: string): void {
  rmSync(ROOT, { recursive: true, force: true });
  const manual = new Set(scanLibrary(library).filter((c) => c.disableModelInvocation).map((c) => c.name));
  const study = readStudyLibrary(library, 'all');
  // Rebuilding drops the manual-only flag, so those skills are left out of both arms instead of turning automatic.
  const skills = study.skills.filter((s) => !manual.has(s.name));
  for (const s of skills) {
    writeSkillFile(join(work('native'), '.claude'), s.name, s.text);
    writeSkillFile(join(HOME, 'library'), s.name, s.text);
  }
  for (const arm of ['none', 'loadout'] as Arm[]) mkdirSync(work(arm), { recursive: true });
  writeFileSync(join(HOME, 'config.json'), JSON.stringify({ jev: { apiKeyFile: keyFile } }));
  mkdirSync(SHIM, { recursive: true });
  const posix = (p: string) => p.replace(/\\/g, '/');
  writeFileSync(join(SHIM, 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(HOME)}' exec '${posix(process.execPath)}' '${posix(CLI)}' "$@"\n`, { mode: 0o755 });
  // The model and the cached vectors of unchanged descriptions; the first route embeds the rest.
  for (const part of ['models', join('index', 'embeddings')]) if (existsSync(join(library, '..', part))) cpSync(join(library, '..', part), join(HOME, part), { recursive: true });
  const index = spawnSync(process.execPath, [CLI, 'route', 'Fill in the form fields of a PDF and save a flattened copy'], { env: { ...process.env, LOADOUT_HOME: HOME }, encoding: 'utf8', timeout: 900_000 });
  console.log(`${skills.length} skills in both arms (${manual.size} manual-only and ${study.rejected} invalid or duplicate left out); manifest ${sha(JSON.stringify(skills)).slice(0, 16)}`);
  console.log(`route exit ${index.status}:\n${(index.stdout + index.stderr).trim()}`);
}

interface Req { turn: number; uncached: number; write5m: number; write1h: number; read: number; output: number }
interface Turn { output: number; thinking: number; requestMs: number | null; hookMs: number | null; contextChars: number; injected: string[]; listed: string[]; ttftMs: number | null; ms: number; wallMs: number }

/** One process; the next user message is sent when the previous turn's result arrives. Lines are stamped on arrival. */
function drive(args: string[], cwd: string, env: NodeJS.ProcessEnv, messages: string[], timeoutMs: number): Promise<{ stdout: string; stamped: { at: number; e: any }[]; sent: number[]; code: number | null }> {
  return new Promise((done, fail) => {
    const { bin, prefix } = cli('claude');
    const child = spawn(bin, [...prefix, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const stamped: { at: number; e: any }[] = [], sent: number[] = [];
    let stdout = '', partial = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    const pending = [...messages];
    const send = () => {
      const next = pending.shift();
      if (next === undefined) return void child.stdin.end();
      sent.push(performance.now());
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: next }] } }) + '\n');
    };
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
        stamped.push({ at: performance.now(), e });
        if (e.type === 'result') send();
      }
    });
    child.on('close', (code) => { clearTimeout(timer); done({ stdout, stamped, sent, code }); });
    send();
  });
}

function measure(stamped: { at: number; e: any }[], sent: number[]): { requests: Req[]; turns: Turn[] } {
  const byId = new Map<string, Req>();
  const turns: Turn[] = [];
  const blank = (): Turn => ({ output: 0, thinking: 0, requestMs: null, hookMs: null, contextChars: 0, injected: [], listed: [], ttftMs: null, ms: 0, wallMs: 0 });
  let turn = blank(), hookStart = 0;
  for (const { at, e } of stamped) {
    if (e.type === 'system' && e.hook_event === 'UserPromptSubmit') {
      if (e.subtype === 'hook_started') hookStart = at;
      if (e.subtype === 'hook_response') {
        turn.hookMs = at - hookStart;
        let context = '';
        try { context = JSON.parse(e.stdout).hookSpecificOutput?.additionalContext ?? ''; } catch { /* a silent hook */ }
        turn.contextChars = context.length;
        turn.injected = [...context.matchAll(/<skill name="([^"]*)"/g)].map((m) => m[1]!);
        turn.listed = [...context.matchAll(/^- "([^"]+)" \(fit/gm)].map((m) => m[1]!);
      }
    } else if (e.type === 'assistant' && e.message?.model !== '<synthetic>') {
      const u = e.message.usage, id = String(e.message.id), prev = byId.get(id);
      byId.set(id, { turn: turns.length + 1, uncached: counter(u.input_tokens, 'input'), write5m: u.cache_creation?.ephemeral_5m_input_tokens ?? 0, write1h: u.cache_creation?.ephemeral_1h_input_tokens ?? 0,
        read: counter(u.cache_read_input_tokens, 'read'), output: Math.max(prev?.output ?? 0, counter(u.output_tokens, 'output')) });
    } else if (e.type === 'result') {
      const main = Object.entries(e.model_usage_since_last_result ?? {}).sort((a: any, b: any) => b[1].outputTokens - a[1].outputTokens)[0]?.[1] as any;
      turns.push({ ...turn, output: main?.outputTokens ?? 0, thinking: main?.thinkingTokens ?? 0, requestMs: e.time_to_request_ms ?? null, ttftMs: e.ttft_ms ?? null, ms: e.duration_ms, wallMs: at - sent[turns.length]! });
      turn = blank();
    }
  }
  return { requests: [...byId.values()], turns };
}

async function one(part: string, arm: Arm, id: string, repeat: number, messages: string[], useful: string[]): Promise<Record<string, unknown>> {
  // Part C's native skills come from an added folder: in the working folder, the agent's own searches would walk them.
  const natively = arm === 'native' || arm === 'nudge', [lane] = v.lane!.split('/');
  const dir = part === 'C' && natively ? (arm === 'nudge' ? join(ROOT, 'work', `nudge-${lane}`) : work('none')) : work(arm);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f !== '.claude') rmSync(join(dir, f), { recursive: true, force: true });
  if (arm === 'loadout') rmSync(join(HOME, 'sessions'), { recursive: true, force: true });
  const journal = mkdtempSync(join(ROOT, 'jev-'));
  writeFileSync(join(journal, JEV_USAGE_MARKER), JEV_USAGE_MARKER_TEXT, { flag: 'wx' });
  const on = arm === 'loadout';
  const servers = on ? { loadout: { command: process.execPath, args: [CLI, 'mcp'], env: { LOADOUT_HOME: HOME, LOADOUT_BENCH_JEV_USAGE: journal } } } : {};
  const { disableAllHooks: _off, ...settings } = { disableAllHooks: true, disableBundledSkills: true, disableClaudeAiConnectors: true, pluginConfigs: { 'agents-md@builtin': { options: { instructionFiles: 'managed-only' } } } };
  // `project` finds .claude/skills in the working folder; the folders hold no settings file.
  const isolation = claudeIsolation(servers, settings, { restricted: false }).map((a, i, all) => (all[i - 1] === '--setting-sources' ? 'project' : a));
  const args = [...isolation, '--input-format', 'stream-json', '--include-hook-events', '--no-chrome', '--model', v.model!, '--max-turns', part === 'B' ? '3' : '15', '--permission-mode', 'acceptEdits',
    // Denied, not a short --tools list: with nothing else to defer, the tool-search definition would count as loadout's.
    '--disallowedTools', 'Bash,PowerShell,Monitor,Task,WebSearch,WebFetch', ...(part === 'C' && natively ? ['--add-dir', work('native')] : []), ...(arm === 'nudge' ? ['--append-system-prompt', NUDGE] : []), '--allowedTools', 'Skill', 'Edit(./**)', 'Write(./**)', ...(on ? ['mcp__loadout__find_tools', 'mcp__loadout__load_skill', '--plugin-dir', join(REPO, 'plugins', 'loadout')] : [])];
  const env = claudeEnv(childEnv(process.env, 'claude'));
  env.PATH = `${SHIM}${delimiter}${env.PATH ?? env.Path ?? ''}`;
  delete env.Path;
  env.CLAUDE_CODE_ENABLE_CFC = '0';
  if (on) env.LOADOUT_BENCH_JEV_USAGE = journal;
  const start = performance.now();
  const { stdout, stamped, sent, code } = await drive(args, dir, env, messages, part === 'B' ? 300_000 : 480_000);
  const wallMs = performance.now() - start;
  mkdirSync(join(HERE, 'streams'), { recursive: true });
  const name = `${part}-${v.model}-${arm}-${id}-${repeat}`;
  writeFileSync(join(HERE, 'streams', `${name}.jsonl`), stamped.map(({ at, e }) => JSON.stringify({ at: Math.round(at - start), e })).join('\n'));

  const seen = toolEvents(stdout);
  const init = stamped.find(({ e }) => e.type === 'system' && e.subtype === 'init')?.e;
  const last = stamped.filter(({ e }) => e.type === 'result').at(-1)?.e;
  const { requests: reqs, turns } = measure(stamped, sent);
  const records = readdirSync(journal).filter((f) => f !== JEV_USAGE_MARKER).map((f) => JSON.parse(readFileSync(join(journal, f), 'utf8')));
  rmSync(journal, { recursive: true, force: true });
  const hookErr = stamped.filter(({ e }) => e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit').map(({ e }) => String(e.stderr ?? '')).join('');
  const plugins = (init?.plugins ?? []).filter((p: any) => p.path !== 'builtin').map((p: any) => p.name);
  const mcp = (init?.mcp_servers ?? []).map((s: any) => `${s.name}:${s.status}`);
  const problem = !init || !last ? 'no init or result'
    : (last.is_error && last.subtype !== 'error_max_turns') || last.api_error_status || !reqs.length ? `API error ${last.api_error_status ?? last.terminal_reason}`
    : turns.length !== messages.length ? `${turns.length} of ${messages.length} turns`
    : (init.skills ?? []).length < (natively ? 1000 : 0) || (!natively && (init.skills ?? []).length > 40) ? `unexpected skill count ${init.skills?.length}`
    : plugins.join() !== (on ? 'loadout' : '') ? `plugins ${plugins.join()}`
    : mcp.length !== (on ? 1 : 0) || (on && !/^loadout:(connected|pending)$/.test(mcp[0])) ? `mcp ${mcp.join()}`
    : on && seen.hooks.length !== messages.length ? `${seen.hooks.length} hook runs`
    : on ? hookFailure(seen.hooks.length, seen.hooks.map((h) => h.exit_code ?? -1), hookErr) ?? (hookErr.includes('fell back to keyword') ? 'keyword fallback' : undefined)
    : undefined;
  const opened = openedSkills(seen.events), injected = turns.flatMap((t) => t.injected), base = (k: string) => k.split('--')[0]!;
  const isUseful = (k: string) => useful.some((u) => u === k || base(u) === k);
  const leak = part === 'C' && !problem ? copyOutputs(dir, join(HERE, 'outputs', name), [[dir, '$WORK'], [ROOT, '$ROOT'], [REPO, '$REPO']], heldSecrets(undefined), seen.finalMessage) : null;
  return {
    part, arm, model: v.model, id, repeat, at: new Date().toISOString(), version: init?.claude_code_version, resolved: init?.model, exit: code, stop: last?.subtype, ...(problem ? { problem } : {}), ...(leak ? { leak: leak.rule } : {}),
    skills: init?.skills?.length, tools: init?.tools, mcp, wallMs: Math.round(wallMs), claudeUsd: last?.total_cost_usd, modelTurns: last?.num_turns,
    opened, injected, listed: [...new Set(turns.flatMap((t) => t.listed))], useful, usefulOpened: opened.filter(isUseful), usefulInjected: injected.filter(isUseful),
    calls: seen.events.map((e) => ({ tool: e.tool, ok: e.ok })), requests: reqs, turns: turns.map((t) => ({ ...t, hookMs: t.hookMs === null ? null : Math.round(t.hookMs), wallMs: Math.round(t.wallMs) })),
    jev: { calls: records.filter((r) => r.type === 'call').length, inputTokens: records.reduce((n, r) => n + (r.type === 'finish' ? r.inputTokens ?? 0 : 0), 0) },
  };
}

if (v.setup) setup(v.setup, v['key-file']!);
else {
  const part = v.part!, arms = (v.arms?.split(',') as Arm[] | undefined) ?? ARMS[part]!;
  const jobs = part === 'B'
    ? [0, 1, 2, 3].flatMap((repeat) => arms.map((_, i) => ({ arm: arms[(i + repeat) % arms.length]!, id: 'session', repeat, messages: turnsB.map((r) => r.seed + SHORT), useful: [] as string[] })))
    : promptsC.flatMap((r, p) => arms.map((_, i) => ({ arm: arms[(i + p) % arms.length]!, id: r.id, repeat: 1, messages: [r.request + NOTE], useful: labels.get(r.id)!.useful })));
  const out = join(HERE, v.out ?? `rows-${part.toLowerCase()}-${v.model}.jsonl`);
  const rows = existsSync(out) ? readJsonl<any>(out) : [];
  const todo = jobs.filter((j) => { const mine = rows.filter((r) => r.arm === j.arm && r.id === j.id && r.repeat === j.repeat); return !mine.some((r) => !r.problem) && mine.length < 2; }).filter((_, i) => { const [k, n] = v.lane!.split('/').map(Number); return i % n! === k; }).slice(0, v.limit ? Number(v.limit) : undefined);
  console.log(`${todo.length} of ${jobs.length} sessions to run: part ${part}, ${v.model}, arms ${arms.join(', ')}`);
  if (part === 'B') console.log(`turns: ${turnsB.map((r) => r.id).join(', ')}`); else console.log(`prompts: ${promptsC.map((r) => r.id).join(', ')}`);
  let spent = rows.reduce((n: number, r: any) => n + (r.claudeUsd ?? 0), 0);
  if (v.run) for (const job of todo) {
    if (spent > Number(v['max-usd'])) { console.log(`stopped at $${spent.toFixed(2)}`); break; }
    let row = await one(part, job.arm, job.id, job.repeat, job.messages, job.useful);
    appendFileSync(out, JSON.stringify(row) + '\n');
    spent += Number(row.claudeUsd ?? 0);
    const jev = row.jev as { inputTokens: number };
    console.log(`${job.arm}/${job.id}/${job.repeat} ${row.problem ?? row.stop} $${Number(row.claudeUsd).toFixed(4)} jev $${(jev.inputTokens * DEFAULT_CONFIG.jev.inputPricePerMTok / 1e6).toFixed(4)} ${Math.round(Number(row.wallMs) / 1000)}s opened=${(row.opened as string[]).join('|')} injected=${(row.injected as string[]).join('|')} useful=${[...(row.usefulOpened as string[]), ...(row.usefulInjected as string[])].join('|')}`);
  }
}
