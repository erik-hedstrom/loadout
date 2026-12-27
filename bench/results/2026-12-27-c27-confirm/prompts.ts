/**
 * C27: puts prompts through the router on one Jev version, with both of Jev's answers stored for every rule. Paid (Jev). A second start
 * goes on where the first stopped, and asks once more for what Jev left unanswered.
 *   npx tsx prompts.ts --model jev-1.13.0                              the study's sample, routed.jsonl
 *   npx tsx prompts.ts --model jev-1.13.0 --private <C24's folder>     beside the study: the prompts Erik typed in C24, all in <folder>/c27/
 * Prints counts only.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from '../../../src/config.js';
import { libraryEmbeddings, type EmbeddingStore } from '../../../src/embed.js';
import { isFollowUp } from '../../../src/hook.js';
import { jevClient } from '../../../src/jev.js';
import { scanLibrary, skillExcerpt } from '../../../src/library.js';
import { repoSignals } from '../../../src/repo.js';
import { route } from '../../../src/route.js';
import type { Capability, RepoSignals } from '../../../src/types.js';
import { catalogHash, isEntry, readJsonl } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson } from '../../redact.js';
import { jevSpending } from '../../spend.js';
import { sweepRow, type SweepRequest } from '../../sweep.js';
import { checkout, commitBefore, manifest, REPO } from '../2026-12-26-c24-real-prompts/common.js';
import { outsideGit } from './plan.js';

/** For both versions together. No request starts above it. */
const CAP_USD = { study: 1.88, private: 0.12 };
/** Then Jev is down: stop before every request has used its second chance. */
const FAILURES_IN_A_ROW = 5;

export interface Routing { dir: string; model: string; capUsd: number; items: (SweepRequest & { repo: RepoSignals })[]; library: Capability[]; config: Config; apiKey: string; embeddings?: EmbeddingStore }

/** Everything but the Jev version must be the same for both versions, and the library the one the labels were made with. */
function checkSetup({ dir, library, config, embeddings }: Routing): void {
  const setup = JSON.stringify({
    catalog: catalogHash(library), skills: library.length, maxCandidates: config.maxCandidates, shortlist: config.shortlist, embeddings: embeddings !== undefined,
    code: execFileSync('git', ['-C', REPO, 'rev-parse', 'HEAD:src'], { encoding: 'utf8' }).trim(),
  });
  const file = join(dir, 'setup.json'), labels = join(dir, 'labels', 'judge-blind.jsonl');
  if (existsSync(file) && readFileSync(file, 'utf8').trim() !== setup) throw new Error('the library, the settings or the code of loadout changed since the first start (setup.json)');
  if (existsSync(labels) && readJsonl<{ judge?: { catalog?: string } }>(labels).some((l) => l.judge?.catalog !== catalogHash(library))) throw new Error('the labels were made with another library');
  writeFileSync(file, setup + '\n');
}

export async function routeAll(r: Routing): Promise<{ stored: number; left: number; usd: number }> {
  const out = join(r.dir, r.model), decisions = join(out, 'decisions.jsonl'), unanswered = join(out, 'unanswered.jsonl');
  mkdirSync(out, { recursive: true });
  checkSetup(r);
  const ids = (file: string) => new Set(existsSync(file) ? readJsonl<{ id: string }>(file).map(({ id }) => id) : []);
  const done = ids(decisions), askedOnce = ids(unanswered), secrets = heldSecrets(r.apiKey), spent = jevSpending(join(r.dir, 'jev-calls.jsonl'));
  const client = jevClient({ apiKey: r.apiKey, baseUrl: jevBaseUrl(r.config), model: r.model, onUsage: spent.onUsage });
  const todo = r.items.filter(({ id }) => !done.has(id));
  let stored = 0, failures = 0;
  for (const { repo, ...item } of todo) {
    if (spent.usd() >= r.capUsd) { console.log('stopped at the cap'); break; }
    if (failures === FAILURES_IN_A_ROW) { console.log(`stopped: Jev left ${failures} requests in a row unanswered`); break; }
    // No surface: the hook's own rule and its early stop stay out.
    const d = await route({ task: item.request.trim(), repo, library: r.library, config: r.config, client, excerpt: skillExcerpt, embeddings: r.embeddings });
    if (d.raw && d.raw.model !== r.model) throw new Error(`asked for ${r.model}, answered by ${d.raw.model}`);
    failures = d.raw ? 0 : failures + 1;
    // Unanswered twice, a request is stored without an answer: the scores leave it out.
    if (d.raw || askedOnce.has(item.id)) { appendFileSync(decisions, persistJson(sweepRow(item, d), secrets) + '\n'); stored++; }
    else appendFileSync(unanswered, JSON.stringify({ id: item.id }) + '\n');
  }
  assertNoSecrets(r.dir, secrets);
  return { stored, left: todo.length - stored, usd: spent.usd() };
}

if (isEntry(import.meta.url)) {
  try {
    const { values: v } = parseArgs({ options: { private: { type: 'string' }, model: { type: 'string' } } });
    if (!v.model || !['jev-1.13.0', 'jev-1.16.0'].includes(v.model)) throw new Error('needs --model jev-1.13.0|jev-1.16.0');
    const config = loadConfig(), apiKey = resolveApiKey(config);
    if (!apiKey) throw new Error('needs a TypeSafe key');
    // Skills alone, as in the prompt hook.
    const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), embeddings = config.embeddings ? await libraryEmbeddings(library, paths.embeddings()) : undefined;
    if (config.embeddings && !embeddings) throw new Error('the embedding model did not load, so the router would get other candidates');
    let dir = import.meta.dirname, items: Routing['items'];
    if (v.private) {
      dir = join(outsideGit(v.private), 'c27');
      // Made and checked one by one, so none of them is a link into a checkout when the prompts are written.
      for (const folder of ['', v.model, 'labels', 'ratings']) { mkdirSync(join(dir, folder), { recursive: true }); outsideGit(join(dir, folder)); }
      const prompts = manifest(v.private).prompts.filter((p) => p.use && p.stratum === 'erik' && !isFollowUp(p.text));
      items = prompts.map((p) => ({ id: p.id, category: p.stratum, request: p.text, repo: repoSignals(checkout(commitBefore(p.ts))) }));
      // What study.ts union and judge.ts read.
      const rows = items.map(({ id, category, request }) => persistJson({ id, category, request, tier: 'medium', loaded: [], offered: [], shortlist: [], costUsd: 0, ms: 0 }, heldSecrets(apiKey)));
      for (const file of ['routed.jsonl', 'labels/decisions.jsonl']) writeFileSync(join(dir, file), rows.join('\n') + '\n');
    } else items = readJsonl<SweepRequest>(join(dir, 'routed.jsonl')).map((i) => ({ ...i, repo: { name: 'project', files: [], dependencies: [], languages: {} } }));
    const { stored, left, usd } = await routeAll({ dir, model: v.model, capUsd: CAP_USD[v.private ? 'private' : 'study'], items, library, config, apiKey, embeddings });
    console.log(`${v.model}, ${library.length} skills: ${stored} of ${items.length} requests stored now, ${left} left, at most $${usd.toFixed(4)} spent on both versions so far`);
  } catch (error) { benchmarkFailure(error); }
}
