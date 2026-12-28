// The thread that embed.ts runs the embedding model in, so that the main thread keeps answering while it loads.
// Kept valid as plain JavaScript: from a source checkout, Node loads this file as it is.
const { parentPort, workerData } = process.getBuiltinModule('node:worker_threads');

const load = async () => {
  let transformers;
  try {
    // Not a literal, which would make tsc resolve types for this optional dependency.
    transformers = await import(workerData.module);
  } catch {
    throw new Error('embeddings need the optional dependency @huggingface/transformers (npm install @huggingface/transformers)');
  }
  transformers.env.cacheDir = workerData.modelDir;
  // Its failed-inference log prints the model inputs (the prompt's token ids). Failures surface through loadout's own handling.
  transformers.env.logLevel = transformers.LogLevel.NONE;
  return transformers.pipeline('feature-extraction', workerData.model, { dtype: 'q8' });
};

if (parentPort) {
  // Whatever the package prints ends here: the process's own stdout carries hook JSON and MCP stdio.
  process.stdout.write = process.stderr.write = () => true;
  const extractor = load();
  parentPort.on('message', async ({ texts, reply }) => {
    // Asked to stop. This is read between two calls into native code, never during one.
    if (!texts) process.exit();
    try {
      const { data } = await (await extractor)(texts, { pooling: 'cls', normalize: true });
      reply.postMessage({ data });
    } catch (error) {
      reply.postMessage({ error });
    }
    reply.close();
  });
  extractor.then(() => parentPort.postMessage({}), (error) => {
    parentPort.postMessage({ error });
    process.exit();
  });
}
