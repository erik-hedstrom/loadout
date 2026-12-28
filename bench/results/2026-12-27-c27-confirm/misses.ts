/**
 * C27, written after the scores were known, to describe them and not to choose a rule: where useful skills go missing on jev-1.13.0.
 * "Useful" is what the judge rated helpful. It rated the skills that were shown or that it had named itself, not all candidates.
 * No Jev call. It searches the library again, because a stored answer does not hold the 200 candidates; misses.txt is what it printed.
 *   npx tsx misses.ts       (LOADOUT_HOME with the study's library, and its index)
 */
import { join } from 'node:path';
import { paths } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { canAutoInvoke, capabilityKey, scanLibrary } from '../../../src/library.js';
import { hybridRank } from '../../../src/retrieve.js';
import { fitOf, noneShare, retrievalQuery } from '../../../src/route.js';
import { catalogHash, readJsonl } from '../../lib.js';
import { policyOf, readLabels, shown } from '../../score.js';
import type { SweepRow } from '../../sweep.js';
import '../2026-12-27-d31-first-prompt/offline.js';

const here = import.meta.dirname, CANDIDATES = 200;
const { blind, ratings } = readLabels([join(here, 'labels'), join(here, 'ratings')], true);
const today = policyOf(), p60 = policyOf('{"promptRule":{"none":0.2,"fit":0.6}}');
const all = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), library = all.filter(canAutoInvoke);
if (catalogHash(all) !== '0a15717fb9afe6b9') throw new Error('not the library of the study');
const embeddings = await libraryEmbeddings(all, paths.embeddings());
if (!embeddings) throw new Error('the embedding model did not load');

const tally = (items: string[]) => [...Map.groupBy(items, (x) => x)].map(([name, { length }]) => [name, length] as const).sort((a, b) => b[1] - a[1]).map(([name, n]) => `  ${n} ${name}`).join('\n');
const places: number[] = [];
const lost: string[] = [], lostIn: string[] = [], missed: string[] = [], missedIn: string[] = [], notCompared: string[] = [];
let needed = 0, nothing = 0;
for (const { id, category, request, raw, need } of readJsonl<SweepRow>(join(here, 'jev-1.13.0/decisions.jsonl'))) {
  if (!raw || blind.get(id)!.need === 'none') continue;
  needed++;
  const helpful = (key: string) => ratings.get(`${id} ${key}`) === 'helpful', before = shown(raw, today).keys;
  const ranked = hybridRank(retrievalQuery(request, { name: 'project', files: [], dependencies: [], languages: {} }), library, { store: embeddings, query: await embeddings.query(request.trim()) })
    .map(({ capability }) => capabilityKey(capability));
  const candidates = new Set(ranked.slice(0, CANDIDATES)), keyOf = (k: string) => raw.sources![k]!.replace('skill:', '');
  if (!raw.shortlist.every((k) => candidates.has(keyOf(k)))) throw new Error(`${id}: the search does not give the candidates of the run`);
  // Every skill is ranked, so no place at all means that the judge rated none helpful.
  const place = ranked.findIndex(helpful) + 1;
  if (place) places.push(place);
  if (before.some(helpful)) {
    if (shown(raw, p60).keys.some(helpful)) continue;
    lost.push(noneShare(raw.wide.pick) > 0.2 ? 'the first answer gives "no skill needed" more than 0.2' : 'its fit or share is too low, or three others come first');
    lostIn.push(category);
    continue;
  }
  if (!before.length) nothing++;
  missedIn.push(category);
  const compared = raw.shortlist.filter((k) => helpful(keyOf(k)));
  if (compared.length) {
    const best = Math.max(...compared.map((k) => fitOf(raw.close.fit[k]!, 'expected')));
    missed.push(need < today.need ? `compared with the request, but the need score is below ${today.need} (its fit is ${best >= 0.6 ? 'at least' : 'below'} 0.6)` : 'compared with the request, but its fit is too low or others come first');
    continue;
  }
  if (!place) { missed.push('the judge rated no skill helpful after all'); continue; }
  missed.push(place <= CANDIDATES ? 'among the 200 candidates, but not among the 8 that Jev\'s first answer puts first' : 'not among the 200 candidates');
  notCompared.push(...ranked.filter(helpful));
}
console.log(`${needed} requests need a skill. "Useful" is what the judge rated helpful.\n
P60 loses the useful skill on ${lost.length}:\n${tally(lost)}\nby category:\n${tally(lostIn)}\n
Today's rule shows no useful skill on ${missed.length}, and nothing at all on ${nothing} of them. The useful skill was:\n${tally(missed)}\nby category:\n${tally(missedIn)}\n
Useful skills that were not compared, by request:\n${tally(notCompared)}\n
The search puts the first useful skill, of ${library.length}, on ${places.length} requests that have one:
${[50, 100, 200, 254, 300, 400, 500].map((n) => `  within ${n}: ${places.filter((p) => p <= n).length}`).join('\n')}`);
