/**
 * D36: how long the agent's own two tools take when they are called 2.5 s after the server's start, while it loads the embedding model.
 * `rows.json` here is from D31's measure.ts, run with the same two builds. Jev is a closed port, so find_tools ends in keywords. No cost.
 *
 *   npx tsx tools.ts before=<checkout> after=<checkout> [--runs 5]     (both built with `npm run build`)
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { percentile } from '../../hook-latency.js';
import '../2026-12-27-d31-first-prompt/offline.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { runs: { type: 'string', default: '5' } } });
const arms = positionals.map((p) => p.split('=') as [string, string]);
const home = mkdtempSync(join(tmpdir(), 'loadout-d36-'));
process.env.LOADOUT_HOME = home;
const { EmbeddingStore } = await import('../../../src/embed.js');
const { scanLibrary } = await import('../../../src/library.js');
const { paths } = await import('../../../src/config.js');
for (let i = 0; i < 300; i++) {
  mkdirSync(join(home, 'library/skills', `topic-${i}`), { recursive: true });
  writeFileSync(join(home, 'library/skills', `topic-${i}`, 'SKILL.md'), `---\nname: topic-${i}\ndescription: How to test part ${i} of a login page with Playwright\n---\nBody ${i}\n`);
}
cpSync(join(homedir(), '.loadout/index/models'), join(home, 'index/models'), { recursive: true });
const store = new EmbeddingStore(paths.embeddings());
await store.ensure(scanLibrary(paths.library()));
store.save();

const inherited = Object.fromEntries(Object.entries(process.env as Record<string, string>).filter(([name]) => !/_(?:KEY|TOKEN|SECRET)$/i.test(name)));
const env = { ...inherited, LOADOUT_HOME: home, TYPESAFE_API_KEY: 'made-up', TYPESAFE_BASE_URL: 'http://127.0.0.1:9', LOADOUT_PROMPT_HOOK: 'claude' };
const tools = { load_skill: { skill: 'topic-7' }, find_tools: { goal: 'Test part 7 of the login page' } };
const rows: { arm: string; tool: string; run: number; ms: number; answered: boolean }[] = [];
try {
  for (let run = 0; run < Number(values.runs); run++) for (const [name, args] of Object.entries(tools)) for (const [arm, checkout] of run % 2 ? [...arms].reverse() : arms) {
    const client = new Client({ name: 'claude-code', version: '1' });
    const started = performance.now();
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(resolve(checkout), 'dist/cli.js'), 'mcp'], stderr: 'ignore', env }));
    await new Promise((done) => setTimeout(done, 2_500 - (performance.now() - started)));
    const asked = performance.now();
    const text = JSON.stringify((await client.callTool({ name, arguments: args })).content);
    rows.push({ arm, tool: name, run, ms: Math.round(performance.now() - asked), answered: text.includes('topic-') });
    await client.close();
  }
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
for (const tool of Object.keys(tools)) for (const [arm] of arms) {
  const of = rows.filter((r) => r.tool === tool && r.arm === arm), ms = of.map((r) => r.ms);
  console.log(`${tool}, ${arm}: ${percentile(ms, 0.5)} (${Math.min(...ms)}-${Math.max(...ms)}) ms, answered ${of.filter((r) => r.answered).length} of ${of.length}`);
}
writeFileSync(join(import.meta.dirname, 'tools.json'), `${JSON.stringify({ at: new Date().toISOString(), node: process.version, platform: process.platform, rows }, null, 1)}\n`);
