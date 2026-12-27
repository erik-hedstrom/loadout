/**
 * D31: which useful skills Jev can no longer be asked about when a prompt's 200 candidates come from keywords alone.
 * Stored requests, blind judgements and answers; no Jev call, and an empty repository named "project".
 *
 *   LOADOUT_HOME=<home with the study's library and its index> npx tsx reach.ts <judge-blind.jsonl> <decisions.jsonl>
 *
 * reach.txt holds what it printed for C23's short requests and for C24's, which are private.
 */
import { paths } from '../../../src/config.js';
import { EmbeddingStore } from '../../../src/embed.js';
import { capabilityKey, scanLibrary } from '../../../src/library.js';
import { hybridRank } from '../../../src/retrieve.js';
import { retrievalQuery } from '../../../src/route.js';
import { readJsonl } from '../../lib.js';
import './offline.js';

const CANDIDATES = 200;
const [blindFile, decisionsFile] = process.argv.slice(2);
const blind = new Map(readJsonl<{ id: string; need: string; useful?: ({ key: string } | string)[] }>(blindFile!).map((b) => [b.id, b]));
const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill' && !c.disableModelInvocation);
const store = new EmbeddingStore(paths.embeddings());
const repo = { name: 'project', files: [], dependencies: [], languages: {} };
const automatic = new Set(library.map(capabilityKey));

let need = 0, shown = 0;
const reached = { keywords: { any: 0, shown: 0 }, both: { any: 0, shown: 0 } };
for (const d of readJsonl<{ id: string; request: string; loaded: { key: string }[]; offered: { key: string }[] }>(decisionsFile!)) {
  const judged = blind.get(d.id);
  const useful = (judged?.need === 'none' ? [] : judged?.useful ?? []).map((u) => (typeof u === 'string' ? u : u.key)).filter((key) => automatic.has(key));
  if (!useful.length) continue;
  need++;
  const seen = [...d.loaded, ...d.offered].map((x) => x.key).filter((key) => useful.includes(key));
  if (seen.length) shown++;
  const query = retrievalQuery(d.request, repo);
  const top = (embeddings?: { store: EmbeddingStore; query: Float32Array }) => new Set(hybridRank(query, library, embeddings).slice(0, CANDIDATES).map((r) => capabilityKey(r.capability)));
  for (const [how, candidates] of [['keywords', top()], ['both', top({ store, query: await store.query(d.request) })]] as const) {
    if (useful.some((key) => candidates.has(key))) reached[how].any++;
    if (seen.some((key) => candidates.has(key))) reached[how].shown++;
  }
}
for (const [how, r] of Object.entries(reached)) console.log(`${how}: a useful skill among the candidates in ${r.any} of ${need}; of the ${shown} prompts that showed one, ${r.shown} still can`);
