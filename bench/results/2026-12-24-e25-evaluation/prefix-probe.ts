/**
 * E25 follow-up to part B: what loadout's MCP server adds to the first request, with tool search left at its default, forced
 * on and forced off, and with the server marked `alwaysLoad`. One Haiku request per run ("Reply with exactly OK"), no hook, no skills. Needs session.ts --setup.
 */
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const HOME = join(tmpdir(), 'loadout-e25', 'home'), cwd = join(tmpdir(), 'loadout-e25', 'probe');
mkdirSync(cwd, { recursive: true });
const model = process.argv[2] ?? 'haiku';
const server = { command: process.execPath, args: [join(REPO, 'dist', 'cli.js'), 'mcp', '--lexical'], env: { LOADOUT_HOME: HOME } };
const rows = [];
for (const [search, on] of [['default', false], ['default', true], ['default', 'alwaysLoad'], ['true', false], ['true', true], ['false', false], ['false', true]] as const) {
  const { bin, prefix } = cli('claude');
  const env = { ...claudeEnv(childEnv(process.env, 'claude'), search as never), CLAUDE_CODE_ENABLE_CFC: '0', MCP_CONNECTION_NONBLOCKING: '0' };
  const args = [...claudeIsolation(on ? { loadout: { ...server, ...(on === 'alwaysLoad' ? { alwaysLoad: true } : {}) } } : {}, { disableAllHooks: true, disableBundledSkills: true, disableClaudeAiConnectors: true }, { restricted: false, prompt: 'Reply with exactly OK. Do not use tools.' }), '--no-chrome', '--model', model];
  const r = spawnSync(bin, [...prefix, ...args], { cwd, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1e8 });
  const es = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const init = es.find((e) => e.type === 'system' && e.subtype === 'init'), u = es.find((e) => e.type === 'assistant').message.usage;
  const row = { model: init.model, version: init.claude_code_version, search, loadout: on, mcp: init.mcp_servers.map((s: any) => s.status).join(), toolSearch: init.tools.includes('ToolSearch'), tools: init.tools.length, input: u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens };
  rows.push(row);
  console.log(JSON.stringify(row));
}
writeFileSync(join(import.meta.dirname, `prefix-probe-${model}.json`), JSON.stringify(rows, null, 1) + '\n');
