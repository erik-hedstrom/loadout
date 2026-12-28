import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import module from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hasTransformers } from '../src/embed.js';
import type { Capability } from '../src/types.js';
import { FAKE_MODEL_PRELOAD } from './fake-model.js';

vi.mock('node:worker_threads', async (original) => (await import('./fake-model.js')).withFakeModel(await original()));

const installed = await hasTransformers();
const skill = (name: string): Capability => ({ id: `skill:${name}`, kind: 'skill', name, description: '', source: '' });
let home: string, dir: string, model: string;
/** A fresh copy each time: the module keeps its thread. */
let embed: typeof import('../src/embed.js');
const log = () => (existsSync(join(model, 'log')) ? readFileSync(join(model, 'log'), 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
const steer = (name: 'hold' | 'fail', on: boolean) => (on ? writeFileSync(join(model, name), '') : rmSync(join(model, name)));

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

it('fails the request during which its thread crashes, and starts another for the next', async () => {
  const store = new embed.EmbeddingStore(dir);
  await expect(store.query('CRASH')).rejects.toThrow('thread ended');
  await vi.waitFor(() => expect(embed.modelState()).toBe('none'));
  expect(await store.query('q')).toHaveLength(384);
});

it.runIf(installed)('keeps model-load text out of embeddings stderr', async () => {
  const log = vi.fn();
  steer('fail', true);
  expect(await embed.libraryEmbeddings([skill('test')], dir, log)).toBeUndefined();
  expect(log.mock.calls).toEqual([['embeddings unavailable; using keyword retrieval only']]);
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

it.runIf('registerHooks' in module)('neither keeps its process alive nor prints: not the prompt either, when inference fails', () => {
  const script = join(home, 'script.mjs');
  writeFileSync(script, `
    const { EmbeddingStore } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, '../src/embed.ts')).href)});
    const store = new EmbeddingStore(${JSON.stringify(dir)});
    await store.query('PROMPT-CANARY');
    await store.query('PROMPT-CANARY FAIL').catch((err) => console.log(err.message));`);
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(FAKE_MODEL_PRELOAD)}`, script], { encoding: 'utf8', timeout: 25_000 });
  expect({ status, stdout, stderr }).toEqual({ status: 0, stdout: 'inference failed\n', stderr: '' });
  expect(log()).toHaveLength(3);
});
