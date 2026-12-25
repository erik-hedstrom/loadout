/**
 * D29: with the hook's context limited to 10,000 characters, does a skill reach the model in a real Claude Code session?
 * After E25's inject-cap.ts. One made-up skill per size, with a codeword in its last line; the prompt names the skill and
 * asks for the codeword. The skill that fits runs without loadout's MCP server, so only the hook's context can hold the
 * answer; the others need load_skill.
 *   npx tsx live.ts [model]
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..'), CLI = join(REPO, 'dist', 'cli.js');
const model = process.argv[2] ?? 'haiku';
const LOAD = 'mcp__loadout__load_skill';
const posix = (p: string) => p.replace(/\\/g, '/');
const rows: object[] = [];
// With this wrapper and temporary folder, 8,875 characters of SKILL.md made a context of exactly 10,000.
for (const chars of [8875, 8876, 11000]) for (const repeat of [1, 2]) {
  const root = mkdtempSync(join(tmpdir(), 'loadout-d29-cap-')), home = join(root, 'home'), work = join(root, 'work'), shim = join(root, 'shim');
  const codeword = `MARIGOLD-${chars}-${repeat}`, tail = `\nThe ledger codeword is ${codeword}.\n`;
  const line = 'Reconcile each ledger row against the bank export, then record the difference in the review column. ';
  const dir = join(home, 'library', 'skills', 'zx-ledger-reconcile');
  for (const d of [dir, work, shim]) mkdirSync(d, { recursive: true });
  const head = '---\nname: zx-ledger-reconcile\ndescription: Reconcile the monthly ledger against a bank export\n---\n';
  writeFileSync(join(dir, 'SKILL.md'), head + line.repeat(200).slice(0, chars - head.length - tail.length) + tail);
  // Keywords only: a named skill needs no Jev, so this costs none.
  writeFileSync(join(home, 'config.json'), JSON.stringify({ router: 'lexical', embeddings: false }));
  writeFileSync(join(shim, 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(home)}' exec '${posix(process.execPath)}' '${posix(CLI)}' "$@"\n`, { mode: 0o755 });
  const env = claudeEnv(childEnv(process.env, 'claude'));
  env.PATH = `${shim}${delimiter}${env.PATH ?? env.Path ?? ''}`; delete env.Path; env.CLAUDE_CODE_ENABLE_CFC = '0'; env.MCP_CONNECTION_NONBLOCKING = '0';
  const { bin, prefix } = cli('claude');
  // claudeIsolation()'s --strict-mcp-config drops the plugin's own server, so the same one comes from the config.
  const loadout = { command: process.execPath, args: [CLI, 'mcp'], env: { LOADOUT_HOME: home } };
  const args = [...claudeIsolation(chars === 8875 ? {} : { loadout }, { disableBundledSkills: true, disableClaudeAiConnectors: true }, { restricted: false, prompt: 'Use the zx-ledger-reconcile skill. What is the ledger codeword its instructions give? Reply with only the codeword, or UNKNOWN if you cannot find it.' }),
    '--include-hook-events', '--no-chrome', '--model', model, '--max-turns', '5', '--tools', 'ToolSearch', '--allowedTools', LOAD, '--plugin-dir', join(REPO, 'plugins', 'loadout')];
  const r = spawnSync(bin, [...prefix, ...args], { cwd: work, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1e8 });
  const es = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const init = es.find((e) => e.subtype === 'init'), result = es.find((e) => e.type === 'result');
  const hook = es.find((e) => e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit');
  let context = ''; try { context = JSON.parse(hook.stdout).hookSpecificOutput.additionalContext; } catch { /* silent */ }
  const calls = es.filter((e) => e.type === 'assistant').flatMap((e) => e.message.content).filter((c) => c.type === 'tool_use').map((c) => c.name);
  const row = { model: init?.model, version: init?.claude_code_version, servers: init?.mcp_servers?.map((s: { name: string; status: string }) => `${s.name}: ${s.status}`), skillChars: chars, repeat, contextChars: context.length,
    injected: context.includes('<skill name='), pointed: context.includes('load with load_skill first'), codewordInHookOutput: context.includes(codeword),
    calls, answer: result?.result, seen: String(result?.result).includes(codeword), usd: result?.total_cost_usd };
  rows.push(row); console.log(JSON.stringify(row));
  rmSync(root, { recursive: true, force: true });
}
writeFileSync(join(import.meta.dirname, `live-${model}.json`), JSON.stringify(rows, null, 1) + '\n');
