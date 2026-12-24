import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readConfined } from './library.js';
import { isPlainFolder, writeCacheFile } from './safefs.js';
import type { Capability } from './types.js';

/**
 * Local sentence embeddings for retrieval. The model runs on CPU through
 * transformers.js (an optional dependency) and vectors are cached on disk by
 * content hash, so each skill is embedded once.
 */
export const EMBED_MODEL = 'Xenova/bge-small-en-v1.5';
const DIM = 384;
const CACHE_FILE = 'embeddings.bin';
/** About 1.6 KB per vector (384 floats and a key), so this holds some 40,000 vectors, more than a realistic library plus its cached queries. */
const CACHE_MAX_BYTES = 64 * 1024 * 1024;
/** bge models expect this prefix on queries, not on documents. */
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';
const MAX_CACHED_QUERIES = 1000;
const TRANSFORMERS_MODULE = '@huggingface/transformers';

type Extractor = (texts: string[], opts: { pooling: 'cls'; normalize: true }) => Promise<{ data: Float32Array }>;
type Transformers = {
  env: { cacheDir: string; logLevel: number };
  LogLevel: { NONE: number };
  pipeline: (task: 'feature-extraction', model: string, opts: { dtype: 'q8' }) => Promise<Extractor>;
};

let extractor: Promise<Extractor> | undefined;

async function getExtractor(modelDir: string): Promise<Extractor> {
  extractor ??= (async () => {
    let transformers: Transformers;
    try {
      // A variable specifier prevents tsc from resolving types for this optional dependency.
      transformers = await import(TRANSFORMERS_MODULE);
    } catch {
      throw new Error('embeddings need the optional dependency @huggingface/transformers (npm install @huggingface/transformers)');
    }
    // transformers.js reads and writes below modelDir at <org>/<model>/..., so a link at any level, down to
    // the model's own folder, would send the download or the model load elsewhere.
    if (!isPlainFolder(join(modelDir, ...EMBED_MODEL.split('/')))) throw new Error('the model cache folder is a link');
    transformers.env.cacheDir = modelDir;
    // Its failed-inference log prints the model inputs (the prompt's token ids), and info goes to
    // stdout, where hook JSON and MCP stdio travel. Failures surface through loadout's own handling.
    transformers.env.logLevel = transformers.LogLevel.NONE;
    return await transformers.pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' });
  })().catch((err: unknown) => {
    // A long-lived server must not keep one failed load (say, a download while offline) for all later prompts.
    extractor = undefined;
    throw err;
  });
  return extractor;
}

/** Load the model ahead of the first query. Quiet on failure: the query then fails the same way and keywords rank alone. */
export const warmEmbeddings = (dir: string): Promise<void> => getExtractor(join(dir, '..', 'models')).then(() => {}, () => {});

export function capabilityText(c: Pick<Capability, 'name' | 'description'>): string {
  return `${c.name.replace(/[-_]/g, ' ')}: ${c.description}`;
}

const hash = (text: string) => createHash('sha1').update(`${EMBED_MODEL}\n${text}`).digest('hex');

export class EmbeddingStore {
  private readonly vectors = new Map<string, Float32Array>();
  /** Query vectors cached in this process, oldest first, so a long-running server stays bounded. */
  private readonly queryKeys: string[] = [];
  private dirty = false;

