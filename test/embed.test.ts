import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import module from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Worker } from 'node:worker_threads';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Capability } from '../src/types.js';
import { FAKE_MODEL_PRELOAD } from './fake-model.js';

vi.mock('node:worker_threads', async (original) => (await import('./fake-model.js')).withFakeModel(await original()));

const skill = (name: string): Capability => ({ id: `skill:${name}`, kind: 'skill', name, description: '', source: '' });
let home: string, dir: string, model: string;
/** A fresh copy each time: the module keeps its thread. */
let embed: typeof import('../src/embed.js');
const log = () => (existsSync(join(model, 'log')) ? readFileSync(join(model, 'log'), 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
const steer = (name: 'hold' | 'fail' | 'exit', on: boolean) => (on ? writeFileSync(join(model, name), '') : rmSync(join(model, name)));

beforeEach(async () => {
  [home, model] = [mkdtempSync(join(tmpdir(), 'loadout-embed-')), mkdtempSync(join(tmpdir(), 'loadout-model-'))];
  dir = join(home, 'index', 'embeddings');
  vi.stubEnv('LOADOUT_HOME', home);
  vi.stubEnv('FAKE_MODEL', model);
  vi.resetModules();
  embed = await import('../src/embed.js');
});
afterEach(async () => {
  await embed.stopEmbeddings();
  vi.unstubAllEnvs();
  for (const folder of [home, model]) rmSync(folder, { recursive: true, force: true });
});

it('leaves this thread free while the model loads, and loads it once for every request', async () => {
  steer('hold', true);
  const warmed = embed.warmEmbeddings(dir);
  const store = new embed.EmbeddingStore(dir);
  const asked = [store.query('one'), store.ensure([skill('a'), skill('b')])];
  await vi.waitFor(() => expect(log()).toHaveLength(1), 10_000);
  expect(embed.modelState()).toBe('loading');
  steer('hold', false);
  await Promise.all([warmed, ...asked]);
  expect(embed.modelState()).toBe('ready');
  const options = { pooling: 'cls', normalize: true };
  expect(log()).toEqual([
    { load: ['feature-extraction', 'Xenova/bge-small-en-v1.5', { dtype: 'q8' }], env: { cacheDir: join(home, 'index', 'models'), logLevel: 50 } },
    'loaded',
    { texts: ['Represent this sentence for searching relevant passages: one'], options },
    { texts: ['a: ', 'b: '], options },
  ]);
  expect([store.vector(skill('a')), store.vector(skill('b')), await store.query('one')].map((v) => [v!.length, v![0], v![383]])).toEqual([[384, 1, 1], [384, 2, 2], [384, 1, 1]]);
});

it('passes a variable that the package sets on to native code, which reads the environment of the process', async () => {
  vi.stubEnv('ORT_DISABLE_TELEMETRY', undefined);
  await embed.warmEmbeddings(dir);
  expect(process.env.ORT_DISABLE_TELEMETRY).toBe('1');
});

it('loads the model again after a failed load', async () => {
  steer('fail', true);
  await embed.warmEmbeddings(dir);
  expect(embed.modelState()).toBe('none');
  await expect(new embed.EmbeddingStore(dir).query('q')).rejects.toThrow('model download');
  steer('fail', false);
  expect(await new embed.EmbeddingStore(dir).query('q')).toHaveLength(384);
});

it.each(['CRASH', 'EXIT'])('fails the requests to a thread that ends in one of them, and starts another for the next: %s', async (how) => {
  const store = new embed.EmbeddingStore(dir);
  const asked = await Promise.allSettled([store.query(how), store.query('waits its turn')]);
  expect(asked.map((a) => a.status === 'rejected' && String(a.reason))).toEqual(Array(2).fill('Error: the embedding thread ended'));
  await vi.waitFor(() => expect(embed.modelState()).toBe('none'));
  expect(await store.query('q')).toHaveLength(384);
});

it('fails a load whose thread ends before it is ready, and starts another for the next', async () => {
  steer('exit', true);
  await expect(new embed.EmbeddingStore(dir).query('q')).rejects.toThrow('the embedding thread ended');
  expect(embed.modelState()).toBe('none');
  steer('exit', false);
  expect(await new embed.EmbeddingStore(dir).query('q')).toHaveLength(384);
});

it('fails a request whose thread loaded the model and ended before this one looked', async () => {
  // When the main thread was busy, Node delivers the last message and the exit in one go, before the code that awaits the message
  // runs. A request sent after the exit gets neither an answer nor a closed port.
  const { prototype } = (await vi.importActual<typeof import('node:worker_threads')>('node:worker_threads')).Worker;
  const { emit } = prototype;
  const spy = vi.spyOn(prototype, 'emit').mockImplementation(function (this: Worker, event, ...args) {
    return emit.call(this, event, ...args) && (event !== 'message' || emit.call(this, 'exit', 0));
  });
  await expect(new embed.EmbeddingStore(dir).query('q')).rejects.toThrow('the embedding thread ended');
  expect(embed.modelState()).toBe('none');
  spy.mockRestore();
  expect(await new embed.EmbeddingStore(dir).query('q')).toHaveLength(384);
});

it('keeps the thread that replaced a failed one when the failed one ends later', async () => {
  steer('fail', true);
  await embed.warmEmbeddings(dir);
  steer('fail', false);
  // The failure is known before the thread's end is, and this starts the next one in between.
  await embed.warmEmbeddings(dir);
  await new Promise((r) => setTimeout(r, 300));
  expect(embed.modelState()).toBe('ready');
  expect(log().filter((step) => step === 'loaded')).toHaveLength(1);
});

it.each(['models', 'models/Xenova', 'models/Xenova/bge-small-en-v1.5'])('does not download the model through a link at index/%s', async (level) => {
  const outside = mkdtempSync(join(tmpdir(), 'loadout-outside-'));
  const link = join(home, 'index', level);
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(outside, link);
  try {
    await expect(new embed.EmbeddingStore(dir).query('q')).rejects.toThrow('the model cache folder is a link');
    expect([log(), readdirSync(outside)]).toEqual([[], []]);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

describe.runIf('registerHooks' in module)('in a process of its own', () => {
  /** Runs `code` with everything that embed.ts exports, and `store` for this test's folder. */
  const run = async (code: string, meanwhile: () => void | Promise<void> = () => {}) => {
    const script = join(home, 'script.mjs');
    writeFileSync(script, `
      const { EmbeddingStore, libraryEmbeddings, stopEmbeddings, warmEmbeddings } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, '../src/embed.ts')).href)});
      const dir = ${JSON.stringify(dir)}, store = new EmbeddingStore(dir);
      ${code}`);
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(FAKE_MODEL_PRELOAD)}`, script], { timeout: 25_000 });
    const said = { stdout: '', stderr: '' };
    child.stdout.on('data', (chunk) => { said.stdout += chunk; });
    child.stderr.on('data', (chunk) => { said.stderr += chunk; });
    const closed = new Promise<number | null>((done) => child.on('close', done));
    await meanwhile();
    return { status: await closed, ...said };
  };

  it('neither keeps it alive nor prints: not the prompt either, when inference fails', async () => {
    expect(await run(`
      await store.query('PROMPT-CANARY');
      await store.query('PROMPT-CANARY FAIL').catch((err) => console.log(err.message));`)).toEqual({ status: 0, stdout: 'inference failed\n', stderr: '' });
    expect(log()).toHaveLength(3);
  });

  it('prints only a fixed note when the model cannot load', async () => {
    steer('fail', true);
    expect(await run(`await libraryEmbeddings([{ id: 'skill:test', kind: 'skill', name: 'test', description: '', source: '' }], dir, console.error);`))
      .toEqual({ status: 0, stdout: '', stderr: 'embeddings unavailable; using keyword retrieval only\n' });
    expect(log()).toContain('failed');
  });

  it('lives until a stop during the load is done, so that what follows sets the exit code', async () => {
    steer('hold', true);
    expect(await run('void warmEmbeddings(dir); setTimeout(async () => { await stopEmbeddings(); process.exit(3); }, 100);', async () => {
      await vi.waitFor(() => expect(log()).toHaveLength(1), 10_000);
      await new Promise((r) => setTimeout(r, 500));
      steer('hold', false);
    })).toEqual({ status: 3, stdout: '', stderr: '' });
    expect(log()).toContain('loaded');
  });
});
