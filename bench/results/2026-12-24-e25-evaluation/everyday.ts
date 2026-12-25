/** E25 part A: write 60 short requests that need no skill, with a model that is shown nothing of the library. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { claudeJson, DATA, readJsonl } from '../../lib.js';

const GROUPS = ['git and pull requests', 'small code edits and renames', 'running and reading tests, builds and logs', 'explaining or finding things in this codebase', 'small bug fixes with a visible error', 'quick questions, notes and chat with the assistant'];
const SYSTEM = `Write distinct messages that a developer types to a coding agent during ordinary work.
- 4 to 25 words each, the way people really type: often lower case, sometimes with a file or function name.
- Every message must be ordinary work a strong general programmer does with an editor and a shell. None may need a documented procedure, a special file format, a named third-party product or service, or a specialist domain.
- Never mention skills, plugins or the assistant's own capabilities.
- Make each message self-contained.
Return only the requested JSON object.`;
const schema = { type: 'object', properties: { requests: { type: 'array', items: { type: 'string' }, minItems: 10, maxItems: 10 } }, required: ['requests'], additionalProperties: false };

const rows: { id: string; category: string; request: string }[] = [];
let cost = 0;
for (const [g, group] of GROUPS.entries()) {
  const res = await claudeJson<{ requests: string[] }>(`Write 10 messages. Theme: ${group}.`, schema, { model: 'sonnet', system: SYSTEM });
  cost += res.costUsd;
  res.output.requests.forEach((request, i) => rows.push({ id: `e25-${g + 1}-${String(i + 1).padStart(2, '0')}`, category: group, request }));
}
for (const t of readJsonl<{ id: string; task: string; gold: string[] }>(join(DATA, 'tasks.jsonl'))) if (!t.gold.length) rows.push({ id: t.id, category: 'gold none', request: t.task });
if (rows.length !== 90 || new Set(rows.map((r) => r.request)).size !== 90) throw new Error(`expected 90 distinct requests, got ${rows.length}`);
writeFileSync(join(import.meta.dirname, 'everyday.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(`${rows.length} requests, Claude $${cost.toFixed(3)}`);
