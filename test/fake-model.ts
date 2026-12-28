import type * as threads from 'node:worker_threads';

/**
 * Stands in for transformers.js in the thread that embed.ts starts, so that src/embed-worker.cts itself runs. Files in the folder that
 * the variable FAKE_MODEL names steer it: a load blocks its thread while `hold` exists, as native code does, fails when `fail` does, and
 * ends the thread without a word when `exit` does. `log` gets a line of JSON for each step. It prints more than version 4.3 does.
 */
const FAKE = `data:text/javascript,${encodeURIComponent(`
  import { appendFileSync, existsSync } from 'node:fs';
  const file = (name) => process.env.FAKE_MODEL + '/' + name;
  const log = (step) => appendFileSync(file('log'), JSON.stringify(step) + '\\n');
  process.env.ORT_DISABLE_TELEMETRY = '1';
  export const env = { cacheDir: '', logLevel: 30 };
  export const LogLevel = { NONE: 50 };
  export const pipeline = async (task, model, options) => {
    log({ load: [task, model, options], env });
    while (existsSync(file('hold'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    if (existsSync(file('exit'))) process.exit();
    const fail = existsSync(file('fail'));
    log(fail ? 'failed' : 'loaded');
    if (fail) {
      const error = new Error('model download https://user:E11-MODEL-CANARY@example.invalid/private?token=E11-MODEL-CANARY');
      console.error(error);
      throw error;
    }
    return async (texts, options) => {
      console.log(texts);
      if (texts.join().includes('EXIT')) process.exit();
      if (texts.join().includes('CRASH')) return new Promise(() => process.nextTick(() => { throw new Error('crashed'); }));
      if (texts.join().includes('FAIL')) {
        if (env.logLevel < LogLevel.NONE) console.error('Inputs given to model:', texts);
        throw new Error('inference failed');
      }
      log({ texts, options });
      return { data: Float32Array.from({ length: 384 * texts.length }, (_, i) => Math.floor(i / 384) + 1) };
    };
  };
`)}`;

/** For `vi.mock('node:worker_threads')`: the thread gets the fake as its package. */
export const withFakeModel = (real: typeof threads) => ({
  ...real,
  Worker: class extends real.Worker {
    constructor(entry: URL, options: threads.WorkerOptions) {
      super(entry, { ...options, workerData: { ...options.workerData, module: FAKE } });
    }
  },
});

/** The same for a child process, as code to run first in it. Its threads run it too. Needs module.registerHooks, so Node 22.15. */
export const FAKE_MODEL_PRELOAD = `
  const { registerHooks } = await import('node:module');
  registerHooks({ resolve: (specifier, context, next) => specifier === '@huggingface/transformers' ? { url: ${JSON.stringify(FAKE)}, shortCircuit: true } : next(specifier, context) });`;
