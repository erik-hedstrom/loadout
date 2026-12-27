/**
 * D31: how long a session's first prompt waits for loadout, before and after a hook process on Windows stopped
 * loading the embedding model. A stand-in for Jev on loopback answers at once, with a made-up key; the library is
 * made up too, and only the model's files are copied from the user's own home. No cost.
 *
 *   npx tsx measure.ts before=<checkout> after=<checkout> [--runs 10]     (both built with `npm run build`)
 *
 * "command": `loadout hook claude` alone. "plugin": a server that has just started and the command, both asked for
 * the prompt `delay` ms after the server's start, as Claude Code does with the plugin; it waits for both.
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { percentile } from '../../hook-latency.js';
import './offline.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { runs: { type: 'string', default: '10' } } });
const arms = positionals.map((p) => p.split('=') as [string, string]);
const SKILLS = 300;

const home = mkdtempSync(join(tmpdir(), 'loadout-d31-'));
const usersModels = join(homedir(), '.loadout/index/models');
process.env.LOADOUT_HOME = home;
delete process.env.LOADOUT_BENCH_JEV_USAGE; // The stand-in's calls belong in no cost journal.
const { EmbeddingStore } = await import('../../../src/embed.js');
const { scanLibrary } = await import('../../../src/library.js');
const { paths } = await import('../../../src/config.js');
for (let i = 0; i < SKILLS; i++) {
  mkdirSync(join(home, 'library/skills', `topic-${i}`), { recursive: true });
  writeFileSync(join(home, 'library/skills', `topic-${i}`, 'SKILL.md'), `---\nname: topic-${i}\ndescription: How to test part ${i} of a login page with Playwright\n---\nBody ${i}\n`);
}
cpSync(usersModels, join(home, 'index/models'), { recursive: true });
const store = new EmbeddingStore(paths.embeddings());
// Also shows that the copied model is complete, so the processes timed below have nothing to download.
await store.ensure(scanLibrary(paths.library()));
store.save();

/** Jev, which finds every skill fitting. */
const jev = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    const { questions } = JSON.parse(body) as { questions: Record<string, { type: string; criteria: object }> };
    const answers = Object.fromEntries(Object.entries(questions).map(([id, q]) => {
      if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? 0 : 1 }];
      if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } }];
      const choice = Object.keys(q.criteria)[0]!;
      return [id, { type: 'choice', choice, confidence: 1, probabilities: { [choice]: 1 } }];
    }));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'stand-in', usage: { input_tokens: 0, output_tokens: 0 }, answers }));
  });
});
await new Promise<void>((done) => { jev.listen(0, '127.0.0.1', done); });
const inherited = Object.fromEntries(Object.entries(process.env as Record<string, string>).filter(([name]) => !/_(?:KEY|TOKEN|SECRET)$/i.test(name)));
const env = { ...inherited, LOADOUT_HOME: home, TYPESAFE_API_KEY: 'made-up', TYPESAFE_BASE_URL: `http://127.0.0.1:${(jev.address() as AddressInfo).port}` };

let prompts = 0;
const event = () => ({ session_id: `session-${++prompts}`, prompt_id: `prompt-${prompts}`, prompt: `Write a Playwright test for part ${prompts} of the login page`, cwd: home });
const hasSkills = (text: string) => text.includes('skill_relevance');
const command = (cli: string, input: object) => new Promise<{ ms: number; skills: boolean }>((done) => {
  const started = performance.now();
  const child = spawn(process.execPath, [cli, 'hook', 'claude'], { env });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.on('close', () => done({ ms: performance.now() - started, skills: hasSkills(out) }));
  child.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', ...input }));
});

interface Row { arm: string; setup: string; run: number; waitMs: number; commandMs: number; connectedMs?: number; serverMs?: number; skillsFrom: string }
const rows: Row[] = [];
async function plugin(cli: string, delay: number): Promise<Omit<Row, 'arm' | 'setup' | 'run'>> {
  const client = new Client({ name: 'claude-code', version: '1' });
  const started = performance.now();
  let connectedMs = 0;
  const connected = client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'], stderr: 'ignore', env: { ...env, LOADOUT_PROMPT_HOOK: 'claude' } })).then(() => { connectedMs = performance.now() - started; });
  await new Promise((done) => setTimeout(done, delay));
  const input = event(), asked = performance.now();
  const server = connected.then(() => client.callTool({ name: 'route_prompt', arguments: input }))
    .then((r) => ({ ms: performance.now() - asked, skills: hasSkills((r.content as { text: string }[])[0]!.text) }));
  const [c, s] = await Promise.all([command(cli, input), server]);
  await client.close();
  return { waitMs: Math.max(c.ms, s.ms), commandMs: c.ms, connectedMs, serverMs: s.ms, skillsFrom: c.skills ? 'command' : s.skills ? 'server' : 'neither' };
}
const setups: Record<string, (cli: string) => Promise<Omit<Row, 'arm' | 'setup' | 'run'>>> = {
  command: async (cli) => { const { ms, skills } = await command(cli, event()); return { waitMs: ms, commandMs: ms, skillsFrom: skills ? 'command' : 'neither' }; },
  'plugin, sent at once': (cli) => plugin(cli, 0),
  'plugin, sent after 2.5 s': (cli) => plugin(cli, 2_500),
};
try {
  for (let run = 0; run < Number(values.runs); run++) for (const [setup, measure] of Object.entries(setups)) {
    for (const [arm, checkout] of run % 2 ? [...arms].reverse() : arms) rows.push({ arm, setup, run, ...(await measure(join(resolve(checkout), 'dist/cli.js'))) });
  }
} finally {
  jev.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
for (const setup of Object.keys(setups)) for (const [arm] of arms) {
  const of = rows.filter((r) => r.setup === setup && r.arm === arm);
  const span = (pick: (r: Row) => number | undefined) => { const ms = of.map((r) => pick(r) ?? NaN); return `${percentile(ms, 0.5).toFixed(0)} (${Math.min(...ms).toFixed(0)}-${Math.max(...ms).toFixed(0)})`; };
  const from = ['command', 'server', 'neither'].map((who) => `${who} ${of.filter((r) => r.skillsFrom === who).length}`).join(', ');
  console.log(`${setup}, ${arm}: wait ${span((r) => r.waitMs)} ms, command ${span((r) => r.commandMs)} ms${setup === 'command' ? '' : `, connected ${span((r) => r.connectedMs)} ms, server ${span((r) => r.serverMs)} ms`}; skills from: ${from}`);
}
writeFileSync(join(import.meta.dirname, 'rows.json'), `${JSON.stringify({ at: new Date().toISOString(), node: process.version, platform: process.platform, skills: SKILLS, rows: rows.map((r) => ({ ...r, waitMs: Math.round(r.waitMs), commandMs: Math.round(r.commandMs), ...(r.serverMs ? { connectedMs: Math.round(r.connectedMs!), serverMs: Math.round(r.serverMs) } : {}) })) }, null, 1)}\n`);
