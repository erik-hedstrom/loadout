/**
 * D27: what a prompt waits for loadout's plugin inside Claude Code, before and after the running server answers it.
 * E25's warm-hook method (same six prompts, Haiku, real Jev, one process per session), but every arm is a shipped plugin
 * with its own server. The wait runs from the first handler's start to the last one's end, because Claude Code waits for both.
 *   npx tsx measure.ts --home <loadout home with the study library> --before <built checkout of main> [--sessions 4] [--wait 0] [--arms before,after,server-only] [--out rows.json]
 * --wait: milliseconds between starting Claude Code and sending the first prompt. Paid: subscription quota and Jev.
 * Deletes nothing: each session has its own id, so earlier hook state does not matter, and the arms stay in the temp folder.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DATA, readJsonl, RESULTS, splitOf } from '../../lib.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { cli } from '../../overhead.js';

const HERE = import.meta.dirname, REPO = resolve(HERE, '..', '..', '..');
const { values: v } = parseArgs({ options: { home: { type: 'string' }, before: { type: 'string' }, sessions: { type: 'string', default: '4' }, wait: { type: 'string', default: '0' }, arms: { type: 'string', default: 'before,after,server-only' }, out: { type: 'string' } } });
if (!v.home || !v.before) throw new Error('needs --home and --before');
const HOME = resolve(v.home), root = mkdtempSync(join(tmpdir(), 'loadout-d27-')), work = join(root, 'work');
mkdirSync(work);
const posix = (p: string) => p.replace(/\\/g, '/');

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const need = new Map(readJsonl<{ id: string; need: string }>(join(RESULTS, '2026-10-08T13-13-52-sweep', 'judge-blind.jsonl')).map((l) => [l.id, l.need !== 'none']));
const all = readJsonl<{ id: string; seed: string }>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === 'test').sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
const yes = all.filter((r) => need.get(r.id)), no = all.filter((r) => !need.get(r.id));
const prompts = [0, 1, 2].flatMap((i) => [yes[i]!, no[i]!]).map((r) => r.seed + '\n\n(Answer in at most 40 words, from what you know. Do not use any tools.)');

/** The plugin and a `loadout` on PATH for it, both from one checkout. */
function arm(name: string): { plugin: string; path: string } {
  const checkout = name === 'before' ? resolve(v.before!) : REPO, dir = join(root, name);
  mkdirSync(join(dir, 'bin'), { recursive: true });
  cpSync(join(checkout, 'plugins', 'loadout'), join(dir, 'plugin'), { recursive: true });
  // Without the fallback command on UserPromptSubmit, which is all of hooks.json that these sessions use.
  if (name === 'server-only') writeFileSync(join(dir, 'plugin', 'hooks', 'hooks.json'), '{"hooks":{}}');
  const entry = join(checkout, 'dist', 'cli.js');
  writeFileSync(join(dir, 'bin', 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(HOME)}' exec '${posix(process.execPath)}' '${posix(entry)}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'bin', 'loadout.cmd'), `@set LOADOUT_HOME=${HOME}\r\n@"${process.execPath}" "${entry}" %*\r\n`);
  return { plugin: join(dir, 'plugin'), path: join(dir, 'bin') };
}
const arms = Object.fromEntries(v.arms.split(',').map((a) => [a, arm(a)]));

interface Turn { waitMs: number; handlers: { ms: number; outcome: string; contextChars: number }[] }
function session(name: string): Promise<any> {
  const env = claudeEnv(childEnv(process.env, 'claude'));
  env.PATH = `${arms[name]!.path}${delimiter}${env.PATH ?? env.Path ?? ''}`; delete env.Path; env.CLAUDE_CODE_ENABLE_CFC = '0';
  const { bin, prefix } = cli('claude');
  // No --strict-mcp-config: it would drop the plugin's own server.
  const child = spawn(bin, [...prefix, '-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--setting-sources', '', '--settings', JSON.stringify({ disableBundledSkills: true, disableClaudeAiConnectors: true }),
    '--input-format', 'stream-json', '--include-hook-events', '--no-chrome', '--model', 'haiku', '--max-turns', '3', '--disallowedTools', 'Bash,PowerShell,Monitor,Task,WebSearch,WebFetch', '--plugin-dir', arms[name]!.plugin], { cwd: work, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  return new Promise((done) => {
    const pending = [...prompts], turns: Turn[] = [], begun = new Map<string, number>();
    const send = () => {
      const p = pending.shift();
      if (p === undefined) return void child.stdin.end();
      begun.clear();
      turns.push({ waitMs: 0, handlers: [] });
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: p }] } }) + '\n');
    };
    let partial = '', init: any, costUsd = 0;
    const requests = new Map<string, { uncached: number; write: number; read: number }>();
    const timer = setTimeout(() => child.kill(), 300_000);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (partial + chunk).split('\n'); partial = lines.pop()!;
      for (const line of lines) {
        let e: any; try { e = JSON.parse(line); } catch { continue; }
        if (e.subtype === 'init') init = e;
        if (e.type === 'assistant') { const u = e.message.usage; requests.set(e.message.id, { uncached: u.input_tokens, write: u.cache_creation_input_tokens, read: u.cache_read_input_tokens }); }
        if (e.hook_event === 'UserPromptSubmit' && e.subtype === 'hook_started') begun.set(e.hook_id, performance.now());
        if (e.hook_event === 'UserPromptSubmit' && e.subtype === 'hook_response') {
          let context = ''; try { context = JSON.parse(e.stdout || e.output).hookSpecificOutput?.additionalContext ?? ''; } catch { /* none */ }
          const turn = turns.at(-1)!, now = performance.now();
          turn.handlers.push({ ms: Math.round(now - begun.get(e.hook_id)!), outcome: e.outcome, contextChars: context.length });
          turn.waitMs = Math.round(now - Math.min(...begun.values()));
        }
        if (e.type === 'result') { costUsd = e.total_cost_usd; send(); }
      }
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const servers = (init?.mcp_servers ?? []) as { name: string; status: string }[], first = [...requests.values()][0];
      done({
        arm: name, firstPromptAfterMs: Number(v.wait), exit: code, version: init?.claude_code_version, servers: servers.length, server: servers.find((s) => s.name === 'plugin:loadout:loadout')?.status,
        hookToolListed: (init?.tools ?? []).some((t: string) => t.endsWith('route_prompt')), firstInput: first && first.uncached + first.write + first.read, costUsd, requests: [...requests.values()], turns,
      });
    });
    if (Number(v.wait)) setTimeout(send, Number(v.wait)); else send();
  });
}

const rows: any[] = [], names = Object.keys(arms);
for (let i = 0; i < Number(v.sessions); i++) for (let k = 0; k < names.length; k++) {
  const row = await session(names[(i + k) % names.length]!);
  rows.push(row);
  console.log(JSON.stringify(row));
}
if (v.out) writeFileSync(join(HERE, v.out), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
const at = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(q * xs.length) - 1)];
for (const name of names) {
  const mine = rows.filter((r) => r.arm === name), firsts = mine.map((r) => r.turns[0].waitMs), later = mine.flatMap((r) => r.turns.slice(1).map((t: Turn) => t.waitMs));
  console.log(`${name}: first prompt p50 ${at(firsts, 0.5)} max ${Math.max(...firsts)}; later p50 ${at(later, 0.5)} p95 ${at(later, 0.95)} (n=${later.length}); $${mine.reduce((s, r) => s + r.costUsd, 0).toFixed(3)}`);
}
