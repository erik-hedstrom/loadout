/**
 * Answers one prompt event of the hosts' prompt hook, for both ways it arrives: a new `loadout hook` process, and
 * the plugins' `mcp_tool` hook on the running `loadout mcp`. Config, key, library and index are read for every
 * prompt, so a long-lived server answers as a new process would.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from './config.js';
import { cachedEmbeddings, modelState, warmEmbeddings, type EmbeddingStore } from './embed.js';
import { claimPrompt, HOOK_DEADLINE_NOTE, HOOK_FAILURE_NOTE, hookOutput, isFollowUp, noKeyWarning, promptContext, routableText, unknownModelWarning, type HookInput, type Routed } from './hook.js';
import { jevClient, UnknownModelError, type SystemOneClient } from './jev.js';
import { jevUsageJournal } from './jev-usage.js';
import type { Agent } from './launch.js';
import { canAutoInvoke, scanLibrary } from './library.js';
import { repoSignals } from './repo.js';
import { leadsToNetwork } from './safefs.js';
import { recordDecision } from './trial.js';
import type { Capability } from './types.js';

/** A prompt hook gives up after this long, adding nothing: the host waits for it before every prompt. */
const HOOK_DEADLINE_MS = 20_000;

interface HookRun {
  /** Aborted at the deadline, or when the host cancels the call. */
  signal: AbortSignal;
  /** Set once a prompt is to be routed with a trial on; cleared by the first record, so a prompt has only one. */
  journal?: (result: Routed | 'error' | 'deadline') => void;
}