  /**
   * One file holds keys and vectors together ([u32 header length][header JSON][f32 vectors]),
   * published by rename, so a reader never sees keys from one write and vectors from another.
   * A torn, mismatched or foreign cache is ignored and rebuilt.
   */
  constructor(private readonly dir: string) {
    const file = join(dir, CACHE_FILE);
    if (!isPlainFolder(dir) || !existsSync(file)) return;
    try {
      const buf = readConfined(dir, CACHE_FILE, CACHE_MAX_BYTES);
      const headerLength = buf.readUInt32LE(0);
      const header = JSON.parse(buf.subarray(4, 4 + headerLength).toString('utf8')) as { model: string; dim: number; keys: string[] };
      const offset = 4 + headerLength;
      const bytes = buf.byteLength - offset;
      if (header.model !== EMBED_MODEL || header.dim !== DIM || !Array.isArray(header.keys) || bytes !== header.keys.length * DIM * 4) return;
      const all = new Float32Array(buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + buf.byteLength));
      header.keys.forEach((k, i) => this.vectors.set(k, all.subarray(i * DIM, (i + 1) * DIM)));
    } catch {
      this.vectors.clear();
    }
  }

  get size(): number {
    return this.vectors.size;
  }

  vector(c: Pick<Capability, 'name' | 'description'>): Float32Array | undefined {
    return this.vectors.get(hash(capabilityText(c)));
  }

  /** Embed every capability not cached yet. */
  async ensure(capabilities: Capability[], onProgress?: (done: number, total: number) => void): Promise<number> {
    const missing = [...new Map(capabilities.map((c) => [hash(capabilityText(c)), capabilityText(c)])).entries()].filter(
      ([k]) => !this.vectors.has(k),
    );
    if (missing.length === 0) return 0;
    const fe = await getExtractor(join(this.dir, '..', 'models'));
    const BATCH = 64;
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      const { data } = await fe(batch.map(([, text]) => text), { pooling: 'cls', normalize: true });
      batch.forEach(([k], j) => this.vectors.set(k, data.slice(j * DIM, (j + 1) * DIM)));
      onProgress?.(Math.min(i + BATCH, missing.length), missing.length);
    }
    this.dirty = true;
    return missing.length;
  }

  /** Embed a search query; cached like documents, so repeated routing of the same text is free. */
  async query(text: string): Promise<Float32Array> {
    const key = hash(`${QUERY_PREFIX}${text}`);
    const cached = this.vectors.get(key);
    if (cached) return cached;
    const fe = await getExtractor(join(this.dir, '..', 'models'));
    const { data } = await fe([QUERY_PREFIX + text], { pooling: 'cls', normalize: true });
    const vector = data.slice(0, DIM);
    this.vectors.set(key, vector);
    this.queryKeys.push(key);
    if (this.queryKeys.length > MAX_CACHED_QUERIES) this.vectors.delete(this.queryKeys.shift()!);
    this.dirty = true;
    return vector;
  }

  save(): void {
    if (!this.dirty) return;
    const keys = [...this.vectors.keys()];
    const header = Buffer.from(JSON.stringify({ model: EMBED_MODEL, dim: DIM, keys }), 'utf8');
    const vectors = new Float32Array(keys.length * DIM);
    keys.forEach((k, i) => vectors.set(this.vectors.get(k)!, i * DIM));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(header.byteLength);
    // One atomic rename: concurrent writers each publish a consistent file.
    writeCacheFile(this.dir, CACHE_FILE, Buffer.concat([length, header, Buffer.from(vectors.buffer)]), 'embeddings');
    this.dirty = false;
  }

}

/**
 * The library's embeddings, with new skills embedded and the cache saved, or
 * undefined (keyword retrieval only) when the optional package is missing or
 * the model cannot load. The first run downloads the model (~35 MB) and embeds
 * every skill once; later runs only embed what was added.
 */
export async function libraryEmbeddings(library: Capability[], dir: string, log: (message: string) => void = () => {}): Promise<EmbeddingStore | undefined> {
  if (!(await hasTransformers())) return undefined;
  const store = new EmbeddingStore(dir);
  try {
    const added = await store.ensure(library, (done, total) => {
      if (total > 64 && (done === total || done % 256 === 0)) log(`indexing skills for retrieval: ${done}/${total}`);
    });
    if (added) store.save();
    return store;
  } catch {
    log('embeddings unavailable; using keyword retrieval only');
    return undefined;
  }
}

/**
 * The cached index only, never embedding the library now: for latency-bound
 * callers (a per-prompt hook). Undefined if the optional package or the cache
 * is missing. Skills without a cached vector are ranked by keywords alone.
 */
export async function cachedEmbeddings(dir: string): Promise<EmbeddingStore | undefined> {
  if (!(await hasTransformers())) return undefined;
  const store = new EmbeddingStore(dir);
  return store.size > 0 ? store : undefined;
}

/** Whether the optional package is installed (without it, retrieval is keywords only). */
export const hasTransformers = () => import(TRANSFORMERS_MODULE).then(() => true, () => false);

/** Cosine similarity of unit vectors. */
export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}
