/**
 * C27: Codex writes one round of requests, with C23's prompts, caller and model. It is shown nothing of the library. Uses its quota.
 *   npx tsx generate.ts <round 1-3> [--lanes 2]     -> raw/*.json; finished calls are skipped
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool } from '../../lib.js';
import { codex, EVERYDAY, SEEDS } from '../2026-12-26-c23-confirm/generate.js';
import { jobs, ROUNDS } from './plan.js';

const RAW = join(import.meta.dirname, 'raw'), round = Number(process.argv[2]);
if (!ROUNDS[round - 1]) throw new Error('usage: generate.ts <round 1-3> [--lanes 2]');
const lanes = Number(process.argv[process.argv.indexOf('--lanes') + 1]) || 2;
mkdirSync(RAW, { recursive: true });
const schema = { type: 'object', properties: { requests: { type: 'array', items: { type: 'string' } } }, required: ['requests'], additionalProperties: false };
const todo = jobs(round).filter((j) => !existsSync(join(RAW, `${j.file}.json`)));
// One lane per category, so a later call for it sees what the earlier ones wrote.
await pool([...new Set(todo.map((j) => `${j.kind} ${j.name}`))], lanes, async (key) => {
  for (const job of todo.filter((j) => `${j.kind} ${j.name}` === key)) {
    const stem = job.file.replace(/^\d+-|-\d+$/g, '');
    const earlier = readdirSync(RAW).filter((f) => f.replace(/^\d+-|-\d+\.json$/g, '') === stem).flatMap((f) => JSON.parse(readFileSync(join(RAW, f), 'utf8')) as string[]);
    const what = job.kind === 'everyday' ? `${EVERYDAY}\n\nWrite ${job.ids.length} messages. Theme: ${job.about}.` : `${SEEDS}\n\nCategory: ${job.name}\nArea: ${job.about}\nGenerate exactly ${job.ids.length} distinct requests.`;
    const { requests } = await codex(earlier.length ? `${what}\n\nThese exist already. Write about other situations:\n${earlier.map((r) => `- ${r}`).join('\n')}` : what, schema) as { requests: string[] };
    if (!requests.length || requests.some((r) => !r.trim())) throw new Error(`${job.file}: ${requests.length} requests, or an empty one`);
    writeFileSync(join(RAW, `${job.file}.json`), JSON.stringify(requests.slice(0, job.ids.length), null, 1) + '\n');
    console.log(`${job.file}: ${requests.length} of ${job.ids.length}`);
  }
});
