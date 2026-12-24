/**
 * E25: does a skill the hook injects reach the model whole? Claude Code documents a cap of 10,000 characters on a hook's
 * additionalContext, and saves longer output to a file with a 2,000-character preview. loadout injects up to 12,000.
 * One made-up skill per size, with a codeword in its last line; the prompt names the skill and asks for the codeword.
 *   npx tsx inject-cap.ts [haiku] [repeats]
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..'), CLI = join(REPO, 'dist', 'cli.js');
const model = process.argv[2] ?? 'haiku', repeats = Number(process.argv[3] ?? 2);
const posix = (p: string) => p.replace(/\\/g, '/');
const rows: object[] = [];
for (const chars of [4000, 8000, 9000, 9800, 11000, 15000]) for (let repeat = 1; repeat <= repeats; repeat++) {
  const root = mkdtempSync(join(tmpdir(), 'loadout-e25-cap-')), home = join(root, 'home'), work = join(root, 'work'), shim = join(root, 'shim');
  const codeword = `MARIGOLD-${chars}-${repeat}`, tail = `\nThe ledger codeword is ${codeword}.\n`;
  const line = 'Reconcile each ledger row against the bank export, then record the difference in the review column. ';
  const dir = join(home, 'library', 'skills', 'zx-ledger-reconcile');
  for (const d of [dir, work, shim]) mkdirSync(d, { recursive: true });
  const head = '---\nname: zx-ledger-reconcile\ndescription: Reconcile the monthly ledger against a bank export\n---\n';
  writeFileSync(join(dir, 'SKILL.md'), head + line.repeat(200).slice(0, chars - head.length - tail.length) + tail);
  // Keywords only: a named skill is injected without Jev, so this costs none.
  writeFileSync(join(home, 'config.json'), JSON.stringify({ router: 'lexical', embeddings: false }));
  writeFileSync(join(shim, 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(home)}' exec '${posix(process.execPath)}' '${posix(CLI)}' "$@"\n`, { mode: 0o755 });
  const env = claudeEnv(childEnv(process.env, 'claude'));
  env.PATH = `${shim}${delimiter}${env.PATH ?? env.Path ?? ''}`; delete env.Path; env.CLAUDE_CODE_ENABLE_CFC = '0';
  const { bin, prefix } = cli('claude');
  const args = [...claudeIsolation({}, { disableBundledSkills: true, disableClaudeAiConnectors: true }, { restricted: false, prompt: 'Use the zx-ledger-reconcile skill. What is the ledger codeword its instructions give? Reply with only the codeword, or UNKNOWN if you cannot see it. Do not use any tools.' }),
    '--include-hook-events', '--no-chrome', '--model', model, '--max-turns', '1', '--tools', '', '--plugin-dir', join(REPO, 'plugins', 'loadout')];
  const r = spawnSync(bin, [...prefix, ...args], { cwd: work, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1e8 });
  const es = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const hook = es.find((e) => e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit'), u = es.find((e) => e.type === 'assistant')?.message.usage;
  let context = ''; try { context = JSON.parse(hook.stdout).hookSpecificOutput.additionalContext; } catch { /* silent */ }
  const row = { model: es.find((e) => e.subtype === 'init')?.model, version: es.find((e) => e.subtype === 'init')?.claude_code_version, skillChars: chars, repeat, contextChars: context.length, codewordInHookOutput: context.includes(codeword),
    input: u && u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, answer: es.find((e) => e.type === 'result')?.result, seen: String(es.find((e) => e.type === 'result')?.result).includes(codeword) };
  rows.push(row); console.log(JSON.stringify(row));
  rmSync(root, { recursive: true, force: true });
}
writeFileSync(join(import.meta.dirname, `inject-cap-${model}.json`), JSON.stringify(rows, null, 1) + '\n');
