import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MessageChannel, SHARE_ENV, Worker } from 'node:worker_threads';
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

/** The vectors of some texts, one after the other. */
type Extractor = (texts: string[]) => Promise<Float32Array>;

/** The thread in use. `loaded`: whether `extractor` has resolved, which a promise cannot tell a caller that must not wait. */
let model: { extractor: Promise<Extractor>; loaded: boolean } | undefined;
let stop = async () => {};

/** `none` also after a failed load or a crash: the next use starts another thread. */
export const modelState = (): 'none' | 'loading' | 'ready' => (!model ? 'none' : model.loaded ? 'ready' : 'loading');

/** Before process.exit(): ONNX Runtime aborts the process when its thread is ended during a load or an inference, so this waits for that. */
export const stopEmbeddings = (): Promise<void> => stop();

function getExtractor(modelDir: string): Promise<Extractor> {
  if (!model) {
    // A long-lived server must not keep one failed load (say, a download while offline) or an ended thread for all later
    // prompts. An old thread can end after its replacement has started.
    const forget = () => {
      if (model === own) model = undefined;
    };
    const own = { extractor: startExtractor(modelDir, forget), loaded: false };
    model = own;
    own.extractor.then(() => (own.loaded = true), forget);
  }
  return model.extractor;
}

/**
 * Load the model in a thread of its own, which then answers every request. On Windows the first load in a process can
 * block its thread for many seconds, and `loadout mcp` must keep answering meanwhile (bench/RESULTS.md, D36).
 */
async function startExtractor(modelDir: string, forget: () => void): Promise<Extractor> {
  // transformers.js reads and writes below modelDir at <org>/<model>/..., so a link at any level, down to
  // the model's own folder, would send the download or the model load elsewhere.
  if (!isPlainFolder(join(modelDir, ...EMBED_MODEL.split('/')))) throw new Error('the model cache folder is a link');
  const file = JSON.stringify(fileURLToPath(new URL(import.meta.url.endsWith('.ts') ? './embed-worker.cts' : './embed-worker.cjs', import.meta.url)));
  // Not as the thread's own file: from a source checkout, Node before 22.18 takes a .cts only through require().
  const entry = `import { createRequire } from 'node:module'; createRequire(${file})(${file});`;
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(entry)}`), {
    workerData: { module: TRANSFORMERS_MODULE, model: EMBED_MODEL, modelDir },
    // transformers.js turns off ONNX Runtime's telemetry with a variable that native code reads: it must not stay in a
    // worker's own copy of the environment.
    env: SHARE_ENV,
  });
  // Without a listener a crash of the thread would be thrown in this one.
  worker.on('error', forget);
  let ended = false;
  let stopping = false;
  const end = new Promise<void>((resolve) => {
    worker.once('exit', () => {
      ended = true;
      forget();
      resolve();
    });
  });
  const threadEnded = () => new Error('the embedding thread ended');
  stop = () => {
    stopping = true;
    worker.ref();
    worker.postMessage({});
    return end;
  };
  const [{ error }] = (await Promise.race([once(worker, 'message'), end.then(() => Promise.reject(threadEnded()))])) as [{ error?: unknown }];
  if (error) throw error;
  // An idle thread must not keep the process alive. A request does, through its reply port, and so does a stop: what
  // follows it sets the exit code.
  if (!stopping) worker.unref();
  return (texts) =>
    new Promise((resolve, reject) => {
      // Nothing would answer, or close the port.
      if (ended) return reject(threadEnded());
      const { port1, port2 } = new MessageChannel();
      port1.once('message', ({ data, error }: { data?: Float32Array; error?: unknown }) => (data ? resolve(data) : reject(error)));
      port1.once('close', () => reject(threadEnded()));
      worker.postMessage({ texts, reply: port2 }, [port2]);
    });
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
      const data = await fe(batch.map(([, text]) => text));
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
    const vector = await fe([QUERY_PREFIX + text]);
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

/** Whether the optional package is installed (without it, retrieval is keywords only). Not loaded to find out: only the worker loads it. */
export const hasTransformers = async (): Promise<boolean> => {
  try {
    import.meta.resolve(TRANSFORMERS_MODULE);
    return true;
  } catch {
    return false;
  }
};

/** Cosine similarity of unit vectors. */
export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}
