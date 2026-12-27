/**
 * C23: Codex writes the requests. It is shown nothing of the library. Resumable: finished batches are skipped.
 *   npx tsx generate.ts seeds                 # 17 categories and 6 everyday themes, with spares -> raw/*.json
 *   npx tsx generate.ts expand [--lanes 2]    # answers the batches that ../../expand.ts --backend files left in expand/
 * Codex keeps an exec tool whatever the flags say (backlog E12). That is acceptable here only because every input is
 * loadout's own prompt or a seed Codex wrote from it: no third-party text. `expand` refuses any other batch.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { which } from '../../../src/launch.js';
import { codexCli, isEntry, pool } from '../../lib.js';
import { CATEGORIES, EFFORT, MODEL, spares, THEMES } from './plan.js';

const HERE = import.meta.dirname;
/** seeds.ts's prompt with one line changed: the length, because real prompts are longer than C1's seeds (METHOD.md). */
export const SEEDS = `Write distinct requests that people type to an AI assistant or coding agent.
- Write in the first person.
- Vary the length: about a quarter under 15 words, half between 20 and 45 words, the rest 45 to 80 words.
- Vary the register, from casual shorthand to more formal language.
- Include some requests a strong general assistant can handle fine without any special capability.
- Name tools, file formats or services only where a user naturally would.
- Never mention skills, plugins, MCP servers or the assistant's own capabilities.
- Make each request self-contained.
Return only the requested JSON object.`;
/** E25's everyday prompt, unchanged. */
export const EVERYDAY = `Write distinct messages that a developer types to a coding agent during ordinary work.
- 4 to 25 words each, the way people really type: often lower case, sometimes with a file or function name.
- Every message must be ordinary work a strong general programmer does with an editor and a shell. None may need a documented procedure, a special file format, a named third-party product or service, or a specialist domain.
- Never mention skills, plugins or the assistant's own capabilities.
- Make each message self-contained.
Return only the requested JSON object.`;

const OFF = ['shell_tool', 'unified_exec', 'view_image', 'apps', 'plugins', 'remote_plugin', 'multi_agent', 'browser_use', 'browser_use_external', 'computer_use', 'image_generation',
  'in_app_browser', 'hooks', 'goals', 'tool_suggest', 'code_mode_host', 'skill_mcp_dependency_install', 'sleep_tool'].flatMap((f) => ['--disable', f]);
/** One call in an empty folder, without user config, rules, plugins or the list of installed skills. */
export async function codex(prompt: string, schema: unknown): Promise<unknown> {
  const dir = mkdtempSync(join(tmpdir(), 'c23-'));
  try {
    writeFileSync(join(dir, 'schema.json'), JSON.stringify(schema));
    const { bin, prefix } = codexCli([dirname(which('codex') ?? which('codex.cmd')!)]);
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_(?:KEY|TOKEN|SECRET)$/i.test(k)));
    const args = [...prefix, 'exec', ...OFF, '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', '--web-search', 'disabled',
      '-c', 'skills.include_instructions=false', '-c', 'project_doc_max_bytes=0', '-c', `model_reasoning_effort="${EFFORT}"`, '--model', MODEL, '--json',
      '--output-schema', 'schema.json', '-o', 'answer.json', '-'];
    const events = await new Promise<string>((resolve, reject) => {
      const child = spawn(bin, args, { cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      const timer = setTimeout(() => child.kill(), 480_000);
      let out = '';
      child.stdout.on('data', (d: Buffer) => (out += d));
      child.on('error', reject);
      child.on('close', (code) => { clearTimeout(timer); if (code === 0) resolve(out); else reject(new Error(`codex exited ${code}: ${out.slice(-500)}`)); });
      child.stdin.end(`Use only the supplied data; do not use tools. Return JSON matching the schema.\n\n${prompt}`);
    });
    const usage = events.split('\n').filter((l) => l.includes('"turn.completed"')).map((l) => JSON.parse(l).usage)[0];
    const tools = events.split('\n').filter((l) => /"item.completed"/.test(l) && !/"(agent_message|reasoning)"/.test(l)).length;
    console.log(`  codex usage ${JSON.stringify(usage)}, tool items ${tools}`);
    return JSON.parse(readFileSync(join(dir, 'answer.json'), 'utf8'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (isEntry(import.meta.url)) {
const [command] = process.argv.slice(2), lanes = Number(process.argv[process.argv.indexOf('--lanes') + 1]) || 2;
if (command === 'seeds') {
  mkdirSync(join(HERE, 'raw'), { recursive: true });
  const jobs = [
    ...CATEGORIES.map(([name, count, gloss]) => ({ file: `seeded-${name}`, count: spares(count), prompt: `${SEEDS}\n\nCategory: ${name}\nArea: ${gloss}\nGenerate exactly ${spares(count)} distinct requests.` })),
    ...THEMES.map(([name, theme]) => ({ file: `everyday-${name}`, count: spares(10), prompt: `${EVERYDAY}\n\nWrite ${spares(10)} messages. Theme: ${theme}.` })),
  ];
  await pool(jobs.filter((j) => !existsSync(join(HERE, 'raw', `${j.file}.json`))), lanes, async (job) => {
    const schema = { type: 'object', properties: { requests: { type: 'array', items: { type: 'string' } } }, required: ['requests'], additionalProperties: false };
    const { requests } = await codex(job.prompt, schema) as { requests: string[] };
    if (requests.length < job.count - 2 || requests.some((r) => !r.trim())) throw new Error(`${job.file}: ${requests.length} of ${job.count} requests`);
    writeFileSync(join(HERE, 'raw', `${job.file}.json`), JSON.stringify(requests, null, 1) + '\n');
    console.log(`${job.file}: ${requests.length}`);
  });
} else if (command === 'expand') {
  const dir = join(HERE, 'expand', 'batches');
  const pending = readdirSync(dir).filter((f) => f.endsWith('.prompt.md') && !existsSync(join(dir, f.replace('.prompt.md', '.answer.json'))));
  await pool(pending, lanes, async (file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    if (!/## System\n\nYou are the prompt-improvement step a user runs/.test(text)) throw new Error(`${file} is not an expand.ts batch`);
    const schema = JSON.parse(text.slice(text.lastIndexOf('## JSON output schema') + '## JSON output schema'.length));
    writeFileSync(join(dir, file.replace('.prompt.md', '.answer.json')), JSON.stringify(await codex(text, schema)) + '\n');
    console.log(`answered ${file}`);
  });
} else throw new Error('usage: generate.ts seeds|expand');
}
