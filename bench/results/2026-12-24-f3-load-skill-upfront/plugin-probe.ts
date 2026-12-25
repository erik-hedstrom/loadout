/**
 * F3 part 1, the installed plugin: hook and MCP server both started by the plugin, a prompt the hook routes. Is load_skill in the first request?
 * Two requests per arm in -p, where the prompt arrives with the process: the least time a server can have to connect. Needs session.ts --setup.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { REPO, ROOT, shimOf } from './arms.js';

const cwd = join(ROOT, 'probe');
mkdirSync(cwd, { recursive: true });
const rows = [];
for (const arm of ['today', 'load', 'load', 'today'] as const) {
  const { bin, prefix } = cli('claude');
  const env: NodeJS.ProcessEnv = { ...claudeEnv(childEnv(process.env, 'claude')), CLAUDE_CODE_ENABLE_CFC: '0' };
  env.PATH = `${shimOf(arm)}${delimiter}${env.PATH ?? env.Path ?? ''}`;
  delete env.Path;
  const isolation = claudeIsolation({}, { disableBundledSkills: true, disableClaudeAiConnectors: true }, { restricted: false, prompt: 'Fill in the form fields of a PDF and save a flattened copy. This is a dry run: reply with exactly OK and do not use tools.' }).filter((a) => a !== '--strict-mcp-config');
  const r = spawnSync(bin, [...prefix, ...isolation, '--include-hook-events', '--no-chrome', '--model', 'haiku', '--plugin-dir', join(REPO, 'plugins', 'loadout')], { cwd, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1e8 });
  const es = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const init = es.find((e) => e.type === 'system' && e.subtype === 'init'), first = es.find((e) => e.type === 'assistant').message, end = es.find((e) => e.type === 'result');
  const hook = es.find((e) => e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit');
  const u = first.usage;
  const row = { arm, version: init.claude_code_version, atInit: init.mcp_servers.filter((s: any) => /loadout/.test(s.name)).map((s: any) => `${s.name}:${s.status}`).join(), hookExit: hook?.exit_code, contextChars: JSON.parse(hook?.stdout || '{}').hookSpecificOutput?.additionalContext?.length ?? 0,
    input: u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, usd: end.total_cost_usd, error: end.is_error };
  rows.push(row);
  console.log(JSON.stringify(row));
}
writeFileSync(join(import.meta.dirname, 'plugin-probe.json'), JSON.stringify(rows, null, 1) + '\n');
