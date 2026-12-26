/**
 * Exploratory: why F7's settings lost useful skills. $0: the stored rows, plus each skill's place in loadout's own retrieval order.
 * Needs the real library and its cached embeddings.
 *   npx tsx bench/results/2026-12-26-c23-confirm/f7-losses.ts
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { paths } from '../../../src/config.js';
import { EmbeddingStore } from '../../../src/embed.js';
import { capabilityKey, scanLibrary } from '../../../src/library.js';
import { hybridRank } from '../../../src/retrieve.js';
import { retrievalQuery } from '../../../src/route.js';
import { readJsonl } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';
import { outcome } from './replay.js';

const CUTS = [40, 60, 80, 100, 120, 150, 200], REPO = { name: 'project', files: [], dependencies: [], languages: {} }; // the empty repository of sweep.ts
const at = (...p: string[]) => join(import.meta.dirname, ...p);
const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill' && !c.disableModelInvocation), store = new EmbeddingStore(paths.embeddings());
if (library.some((c) => !store.vector(c))) throw new Error('some skills have no cached embedding');

console.log('# Where F7 lost a useful skill\n\nEach request where 80 candidates and 4 reread skills lost its useful load, or its last useful load or offer.\n');
console.log('| Form | Request | Useful skill | Shipped settings | Reread as no. | Place in the retrieval order | F7 reread it | With F7 |\n|---|---|---|---|---:|---:|---|---|');
const cut: string[] = [];
for (const form of ['short', 'full']) {
  const [control, f7] = [`${form}-1.13.0`, `${form}-f7`].map((d) => new Map(readJsonl<SweepRow>(at(d, 'decisions.jsonl')).map((r) => [r.id, r]))) as [Map<string, SweepRow>, Map<string, SweepRow>];
  const blind = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(at(`judge-${form}`, 'judge-blind.jsonl')).map((l) => [l.id, l]));
  const ratings = new Map<string, string>();
  for (const x of ['-f7', '-offers', '']) {
    const f = at(`judge-${form}${x}`, 'judge-verdicts.jsonl');
    if (existsSync(f)) for (const v of readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(f)) for (const l of v.loaded) ratings.set(`${v.id} ${l.key}`, l.rating);
  }
  const useful = (id: string, k: string) => { const r = ratings.get(`${id} ${k}`); return r ? r === 'helpful' : blind.get(id)!.useful.includes(k); };
  const best: Record<'loaded' | 'surfaced', number[]> = { loaded: [], surfaced: [] };
  for (const [id, y] of f7) {
    const label = blind.get(id), x = control.get(id)!;
    if (!label || label.need === 'none' || id.startsWith('c23-e-')) continue;
    const order = hybridRank(retrievalQuery(x.request, REPO), library, { store, query: await store.query(x.request) }).map((r) => capabilityKey(r.capability));
    const a = outcome(x, 0.5), b = outcome(y, 0.5), place = (k: string) => order.indexOf(k) + 1;
    const good = (keys: string[]) => keys.filter((k) => useful(id, k)), ga = good([...a.loaded, ...a.offered]);
    if (good(a.loaded).length) best.loaded.push(Math.min(...good(a.loaded).map(place)));
    if (ga.length) best.surfaced.push(Math.min(...ga.map(place)));
    if (!((good(a.loaded).length && !good(b.loaded).length) || (ga.length && !good([...b.loaded, ...b.offered]).length))) continue;
    for (const key of ga) console.log(`| ${form} | ${id} | ${key} | ${a.loaded.includes(key) ? 'loaded' : 'offered'} | ${x.shortlist.findIndex((s) => s.key === key) + 1} | ${place(key)} | ${y.shortlist.some((s) => s.key === key) ? 'yes' : 'no'} | ${b.loaded.includes(key) ? 'loaded' : b.offered.includes(key) ? 'offered' : 'nothing'} |`);
  }
  for (const [k, list] of Object.entries(best)) cut.push(`| ${form}: useful skill ${k === 'loaded' ? 'loaded' : 'loaded or offered'} | ${list.length} | ${CUTS.map((n) => list.filter((p) => p > n).length).join(' | ')} |`);
}
console.log(`\n# What a shorter list would leave out\n\nRequests whose every useful skill of the shipped settings lies below the cut.\n\n| | Requests | ${CUTS.join(' | ')} |\n|---|---:|${CUTS.map(() => '---:').join('|')}|\n${cut.join('\n')}`);
