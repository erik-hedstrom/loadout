/**
 * F3: does Codex accept a tool that carries `_meta: {"anthropic/alwaysLoad": true}`? Asks its app-server for the server's tools, with a
 * throwaway CODEX_HOME. No model call, no login. Needs session.ts --setup.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cliOf, HOME, ROOT } from './arms.js';

const home = join(ROOT, 'codex-home');
mkdirSync(home, { recursive: true });
const s = JSON.stringify;
writeFileSync(join(home, 'config.toml'), `[mcp_servers.loadout]\ncommand = ${s(process.execPath)}\nargs = [${s(cliOf('load'))}, "mcp", "--lexical"]\n[mcp_servers.loadout.env]\nLOADOUT_HOME = ${s(HOME)}\n`);
// A single command line: on Windows codex is a .cmd, which needs a shell.
const child = spawn('codex app-server', { env: { ...process.env, CODEX_HOME: home }, stdio: ['pipe', 'pipe', 'ignore'], shell: true, timeout: 60_000 });
const send = (message: object) => child.stdin.write(s({ jsonrpc: '2.0', ...message }) + '\n');
let partial = '';
child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk: string) => {
  const lines = (partial + chunk).split('\n');
  partial = lines.pop()!;
  for (const line of lines.filter(Boolean)) {
    const m = JSON.parse(line);
    if (m.id === 1) { send({ method: 'initialized', params: {} }); send({ id: 2, method: 'mcpServerStatus/list', params: {} }); }
    if (m.id === 2) {
      const [server] = m.result.data;
      const out = { version: spawnSync('codex --version', { encoding: 'utf8', shell: true }).stdout.trim(), toolsError: server.toolsError, tools: Object.values(server.tools).map((t: any) => ({ name: t.name, _meta: t._meta ?? null })) };
      writeFileSync(join(import.meta.dirname, 'codex-probe.json'), JSON.stringify(out, null, 1) + '\n');
      console.log(s(out));
      child.stdin.end();
    }
  }
});
send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'loadout-f3', version: '0' } } });
