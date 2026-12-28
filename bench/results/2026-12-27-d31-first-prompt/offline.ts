/**
 * For the scripts here: the embedding model comes from this machine. When a file of it is missing they fail, instead of downloading it with
 * the user's Hugging Face token. Set in the thread that runs the model since D36.
 */
import { syncBuiltinESMExports } from 'node:module';
import threads, { type WorkerOptions } from 'node:worker_threads';

const OFFLINE = `import { env } from ${JSON.stringify(import.meta.resolve('@huggingface/transformers'))}; env.allowRemoteModels = false;`;
threads.Worker = class extends threads.Worker {
  constructor(entry: URL, options: WorkerOptions) {
    super(entry, { ...options, execArgv: [...process.execArgv, '--import', `data:text/javascript,${encodeURIComponent(OFFLINE)}`] });
  }
};
syncBuiltinESMExports();
