/**
 * C24 part 1: every selected prompt through the hook's own code, once per policy. Paid (Jev); resumes.
 *   LOADOUT_HOME=<home with the real library> npx tsx route.ts --private <folder> --policy today|gate-0.3 [--max-usd 0.2]
 * Writes <folder>/route-<policy>/: hook.jsonl (what the hook did) and decisions.jsonl (for bench/judge.ts, with the prompt).
 */
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { isFollowUp, promptContext, type Routed } from '../../../src/hook.js';
import { jevClient } from '../../../src/jev.js';
import { capabilityKey, scanLibrary } from '../../../src/library.js';
import { repoSignals } from '../../../src/repo.js';
import type { ScoredCapability } from '../../../src/types.js';
import { readJsonl } from '../../lib.js';
import { heldSecrets, persistJson } from '../../redact.js';
import { checkout, commitBefore, manifest } from './common.js';

const { values: v } = parseArgs({ options: { private: { type: 'string' }, policy: { type: 'string' }, 'max-usd': { type: 'string', default: '0.2' } } });
const POLICIES: Record<string, { model: string; needThreshold: number; price: number }> = {
  today: { model: 'jev-1.13.0', needThreshold: 0.5, price: 0.042 },
  'gate-0.3': { model: 'jev-1.16.0', needThreshold: 0.3, price: 0.021 },
};
const policy = POLICIES[v.policy!];
if (!v.private || !policy) throw new Error('needs --private and --policy');
const base = loadConfig();
const config: Config = { ...base, needThreshold: policy.needThreshold, jev: { ...base.jev, model: policy.model } };
const apiKey = resolveApiKey(config);
if (!apiKey) throw new Error('needs a TypeSafe key');
const secrets = heldSecrets(apiKey);
const client = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: policy.model });
const library = scanLibrary(paths.library());
const embeddings = await libraryEmbeddings(library, paths.embeddings(), console.log);
const out = join(v.private, `route-${v.policy}`);
mkdirSync(out, { recursive: true });
const file = join(out, 'hook.jsonl');
const earlier = existsSync(file) ? readJsonl<{ id: string; jevTokens: number }>(file) : [];
const done = new Set(earlier.map((r) => r.id));
let tokens = earlier.reduce((n, r) => n + r.jevTokens, 0);
const usd = () => tokens * policy.price / 1e6;
const pick = (s: ScoredCapability) => ({
  key: capabilityKey(s.capability), fit: +s.p.toFixed(3),
  ...(s.exact !== undefined ? { exact: +s.exact.toFixed(3) } : {}), ...(s.share !== undefined ? { share: +s.share.toFixed(3) } : {}), ...(s.inject ? { inject: s.inject } : {}),
});

const todo = manifest(v.private).prompts.filter((p) => p.use && !done.has(p.id));
console.log(`${todo.length} prompts, ${library.length} skills, ${policy.model}, need gate ${policy.needThreshold}`);
for (const p of todo) {
  if (usd() > Number(v['max-usd'])) { console.log('stopped at the cap'); break; }
  const commit = commitBefore(p.ts), followUp = isFollowUp(p.text);
  let routed: Routed | undefined;
  // No session id: every prompt is routed as the first of a session, and no state is written.
  const context = await promptContext({ prompt: p.text }, { library, config, client, embeddings, repo: repoSignals(checkout(commit)), stateDir: join(paths.sessions(), 'hook'), onRouted: (r) => { routed = r; } });
  const d = routed?.decision;
  if (!followUp && d?.router !== 'jev') throw new Error(`${p.id}: routed by ${d?.router}`);
  const jevTokens = d?.stats.inputTokens ?? 0;
  tokens += jevTokens;
  const row = {
    id: p.id, stratum: p.stratum, commit: commit.slice(0, 12), followUp, need: d?.need !== undefined ? +d.need.toFixed(3) : null, quiet: d?.quiet ?? null,
    offered: routed?.offered ?? [], injected: routed?.injected ?? [], pointed: routed?.pointed ?? [], contextBytes: Buffer.byteLength(context ?? ''), jevTokens, ms: d?.stats.ms ?? 0, at: new Date().toISOString(),
  };
  // The judge rates `loaded`: every skill the hook showed goes there, so a listed one is rated like an injected one.
  const surfaced = new Set([...row.offered, ...row.injected]);
  appendFileSync(join(out, 'decisions.jsonl'), persistJson({
    id: p.id, category: p.stratum, request: p.text, need: row.need ?? undefined, tier: d?.tier ?? 'medium',
    loaded: [...(d?.selected ?? []), ...(d?.suggested ?? [])].map(pick).filter((s) => surfaced.has(s.key)), offered: [], shortlist: (d?.scored ?? []).map(pick), costUsd: jevTokens * policy.price / 1e6, ms: row.ms,
  }, secrets) + '\n');
  appendFileSync(file, JSON.stringify(row) + '\n');
  console.log(`${p.id} ${p.stratum} need=${row.need} listed=${row.offered.length} injected=${row.injected.length} pointed=${row.pointed.length} jev=$${usd().toFixed(4)}`);
}