/** Any problem, or the deadline, means a fixed note on stderr and no output: a hook must never block a prompt. */
export async function withinDeadline(work: (run: HookRun) => Promise<string | undefined>, cancelled?: AbortSignal): Promise<string | undefined> {
  const deadline = new AbortController();
  const run: HookRun = { signal: cancelled ? AbortSignal.any([deadline.signal, cancelled]) : deadline.signal };
  let timer: NodeJS.Timeout | undefined;
  // Raced rather than awaited through the signal: some waits, like loading the embedding model, cannot be cancelled.
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      deadline.abort();
      reject(new Error('deadline'));
    }, HOOK_DEADLINE_MS);
  });
  try {
    return await Promise.race([work(run), expired]);
  } catch {
    // The user stopped the prompt. A hook process is killed then, and records nothing either.
    if (cancelled?.aborted) return undefined;
    const late = deadline.signal.aborted;
    console.error(late ? HOOK_DEADLINE_NOTE : HOOK_FAILURE_NOTE);
    run.journal?.(late ? 'deadline' : 'error');
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

interface PromptOptions {
  host: Agent;
  /**
   * Who asks. The plugins send each prompt to both, and the first to claim it answers. When a claim is
   * not possible the process answers and the server leaves it: no plugin has the server's handler alone.
   */
  by: 'process' | 'server';
  /** Never ask Jev, whatever the config says: the server was started with `--lexical`. */
  lexical?: boolean;
  /** Translate library paths for the agent (identity unless a Windows agent under WSL). */
  toPath?: (p: string) => string;
}

/**
 * The library's vectors for ranking a prompt, or undefined to rank by keywords alone. A new process on Windows does
 * without: on one laptop the model's first use took it 8 to 30 s (D31). The server loads the model once, at its start,
 * and never waits for it here: when that failed, or there was no key or index then, it loads for the prompts that follow.
 */
export async function promptEmbeddings(by: PromptOptions['by']): Promise<EmbeddingStore | undefined> {
  if (by === 'process' && process.platform === 'win32') return undefined;
  const store = await cachedEmbeddings(paths.embeddings());
  if (!store || by === 'process' || modelState() === 'ready') return store;
  void warmEmbeddings(paths.embeddings());
  return undefined;
}

/** The hook's JSON output for a prompt, or undefined to add nothing. */
export async function answerPrompt(input: HookInput, run: HookRun, { host, by, lexical, toPath }: PromptOptions): Promise<string | undefined> {
  // A process's clock starts with it, so its start-up counts as time the prompt waited.
  const started = by === 'process' ? 0 : performance.now();
  const prompt = routableText(input.prompt ?? '');
  if (!prompt) return undefined;
  // The command has the prompt too and answers it at once. Claimed here, it would wait for the model.
  if (by === 'server' && modelState() === 'loading') return undefined;
  const claimed = claimPrompt(input, join(paths.sessions(), 'claims'));
  if (by === 'process' ? claimed === false : !claimed) return undefined;
  const stateDir = join(paths.sessions(), 'hook');
  const loaded = loadConfig();
  const config: Config = lexical ? { ...loaded, router: 'lexical' } : loaded;
  const { trial } = config;
  const shadow = trial === 'shadow';
  let routed: Routed | undefined;
  if (trial !== 'off' && !isFollowUp(prompt)) {
    run.journal = (result) => {
      run.journal = undefined;
      recordDecision(input, host, trial, result, performance.now() - started, by === 'server');
    };
  }
  const apiKey = config.router === 'jev' ? resolveApiKey(config) : undefined;
  // No retries and a short timeout: Jev's two steps must fit well inside the deadline.
  const jev = apiKey ? jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: config.jev.model, timeoutMs: 8_000, retries: 0, onUsage: jevUsageJournal(config.jev.inputPricePerMTok, 'hook') }) : undefined;
  // route() turns every Jev failure into a keyword fallback; this one lasts until the user acts, so it is noted here.
  let modelRejected = false;
  const client: SystemOneClient | undefined = jev && {
    ask: (...args) => jev.ask(...args).catch((err: unknown) => {
      modelRejected ||= err instanceof UnknownModelError;
      throw err;
    }),
  };
  let context: string | undefined;
  // Follow-ups add no context, so skip the library and embedding startup cost.
  if (!isFollowUp(prompt)) {
    const library = scanLibrary(paths.library(), { cache: true });
    // Embeddings and repository signals only rank skills route() may pick by itself. Without one, skip
    // loading the embedding package and running git; a manual skill can still be named.
    const ranked = library.some((c) => c.kind === 'skill' && !c.disableModelInvocation);
    const embeddings = ranked && client && config.embeddings ? await promptEmbeddings(by) : undefined;
    // As late as possible, in case the folder comes or goes meanwhile. Not skipped: process.cwd() throws if it is gone.
    // A host that shows the server's tool to the agent lets it pick the folder: not one on another machine, which
    // Windows can sign in to on contact. The share the session is on stays fine.
    const reachable = by === 'process' || (input.cwd && !leadsToNetwork(input.cwd, process.cwd()));
    const cwd = input.cwd && reachable && existsSync(input.cwd) ? input.cwd : process.cwd();
    context = await promptContext(input, {
      host,
      library,
      config,
      client,
      embeddings,
      repo: ranked ? repoSignals(cwd) : undefined,
      // Shadow remembers what live would have added, so that it decides as live would. Apart from live's own
      // state, because the session got none of it.
      stateDir: shadow ? join(paths.sessions(), 'hook-shadow') : stateDir,
      signal: run.signal,
      onRouted: (r) => { routed = r; },
      ...(toPath ? { toPath } : {}),
    });
  }
  // After promptContext, so a throw there cannot use up the once-per-session marker unseen.
  const warning = modelRejected ? unknownModelWarning(input, stateDir) : noKeyWarning(input, { config, client, stateDir });
  // Shadow adds nothing for the agent. The warning goes to the user only, and without it a trial could record
  // nothing but keyword fallbacks unnoticed.
  const answer = shadow ? undefined : context;
  if (routed) run.journal?.(routed);
  return answer || warning ? hookOutput(answer, warning) : undefined;
}

/** At server start: load the model the first prompt would wait for, but only if answerPrompt() will use it. Without a key or an index it must not be downloaded. */
export async function warmPromptHook(library: Capability[], config: Config): Promise<void> {
  try {
    if (!config.embeddings || config.router !== 'jev' || !library.some((c) => c.kind === 'skill' && canAutoInvoke(c)) || !resolveApiKey(config)) return;
    if (await cachedEmbeddings(paths.embeddings())) await warmEmbeddings(paths.embeddings());
  } catch {
    // An unreadable key file: the prompt itself reports it.
  }
}
