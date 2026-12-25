/**
 * E25 part D (D27): the prompt hook as a new process (`loadout hook claude`) against an `mcp_tool` hook on a running server,
 * inside Claude Code. Same six prompts and settings as part B, Haiku, sessions alternating. Needs session.ts --setup.
 *   npx tsx warm-hook.ts [sessions per arm] [--deny]     --deny also hides route_prompt from the model with a permission rule
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { DATA, readJsonl, RESULTS, splitOf } from '../../lib.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';

const HERE = import.meta.dirname, REPO = resolve(HERE, '..', '..', '..'), ROOT = join(tmpdir(), 'loadout-e25');
const HOME = join(ROOT, 'home'), CLI = join(REPO, 'dist', 'cli.js'), work = join(ROOT, 'warm');
const sessions = Number(process.argv[2] ?? 1), deny = process.argv.includes('--deny');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const need = new Map(readJsonl<{ id: string; need: string }>(join(RESULTS, '2026-10-08T13-13-52-sweep', 'judge-blind.jsonl')).map((l) => [l.id, l.need !== 'none']));
const all = readJsonl<{ id: string; seed: string }>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === 'test').sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
const yes = all.filter((r) => need.get(r.id)), no = all.filter((r) => !need.get(r.id));
const prompts = [0, 1, 2].flatMap((i) => [yes[i]!, no[i]!]).map((r) => r.seed + '\n\n(Answer in at most 40 words, from what you know. Do not use any tools.)');
mkdirSync(work, { recursive: true });

function session(warm: boolean): Promise<object> {
  rmSync(join(HOME, 'sessions'), { recursive: true, force: true });
  const args = warm ? ['--import', import.meta.resolve('tsx'), join(HERE, 'warm-server.ts')] : [CLI, 'mcp'];
  const server = { command: process.execPath, args, env: { LOADOUT_HOME: HOME } };
  const settings = { disableBundledSkills: true, disableClaudeAiConnectors: true, ...(deny && warm ? { permissions: { deny: ['mcp__loadout__route_prompt'] } } : {}),
    ...(warm ? { hooks: { UserPromptSubmit: [{ hooks: [{ type: 'mcp_tool', server: 'loadout', tool: 'route_prompt', input: { prompt: '${prompt}', session_id: '${session_id}', cwd: '${cwd}' }, timeout: 30 }] }] } } : {}) };
  const env = claudeEnv(childEnv(process.env, 'claude'));
  env.PATH = `${join(ROOT, 'shim')}${delimiter}${env.PATH ?? env.Path ?? ''}`; delete env.Path; env.CLAUDE_CODE_ENABLE_CFC = '0';
  const { bin, prefix } = cli('claude');
  const child = spawn(bin, [...prefix, ...claudeIsolation({ loadout: server }, settings, { restricted: false }), '--input-format', 'stream-json', '--include-hook-events', '--no-chrome', '--model', 'haiku', '--max-turns', '3',
    '--disallowedTools', 'Bash,PowerShell,Monitor,Task,WebSearch,WebFetch', ...(warm ? [] : ['--plugin-dir', join(REPO, 'plugins', 'loadout')])], { cwd: work, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  return new Promise((done) => {
    const pending = [...prompts], hooks: { ms: number; outcome: string; contextChars: number; note: string }[] = [], ttft: number[] = [];
    const send = () => { const p = pending.shift(); if (p === undefined) child.stdin.end(); else child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: p }] } }) + '\n'); };
    let partial = '', started = 0, init: any, first: number | undefined;
    const timer = setTimeout(() => child.kill(), 300_000);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (partial + chunk).split('\n'); partial = lines.pop()!;
      for (const line of lines) {
        let e: any; try { e = JSON.parse(line); } catch { continue; }
        if (e.subtype === 'init') init = e;
        if (e.type === 'assistant' && first === undefined) { const u = e.message.usage; first = u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens; }
        if (e.subtype === 'hook_started' && e.hook_event === 'UserPromptSubmit') started = performance.now();
        if (e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit') {
          let context = ''; try { context = JSON.parse(e.stdout || e.output).hookSpecificOutput?.additionalContext ?? ''; } catch { /* none */ }
          hooks.push({ ms: Math.round(performance.now() - started), outcome: e.outcome, contextChars: context.length, note: e.outcome === 'success' ? '' : String(e.stderr || e.output).slice(0, 200) });
        }
        if (e.type === 'result') { ttft.push(e.ttft_ms); send(); }
      }
    });
    child.on('close', (code) => { clearTimeout(timer); done({ arm: warm ? 'mcp_tool' : 'command', deny: deny && warm, exit: code, version: init?.claude_code_version, mcp: init?.mcp_servers?.map((s: any) => s.status).join(), toolListed: (init?.tools ?? []).some((t: string) => t.endsWith('route_prompt')), firstInput: first, hooks, ttft }); });
    send();
  });
}

const rows: object[] = [];
for (let i = 0; i < sessions; i++) for (const warm of i % 2 ? [false, true] : [true, false]) { const row = await session(warm); rows.push(row); console.log(JSON.stringify(row)); }
if (sessions > 1) writeFileSync(join(HERE, `warm-hook${deny ? '-deny' : ''}.json`), JSON.stringify(rows, null, 1) + '\n');
