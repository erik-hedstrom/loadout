/** Near-duplicate test for C23's requests: shared content words, or bge-small embeddings (local). Thresholds: METHOD.md. */
import { EmbeddingStore } from '../../../src/embed.js';
import { paths } from '../../../src/config.js';
import { dot } from '../../../src/embed.js';

const STOP = new Set('a an the i im ive my me we our you your it its this that these those is are was be been am do does did can could would should will to of in on at for from with and or but if so as by into out up about then than have has had need want help please make write create give tell get how what which when where why there them they not no just some any all'.split(' '));
export const words = (text: string) => new Set(text.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g)?.filter((w) => !STOP.has(w)) ?? []);
export const jaccard = (a: Set<string>, b: Set<string>) => {
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return a.size + b.size - both ? both / (a.size + b.size - both) : 0;
};
export const JACCARD = 0.4, COSINE = 0.85;
export interface Known { id: string; text: string; words: Set<string>; vector: Float32Array }

/** The store only holds these texts in memory: save() is never called, so the user's cache is untouched. */
export async function embedder(): Promise<(id: string, text: string) => Promise<Known>> {
  const store = new EmbeddingStore(paths.embeddings());
  return async (id, text) => ({ id, text, words: words(text), vector: await store.query(text) });
}
export function nearest(item: Known, others: Known[]): { id: string; jaccard: number; cosine: number; duplicate: boolean } {
  let best = { id: '', jaccard: 0, cosine: 0, duplicate: false };
  for (const o of others) {
    const j = jaccard(item.words, o.words), c = dot(item.vector, o.vector), duplicate = j >= JACCARD || c >= COSINE;
    if ((duplicate && !best.duplicate) || (duplicate === best.duplicate && c > best.cosine)) best = { id: o.id, jaccard: j, cosine: c, duplicate };
  }
  return best;
}
