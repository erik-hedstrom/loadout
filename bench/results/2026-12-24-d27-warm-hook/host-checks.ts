/**
 * D27: who answers a prompt in each setup, and what the model is then sent. Real hosts and the shipped plugins, with local
 * stand-ins for the model and Jev, throwaway host homes and no login, so nothing leaves the machine and it costs $0.
 *   npx tsx host-checks.ts --home <loadout home with the study library> --before <built checkout of main>
 *     [--old-claude <claude.exe>]... [--old-codex <codex.exe>] [--only <text>: just the setups with this in their name, added to the rows]
 * Writes host-checks.json: counts, sizes, hashes and the hosts' own error texts. Deletes nothing; its folders stay in the temp folder.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cli } from '../../overhead.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const { values: v } = parseArgs({ options: { home: { type: 'string' }, before: { type: 'string' }, 'old-claude': { type: 'string', multiple: true, default: [] }, 'old-codex': { type: 'string' }, only: { type: 'string' } } });
if (!v.home || !v.before) throw new Error('needs --home and --before');
const HOME = resolve(v.home), BEFORE = resolve(v.before), root = mkdtempSync(join(tmpdir(), 'loadout-d27-checks-')), work = join(root, 'work');
mkdirSync(work);
const ROUTED = ['Write a Playwright end to end test for the login page', 'Fill in the form fields of a PDF and save a flattened copy'], FOLLOW_UP = 'go on';
/** Text that a template, a shell or a line reader could change on one of its two ways to loadout. Then it would be routed twice. */
const AWKWARD = 'Write a Playwright test\nfor the login page\r\nåäö 日本語 😀 e\u0301\u2028 "a" \'b\' `c` \\n \\ \t $& $1 $$ $` ${cwd} ${prompt} \\${cwd} {"a": ["${nope}"]} %PATH%  ';
const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// --- Stand-ins ------------------------------------------------------------------------------------

