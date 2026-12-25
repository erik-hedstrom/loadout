/**
 * F3 part 1: first-request input tokens with loadout's search tools deferred, load_skill upfront, and both upfront. One Haiku request per
 * run ("Reply with exactly OK"), no hook, no skills. `plugin` rows let the plugin start the server, as in a user's install. Needs session.ts --setup.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { type Arm, cliOf, HOME, REPO, ROOT, shimOf } from './arms.js';

const cwd = join(ROOT, 'probe');
mkdirSync(cwd, { recursive: true });
const rows = [];
for (const [via, arm] of [['config', null], ['config', 'today'], ['config', 'load'], ['config', 'both'], ['plugin', 'today'], ['plugin', 'load']] as [string, Arm | null][]) {
  const { bin, prefix } = cli('claude');
  const env: NodeJS.ProcessEnv = { ...claudeEnv(childEnv(process.env, 'claude')), CLAUDE_CODE_ENABLE_CFC: '0', ...(via === 'config' ? { MCP_CONNECTION_NONBLOCKING: '0' } : {}) };
  if (via === 'plugin') { env.PATH = `${shimOf(arm!)}${delimiter}${env.PATH ?? env.Path ?? ''}`; delete env.Path; }
  const servers = arm && via === 'config' ? { loadout: { command: process.execPath, args: [cliOf(arm), 'mcp', '--lexical'], env: { LOADOUT_HOME: HOME } } } : {};
  // --strict-mcp-config would also drop the plugin's own server.
  const isolation = claudeIsolation(servers, { disableAllHooks: true, disableBundledSkills: true, disableClaudeAiConnectors: true }, { restricted: false, prompt: 'Reply with exactly OK. Do not use tools.' }).filter((a) => via === 'config' || a !== '--strict-mcp-config');
  const r = spawnSync(bin, [...prefix, ...isolation, '--no-chrome', '--model', 'haiku', ...(via === 'plugin' ? ['--plugin-dir', join(REPO, 'plugins', 'loadout')] : [])], { cwd, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 1e8 });
  const es = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const init = es.find((e) => e.type === 'system' && e.subtype === 'init'), u = es.find((e) => e.type === 'assistant').message.usage, end = es.find((e) => e.type === 'result');
  const row = { via, arm, model: init.model, version: init.claude_code_version, loadout: init.mcp_servers.filter((s: any) => /loadout/.test(s.name)).map((s: any) => `${s.name}:${s.status}`).join(), otherServers: init.mcp_servers.filter((s: any) => !/loadout/.test(s.name)).length,
    loadoutTools: init.tools.filter((t: string) => /loadout/.test(t)), tools: init.tools.length, input: u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens, usd: end.total_cost_usd, error: end.is_error };
  rows.push(row);
  console.log(JSON.stringify(row));
}
writeFileSync(join(import.meta.dirname, 'prefix-probe.json'), JSON.stringify(rows, null, 1) + '\n');
