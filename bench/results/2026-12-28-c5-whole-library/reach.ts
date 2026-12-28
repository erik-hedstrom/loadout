/**
 * C5, before anything was asked of Jev: would another local search put at least one useful skill among the candidates more often? $0, but it
 * embeds the library twice, which takes every core for over a minute. Prints reach.md's tables; the place of the first useful skill per
 * request and search goes to reach.jsonl.
 *   npx tsx reach.ts
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { paths } from '../../../src/config.js';
import { dot, libraryEmbeddings, type EmbeddingStore } from '../../../src/embed.js';
import { canAutoInvoke, capabilityKey, scanLibrary, skillExcerpt } from '../../../src/library.js';
import { bm25 } from '../../../src/prefilter.js';
import { hybridRank } from '../../../src/retrieve.js';
import { retrievalQuery } from '../../../src/route.js';
import type { Capability } from '../../../src/types.js';
import { catalogHash, readJsonl, RESULTS, splitOf } from '../../lib.js';
import '../2026-12-27-d31-first-prompt/offline.js';

/** The library of 684 skills, 656 of them automatic, since 2026-12-28. */
const CATALOG = '0a15717fb9afe6b9';
const CUTS = [100, 200, 254, 400, 508], C1 = '2026-10-08T13-13-52-sweep', C23 = '2026-12-26-c23-confirm';
const SETS: [string, string, (id: string) => boolean][] = [['C1 dev', C1, (id) => splitOf(id) === 'dev'], ['C1 test', C1, (id) => splitOf(id) === 'test'], ['C23 short', `${C23}/judge-short`, () => true], ['C23 full', `${C23}/judge-full`, () => true]];
const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill' && canAutoInvoke(c)), opened = library.map((c) => ({ ...c, description: `${c.description}\n${skillExcerpt(c) ?? ''}` }));
const places = (ranked: { capability: Capability }[], of: Capability[]) => ranked.map((r) => of.indexOf(r.capability));
const byMeaning = (store: EmbeddingStore, of: Capability[], query: Float32Array) => of.map((c, i) => ({ i, sim: dot(query, store.vector(c)!) })).sort((a, b) => b.sim - a.sim).map(({ i }) => i);
/** hybridRank()'s rule for any number of lists. */
const fused = (...lists: number[][]) => {
  const scores = new Map<number, number>();
  for (const list of lists) list.forEach((i, rank) => scores.set(i, (scores.get(i) ?? 0) + 1 / (61 + rank)));
  return [...scores].sort((a, b) => b[1] - a[1]).map(([i]) => i);
};

if (catalogHash(library) !== CATALOG) throw new Error('another library: the counts would not be comparable');
// Beside the user's embeddings, because the model is looked up in the folder next to it. The user's own are not touched.
const cache = mkdtempSync(join(paths.embeddings(), '..', 'c5-reach-')), rows: object[] = [];
try {
  const store = (await libraryEmbeddings(library, cache))!, openedStore = (await libraryEmbeddings(opened, cache))!;
  console.log(`${library.length} skills. Requests with a useful skill within the first ${CUTS.join(' / ')}.`);
  for (const [name, dir, keep] of SETS) {
    const requests = new Map(readJsonl<{ id: string; request: string }>(join(RESULTS, dir, 'decisions.jsonl')).map((r) => [r.id, r.request])), found = new Map<string, number[]>();
    const needed = readJsonl<{ id: string; need: string; useful: (string | { key: string })[] }>(join(RESULTS, dir, 'judge-blind.jsonl')).filter((b) => keep(b.id) && b.need !== 'none');
    let counted = 0;
    for (const { id, useful } of needed) {
      const good = new Set(useful.map((u) => library.findIndex((c) => capabilityKey(c) === (typeof u === 'string' ? u : u.key))).filter((i) => i >= 0));
      if (!good.size) continue;
      counted++;
      const query = retrievalQuery(requests.get(id)!, { name: 'project', files: [], dependencies: [], languages: {} }), vector = await store.query(requests.get(id)!.trim());
      const words = places(bm25(query, library), library), openedWords = places(bm25(query, opened), opened), meaning = byMeaning(store, library, vector), openedMeaning = byMeaning(openedStore, opened, vector);
      const orders = {
        today: places(hybridRank(query, library, { store, query: vector }), library), keywords: words, meaning, 'meaning + opening': openedMeaning,
        'keywords, meaning + opening': fused(words, openedMeaning), 'both + opening': fused(openedWords, openedMeaning), 'all four': fused(words, openedWords, meaning, openedMeaning),
      };
      for (const [arm, order] of Object.entries(orders)) {
        const at = order.findIndex((i) => good.has(i)), counts = found.get(arm) ?? found.set(arm, CUTS.map(() => 0)).get(arm)!;
        rows.push({ set: name, id, search: arm, place: at < 0 ? null : at + 1 });
        CUTS.forEach((cut, i) => (counts[i]! += Number(at >= 0 && at < cut)));
      }
    }
    console.log(`\n${name}: ${counted} of ${needed.length} that need a skill\n\n| Local search | ${CUTS.join(' | ')} |\n|---|${CUTS.map(() => '---:|').join('')}`);
    for (const [arm, counts] of found) console.log(`| ${arm} | ${counts.join(' | ')} |`);
  }
  writeFileSync(join(import.meta.dirname, 'reach.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
} finally { rmSync(cache, { recursive: true, force: true }); }