let jevRequests = 0, modelRequests: any[] = [];
/** The tool the stand-in model calls on its first request, if any. */
let modelCalls: Setup['modelCalls'];
/** Every question gets its strongest answer, so each routed prompt adds context. */
const answer = (id: string, q: any) => {
  if (q.type === 'noul') return { type: 'noul', noul: id === 'general_enough' ? 0 : 1 };
  if (q.type === 'score') return { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } };
  const choice = Object.keys(q.criteria)[0]!;
  return { type: 'choice', choice, confidence: 1, probabilities: { [choice]: 1 } };
};
const standIn = createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    let body: any = {};
    try { body = JSON.parse(raw); } catch { /* not a request this answers */ }
    const json = (o: object) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o));
    const event = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    if (body.questions) {
      jevRequests++;
      return json({ model: 'stand-in', usage: { input_tokens: 1, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(body.questions).map(([id, q]) => [id, answer(id, q)])) });
    }
    if (req.url!.includes('/responses')) {
      modelRequests.push(body);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      event('response.created', { response: { id: 'r' } });
      event('response.output_item.done', { output_index: 0, item: { type: 'message', role: 'assistant', id: 'm', content: [{ type: 'output_text', text: 'OK' }] } });
      event('response.completed', { response: { id: 'r', usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } });
      return void res.end();
    }
    if (!req.url!.includes('/messages') || req.url!.includes('count_tokens')) return json({ input_tokens: 1 });
    const main = body.tools?.length > 0;
    if (main) modelRequests.push(body);
    const message = { id: `msg_${modelRequests.length}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (!body.stream) return json({ ...message, content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn' });
    const call = main && modelRequests.length === 1 ? modelCalls : undefined;
    if (call?.then) setTimeout(call.then, 500);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    event('message_start', { message });
    event('content_block_start', { index: 0, content_block: call ? { type: 'tool_use', id: 'toolu_1', name: call.name, input: {} } : { type: 'text', text: '' } });
    event('content_block_delta', { index: 0, delta: call ? { type: 'input_json_delta', partial_json: JSON.stringify(call.input) } : { type: 'text_delta', text: 'OK' } });
    event('content_block_stop', { index: 0 });
    event('message_delta', { delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } });
    event('message_stop', {});
    res.end();
  });
});
await new Promise<void>((ready) => standIn.listen(0, '127.0.0.1', ready));
const URL_ = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`;

// --- Setups ---------------------------------------------------------------------------------------

/** The same library with "trial": "shadow". */
const shadowHome = join(root, 'shadow-home');
cpSync(join(HOME, 'library'), join(shadowHome, 'library'), { recursive: true });
cpSync(join(HOME, 'index'), join(shadowHome, 'index'), { recursive: true });
cpSync(join(HOME, 'models'), join(shadowHome, 'models'), { recursive: true });
writeFileSync(join(shadowHome, 'config.json'), JSON.stringify({ trial: 'shadow' }));
// The first scan of a copied library takes seconds. Until the server has connected, Claude Code tells the model that it is still connecting.
spawnSync(process.execPath, [join(REPO, 'dist', 'cli.js'), 'mcp'], { input: '', env: { ...process.env, LOADOUT_HOME: shadowHome } });

const shim = (name: string, checkout: string) => {
  const dir = join(root, `bin-${name}`), entry = join(checkout, 'dist', 'cli.js');
  mkdirSync(dir);
  writeFileSync(join(dir, 'loadout'), `#!/bin/sh\nexec '${process.execPath.replace(/\\/g, '/')}' '${entry.replace(/\\/g, '/')}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'loadout.cmd'), `@"${process.execPath}" "${entry}" %*\r\n`);
  return dir;
};
const bins = { after: shim('after', REPO), before: shim('before', BEFORE) };
let copies = 0;
/** A copy of a shipped plugin with JSON files changed. */
function plugin(source: string, changes: Record<string, (file: any) => void> = {}): string {
  const dir = join(root, `plugin-${++copies}`, 'loadout');
  cpSync(source, dir, { recursive: true });
  for (const [file, change] of Object.entries(changes)) {
    const json = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    change(json);
    writeFileSync(join(dir, file), JSON.stringify(json));
  }
  return dir;
}
const AFTER = join(REPO, 'plugins', 'loadout'), MAIN = join(BEFORE, 'plugins', 'loadout');
const slowServer = (ms: number) => (f: any) => Object.assign(f.mcpServers.loadout, { command: process.execPath, args: ['--import', `data:text/javascript,await new Promise((r)=>setTimeout(r,${ms}))`, join(REPO, 'dist', 'cli.js'), 'mcp'] });
const noPlugin = join(root, 'empty-plugin');
mkdirSync(join(noPlugin, '.claude-plugin'), { recursive: true });
writeFileSync(join(noPlugin, '.claude-plugin', 'plugin.json'), '{"name":"empty","description":"nothing"}');

const baseEnv = (loadout: keyof typeof bins, home: string) => {
  const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|OPENAI|CODEX|TYPESAFE|LOADOUT)/i.test(k)));
  env.PATH = `${bins[loadout]}${delimiter}${env.PATH ?? env.Path ?? ''}`;
  delete env.Path;
  return { ...env, LOADOUT_HOME: home, TYPESAFE_API_KEY: 'stand-in', TYPESAFE_BASE_URL: URL_ };
};
/** What the model was sent, without the ids that differ in every session. */
const fingerprint = (request: any) => sha(JSON.stringify([request.tools, request.system, request.messages]).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID').replace(/cch=\w+/g, ''));
const seen = (requests: any[]) => ({ hookToolInRequests: requests.some((r) => JSON.stringify(r).includes('route_prompt')), contextBlocks: JSON.stringify(requests.at(-1) ?? '').split('</skill_relevance>').length - 1 });

interface Setup { name: string; plugin: string; loadout?: keyof typeof bins; home?: string; bin?: string; prompts?: string[]; waitMs?: number; modelCalls?: { name: string; input: object; then?: () => void }; config?: string; during?: string }
const skipped = (o: Setup) => v.only !== undefined && !o.name.includes(v.only);
async function claude(o: Setup): Promise<object | undefined> {
  if (skipped(o)) return undefined;
  jevRequests = 0; modelRequests = []; modelCalls = o.modelCalls;
  // A tool that runs long enough for the next prompt to arrive during the turn.
  if (o.during) modelCalls = { name: 'Bash', input: { command: 'sleep 3', description: 'wait' }, then: () => { pending.unshift(o.during!); send(); } };
  const { bin, prefix } = o.bin ? { bin: o.bin, prefix: [] } : cli('claude');
  const config = join(root, `claude-${o.bin ? sha(o.bin) : 'current'}`);
  mkdirSync(config, { recursive: true });
  const env = { ...baseEnv(o.loadout ?? 'after', o.home ?? HOME), CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: 'stand-in', ANTHROPIC_BASE_URL: URL_, DISABLE_AUTOUPDATER: '1', DISABLE_UPDATES: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const settings = JSON.stringify({ permissions: { allow: ['mcp__plugin_loadout_loadout__route_prompt', ...(o.during ? ['Bash'] : [])] } });
  const child = spawn(bin, [...prefix, '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--include-hook-events', '--no-session-persistence', '--model', 'haiku', '--settings', settings, '--plugin-dir', o.plugin], { cwd: work, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const pending = [...(o.prompts ?? [...ROUTED, FOLLOW_UP])], turns: { answered: number; handlers?: number; errors: string[] }[] = [];
  let partial = '', version: string | undefined;
  const send = () => {
    const p = pending.shift();
    if (p === undefined) return void child.stdin.end();
    turns.push({ answered: 0, errors: [] });
    child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: p }] } }) + '\n');
  };
  const timer = setTimeout(() => child.kill(), 120_000);
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    const lines = (partial + chunk).split('\n'); partial = lines.pop()!;
    for (const line of lines) {
      let e: any; try { e = JSON.parse(line); } catch { continue; }
      if (e.subtype === 'init') version = e.claude_code_version;
      if (e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit') {
        turns.at(-1)!.handlers = (turns.at(-1)!.handlers ?? 0) + 1;
        if (e.outcome !== 'success') turns.at(-1)!.errors.push(String(e.stderr));
        else if (String(e.stdout).includes('additionalContext')) turns.at(-1)!.answered++;
      }
      if (e.type === 'result') send();
    }
  });
  setTimeout(send, o.waitMs ?? 0);
  const exit = await new Promise((done) => child.on('close', done));
  clearTimeout(timer);
  // For a look at what differs; it stays in the temp folder.
  writeFileSync(join(root, `first-request-${rows.length}.json`), JSON.stringify([modelRequests[0]]));
  // Only a trial's journal says which id each prompt came with.
  const ids = o.during ? { promptIds: readFileSync(join(shadowHome, 'trial', 'journal.jsonl'), 'utf8').trim().split('\n').slice(-2).map((l) => JSON.parse(l).prompt as string).map((id, _, all) => all.indexOf(id)) } : {};
  return { setup: o.name, host: `Claude Code ${version}`, exit, jevRequests, turns, ...ids, ...seen(modelRequests), firstRequest: modelRequests[0] && fingerprint(modelRequests[0]) };
}

async function codex(o: Setup): Promise<object | undefined> {
  if (skipped(o)) return undefined;
  jevRequests = 0; modelRequests = [];
  const { bin, prefix } = o.bin ? { bin: o.bin, prefix: [] } : cli('codex');
  const market = join(root, `codex-${++copies}`), home = join(market, 'home');
  mkdirSync(home, { recursive: true });
  cpSync(join(REPO, '.agents', 'plugins'), join(market, '.agents', 'plugins'), { recursive: true });
  cpSync(o.plugin, join(market, 'plugins', 'loadout-codex'), { recursive: true });
  const env = { ...baseEnv(o.loadout ?? 'after', HOME), CODEX_HOME: home, STAND_IN_KEY: 'x' };
  for (const args of [['plugin', 'marketplace', 'add', market], ['plugin', 'add', 'loadout-codex@loadout']]) if (spawnSync(bin, [...prefix, ...args], { env, windowsHide: true }).status !== 0) throw new Error('the Codex plugin did not install');
  // This model name makes Codex list its tools directly in the request, where a leak would show.
  const child = spawn(bin, [...prefix, 'exec', '--json', '--ephemeral', '--skip-git-repo-check', '--dangerously-bypass-hook-trust', '-s', 'read-only', '-c', 'model="gpt-5.4"', '-c', 'model_provider="stand-in"', '-c', `model_providers.stand-in={name="stand-in",base_url="${URL_}/v1",wire_api="responses",env_key="STAND_IN_KEY"}`, o.prompts?.[0] ?? ROUTED[0]!], { cwd: work, env, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  const timer = setTimeout(() => child.kill(), 120_000);
  const exit = await new Promise((done) => child.on('close', done));
  clearTimeout(timer);
  const version = spawnSync(bin, [...prefix, '--version'], { encoding: 'utf8', windowsHide: true }).stdout.trim();
  return { setup: o.name, host: version, exit, jevRequests, ...seen(modelRequests), searchToolInRequests: JSON.stringify(modelRequests).includes('"name":"find_tools"') };
}

const FILE = join(import.meta.dirname, 'host-checks.json');
const rows: object[] = v.only === undefined ? [] : JSON.parse(readFileSync(FILE, 'utf8')), add = (row?: object) => { if (row) { rows.push(row); console.log(JSON.stringify(row)); } };
add(await claude({ name: 'shipped', plugin: AFTER }));
add(await claude({ name: 'server handler alone', plugin: plugin(AFTER, { 'hooks/hooks.json': (f) => { f.hooks = {}; } }) }));
add(await claude({ name: "main's loadout, new plugin", plugin: AFTER, loadout: 'before' }));
add(await claude({ name: "new loadout, main's plugin", plugin: MAIN }));
add(await claude({ name: 'server cannot start', plugin: plugin(AFTER, { '.mcp.json': (f) => { f.mcpServers.loadout.command = 'no-such-loadout'; } }) }));
add(await claude({ name: 'server 5 s late, server handler alone', plugin: plugin(AFTER, { '.mcp.json': slowServer(5_000), 'hooks/hooks.json': (f) => { f.hooks = {}; } }) }));
add(await claude({ name: 'server 12 s late, hook timeout 3 s', plugin: plugin(AFTER, { '.mcp.json': slowServer(12_000), 'hooks/server.json': (f) => { f.hooks.UserPromptSubmit[0].hooks[0].timeout = 3; } }), prompts: [ROUTED[0]!] }));
add(await claude({ name: 'the model calls the hook tool', plugin: AFTER, prompts: [FOLLOW_UP], waitMs: 6_000, modelCalls: { name: 'mcp__plugin_loadout_loadout__route_prompt', input: { session_id: 'by-the-model', prompt_id: 'x', prompt: ROUTED[0], cwd: work } } }));
const first = { prompts: [ROUTED[0]!], waitMs: 6_000 };
add(await claude({ name: 'first request, main', plugin: MAIN, loadout: 'before', ...first }));
add(await claude({ name: 'first request, shipped', plugin: AFTER, ...first }));
add(await claude({ name: 'first request, no loadout', plugin: noPlugin, ...first }));
add(await claude({ name: 'first request, shadow', plugin: AFTER, home: shadowHome, ...first }));
for (const bin of v['old-claude']) add(await claude({ name: 'older Claude Code', plugin: AFTER, bin: resolve(bin) }));
for (const bin of [undefined, ...v['old-claude']]) add(await claude({ name: 'exactly once: awkward text', plugin: AFTER, prompts: [AWKWARD], waitMs: 6_000, ...(bin ? { bin: resolve(bin) } : {}) }));
add(await claude({ name: 'exactly once: a second prompt during the turn, shadow', plugin: AFTER, home: shadowHome, prompts: [ROUTED[0]!], during: ROUTED[1]!, waitMs: 6_000 }));
const CODEX = join(REPO, 'plugins', 'loadout-codex');
add(await codex({ name: 'shipped', plugin: CODEX }));
add(await codex({ name: 'server handler alone', plugin: plugin(CODEX, { '.codex-plugin/plugin.json': (f) => { f.hooks = './hooks/server.json'; } }) }));
add(await codex({ name: "main's loadout, new plugin", plugin: CODEX, loadout: 'before' }));
// Only a row with the search tool in the request shows both handlers at work: Codex may send the prompt before the server has connected.
add(await codex({ name: 'exactly once in Codex: awkward text', plugin: CODEX, prompts: [AWKWARD] }));
add(await codex({ name: 'exactly once in Codex: awkward text, server handler alone', plugin: plugin(CODEX, { '.codex-plugin/plugin.json': (f) => { f.hooks = './hooks/server.json'; } }), prompts: [AWKWARD] }));
if (v['old-codex']) add(await codex({ name: 'older Codex', plugin: CODEX, bin: resolve(v['old-codex']) }));
writeFileSync(FILE, `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
process.exit(0);
