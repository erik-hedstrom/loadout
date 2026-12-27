/**
 * C27, beside the study: C24's prompts that Erik typed, on one Jev version, with the wide answer stored. Paid (Jev); a second start fills the gaps.
 *   npx tsx prompts.ts --private <C24's folder> --model jev-1.13.0 [--max-usd 0.06]
 * Everything goes to <folder>/c27/, laid out as this study's folder, and nowhere else. Prints counts only.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { jevBaseUrl, loadConfig, paths, resolveApiKey } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { isFollowUp } from '../../../src/hook.js';
import { jevClient } from '../../../src/jev.js';
import { scanLibrary, skillExcerpt } from '../../../src/library.js';
import { repoSignals } from '../../../src/repo.js';
import { route } from '../../../src/route.js';
import { readJsonl } from '../../lib.js';
import { heldSecrets, persistJson } from '../../redact.js';
import { sweepRow, type SweepRow } from '../../sweep.js';
import { checkout, commitBefore, manifest, REPO } from '../2026-12-26-c24-real-prompts/common.js';

const { values: v } = parseArgs({ options: { private: { type: 'string' }, model: { type: 'string' }, 'max-usd': { type: 'string', default: '0.06' } } });
if (!v.private || !v.model || !['jev-1.13.0', 'jev-1.16.0'].includes(v.model)) throw new Error('needs --private and --model jev-1.13.0|jev-1.16.0');
if (`${resolve(v.private)}${sep}`.startsWith(`${REPO}${sep}`)) throw new Error('the private folder must be outside the repository');
const config = loadConfig(), apiKey = resolveApiKey(config);
if (!apiKey) throw new Error('needs a TypeSafe key');
const secrets = heldSecrets(apiKey), client = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: v.model });
const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), embeddings = await libraryEmbeddings(library, paths.embeddings());
const out = join(v.private, 'c27'), file = join(out, v.model, 'decisions.jsonl');
for (const dir of [v.model, 'labels']) mkdirSync(join(out, dir), { recursive: true });
const prompts = manifest(v.private).prompts.filter((p) => p.use && p.stratum === 'erik' && !isFollowUp(p.text));
// What study.ts union and judge.ts read.
const plain = prompts.map((p) => ({ id: p.id, category: p.stratum, request: p.text, tier: 'medium', loaded: [], offered: [], shortlist: [], costUsd: 0, ms: 0 }));
for (const target of ['routed.jsonl', 'labels/decisions.jsonl']) writeFileSync(join(out, target), plain.map((r) => persistJson(r, secrets)).join('\n') + '\n');
const stored = existsSync(file) ? readJsonl<SweepRow>(file) : [], done = new Set(stored.map((r) => r.id));
const todo = prompts.filter((p) => !done.has(p.id));
// The cap is for the version, so an earlier start counts.
let cost = stored.reduce((sum, r) => sum + r.costUsd, 0), answered = 0;
for (const p of todo) {
  if (cost > Number(v['max-usd'])) { console.log('stopped at the cap'); break; }
  // No surface: the hook's own rule and its early stop stay out, so both answers are stored for every rule.
  const d = await route({ task: p.text.trim(), repo: repoSignals(checkout(commitBefore(p.ts))), library, config, client, excerpt: skillExcerpt, embeddings });
  cost += d.stats.costUsd ?? 0;
  if (!d.raw) continue;
  answered++;
  appendFileSync(file, persistJson(sweepRow({ id: p.id, category: p.stratum, request: p.text }, d), secrets) + '\n');
}
console.log(`${v.model}, ${library.length} skills: ${answered} of ${todo.length} prompts answered, $${cost.toFixed(4)} with earlier starts`);
