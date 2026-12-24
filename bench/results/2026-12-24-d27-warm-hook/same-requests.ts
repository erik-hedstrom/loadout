/**
 * D27: does the running server route as main's command did? Both get the first 30 test-split prompts of E25's order with the
 * same library and folder; a local stand-in for Jev compares the bytes each sends and the output each gives. $0.
 *   npx tsx same-requests.ts --home <loadout home with the study library> --before <built checkout of main>
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { DATA, readJsonl, splitOf } from '../../lib.js';

const { values: v } = parseArgs({ options: { home: { type: 'string' }, before: { type: 'string' } } });
if (!v.home || !v.before) throw new Error('needs --home and --before');
const cliOf = (checkout: string) => join(checkout, 'dist', 'cli.js');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const prompts = readJsonl<{ id: string; seed: string }>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === 'test')
  .sort((a, b) => sha(a.id).localeCompare(sha(b.id))).slice(0, 30).map((r) => r.seed + '\n\n(Answer in at most 40 words, from what you know. Do not use any tools.)');

let sent: string[] = [];
/** Every question gets its strongest answer, so each prompt reaches the second request and adds context. */
const answer = (id: string, q: any) => {
  if (q.type === 'noul') return { type: 'noul', noul: id === 'general_enough' ? 0 : 1 };
  if (q.type === 'score') return { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } };
  const choice = Object.keys(q.criteria)[0]!;
  return { type: 'choice', choice, confidence: 1, probabilities: { [choice]: 1 } };
};
const jev = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    sent.push(sha(body));
    const { questions } = JSON.parse(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'stand-in', usage: { input_tokens: 1, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => [id, answer(id, q)])) }));
  });
});
await new Promise<void>((ready) => jev.listen(0, '127.0.0.1', ready));

const cwd = mkdtempSync(join(tmpdir(), 'loadout-d27-same-'));
const env = { ...(process.env as Record<string, string>), LOADOUT_HOME: resolve(v.home), TYPESAFE_API_KEY: 'stand-in', TYPESAFE_BASE_URL: `http://127.0.0.1:${(jev.address() as AddressInfo).port}` };
const client = new Client({ name: 'd27', version: '1' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cliOf(resolve(import.meta.dirname, '..', '..', '..')), 'mcp'], cwd, env: { ...env, LOADOUT_PROMPT_HOOK: 'claude' }, stderr: 'ignore' }));
const command = (input: object) => new Promise<string>((done) => {
  const child = spawn(process.execPath, [cliOf(resolve(v.before!)), 'hook', 'claude'], { cwd, env });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.on('close', () => done(out.trim()));
  child.stdin.end(JSON.stringify(input));
});

const same = { prompts: prompts.length, requests: 0, output: 0, withContext: 0 };
for (const [i, prompt] of prompts.entries()) {
  const input = { session_id: `d27-${process.pid}`, prompt_id: `p${i}`, prompt, cwd };
  sent = [];
  const result = await client.callTool({ name: 'route_prompt', arguments: input }) as { content: { text: string }[] };
  const [byServer, text] = [sent.join(), result.content[0]!.text];
  sent = [];
  const out = await command({ ...input, session_id: `${input.session_id}-before` });
  if (byServer && byServer === sent.join()) same.requests++;
  if ((text === '{}' ? '' : text) === out) same.output++;
  if (out.includes('additionalContext')) same.withContext++;
}
console.log(JSON.stringify(same));
writeFileSync(join(import.meta.dirname, 'same-requests.json'), JSON.stringify(same) + '\n');
await client.close();
process.exit(0);
