/** For the scripts here: the embedding model comes from this machine. When a file of it is missing they fail, instead of downloading it with the user's Hugging Face token. */
const { env } = (await import('@huggingface/transformers' as string)) as { env: { allowRemoteModels: boolean } };
env.allowRemoteModels = false;
