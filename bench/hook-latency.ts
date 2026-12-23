/**
 * npx tsx bench/hook-latency.ts [--limit 10]
 * Uses LOADOUT_HOME's library/config and dev requests only. Missing key means
 * fake Jev, including replayed answers in the CLI subprocess (no Jev traffic).
 * Prompts omit session_id so repeat measurements neither reuse nor write state.
 *
 * npx tsx bench/hook-latency.ts --offline [--baseline <dist folder>] [--trials 20]  (Node 22.15+)
 * Times the compiled hook's own steps in the child, on synthetic libraries in a temporary
 * home: no key, network, real prompt or model download. With --baseline, trials of that
 * build and dist/ alternate, and both must print the same bytes.
 */
import { assertNoSecrets, persistJson, heldSecrets, benchmarkFailure } from './redact.js';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import module from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, withoutKey } from '../src/config.js';
import { cachedEmbeddings, capabilityText, EMBED_MODEL, EmbeddingStore } from '../src/embed.js';
import { hookOutput, promptContext } from '../src/hook.js';
import { jevClient, type Answer, type SystemOneClient, type SystemOneResponse } from '../src/jev.js';
import { scanLibrary } from '../src/library.js';
import { repoSignals } from '../src/repo.js';
import { NONE } from '../src/route.js';
import { systemError } from '../src/system-error.js';
import type { Capability } from '../src/types.js';
import { DATA, isEntry, readJsonl, RESULTS, rng, splitOf } from './lib.js';

export function percentile(samples: number[], p: number): number {
  return [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1]!;
}

export function fakeClient(): SystemOneClient {
  return {
    async ask(_state, questions) {
      const answers: Record<string, Answer> = {};
      for (const [id, q] of Object.entries(questions)) {
        if (q.type === 'choice') {
          const keys = Object.keys(q.criteria);
          const choice = id === 'model_tier' ? 'medium' : keys.find((k) => k !== NONE)!;
          answers[id] = { type: 'choice', choice, confidence: 1, probabilities: Object.fromEntries(keys.map((k) => [k, k === choice ? 1 : 0])) };
        } else if (q.type === 'score') {
          answers[id] = { type: 'score', score: 3, confidence: 1, probabilities: { '0': 0.01, '3': 0.99 } };
        } else {
          answers[id] = { type: 'noul', noul: id === 'general_enough' ? 0.01 : 0.99 };
        }
      }
      return { model: 'jev-fake', answers, usage: { input_tokens: 0, output_tokens: 0 } };
    },
  };
}

/** Replay only our Jev answers: the standalone CLI still validates and routes them. */
export function replayPreload(replies: SystemOneResponse[], endpoint: string): string {
  const code = `
    const replies = JSON.parse(${JSON.stringify(JSON.stringify(replies))});
    globalThis.fetch = async (url) => {
      if (String(url) !== ${JSON.stringify(endpoint)}) throw new Error('offline benchmark blocks network');
      if (!replies.length) throw new Error('fake Jev replies exhausted');
      return Response.json(replies.shift());
    };
  `;
  return code;
}

/** Steps the child reports. The indented ones are inside the step above them. */
const CHILD_STEPS = ['node start', 'imports', 'loadConfig', 'scanLibrary', 'cachedEmbeddings', '  transformers import', 'repoSignals',
  'promptContext', '  query embedding', '  Jev wide', '  Jev close', 'output', 'other', 'process start and exit'] as const;
type ChildStep = typeof CHILD_STEPS[number];

/**
 * Time the compiled CLI from outside: module hooks wrap the exports `runHook` calls, so
 * production code carries no timers. Runs after replayPreload, whose fetch answers at once.
 * `dist` is the build's folder URL, ending in a slash.
 */
function timingPreload(out: string, dist: string): string {
  return `
    import { registerHooks } from 'node:module';
    import { writeFileSync } from 'node:fs';
    const boot = performance.now();
    const ms = {};
    const add = (step, start) => { ms[step] = (ms[step] ?? 0) + performance.now() - start; };
    const timed = (step, fn) => function (...args) {
      const start = performance.now();
      let result;
      try { result = fn.apply(this, args); } catch (err) { add(step, start); throw err; }
      if (typeof result?.then !== 'function') { add(step, start); return result; }
      return result.finally(() => add(step, start));
    };
    let requested;
    globalThis.hookLatency = { timed, imported: () => add('  transformers import', requested) };
    const wrap = (name) => 'export const ' + name + ' = hookLatency.timed(' + JSON.stringify(name) + ', real.' + name + ');';
    const TRANSFORMERS = '@huggingface/transformers';
    const wrappers = {
      'config.js': wrap('loadConfig'), 'library.js': wrap('scanLibrary'), 'repo.js': wrap('repoSignals'), 'hook.js': wrap('promptContext'),
      'embed.js': wrap('cachedEmbeddings') + "const store = real.EmbeddingStore.prototype; store.query = hookLatency.timed('  query embedding', store.query);",
      'jev.js': "export const jevClient = (o) => { const client = real.jevClient(o); let n = 0; return { ask: (...a) => hookLatency.timed(n++ ? '  Jev close' : '  Jev wide', client.ask)(...a) }; };",
    };
    registerHooks({
      resolve(specifier, context, next) {
        const found = next(specifier, context);
        if (context.parentURL?.endsWith('?timed')) return found;
        if (specifier === TRANSFORMERS) { requested ??= performance.now(); return { ...found, url: found.url + '?timed' }; }
        const file = found.url.startsWith(${JSON.stringify(dist)}) ? found.url.slice(${dist.length}) : '';
        return Object.hasOwn(wrappers, file) ? { ...found, url: found.url + '?timed' } : found;
      },
      load(url, context, next) {
        if (!url.endsWith('?timed')) return next(url, context);
        const original = url.slice(0, -'?timed'.length);
        const wrapper = wrappers[original.slice(${dist.length})];
        const source = wrapper
          ? 'import * as real from ' + JSON.stringify(original) + '; export * from ' + JSON.stringify(original) + ';' + wrapper
          : 'export * from ' + JSON.stringify(TRANSFORMERS) + '; hookLatency.imported();';
        return { format: 'module', source, shortCircuit: true };
      },
    });
    // runHook's first act is its 20 s deadline timer: the end of the static imports.
    let started;
    const setTimeoutReal = globalThis.setTimeout;
    globalThis.setTimeout = (...args) => { globalThis.setTimeout = setTimeoutReal; started = performance.now(); return setTimeoutReal(...args); };
    console.log = timed('output', console.log);
    process.on('exit', () => {
      const end = performance.now();
      const top = Object.entries(ms).reduce((sum, [step, value]) => step.startsWith(' ') ? sum : sum + value, 0);
      writeFileSync(${JSON.stringify(out)}, JSON.stringify({ lifetime: end, ms: { 'node start': boot, imports: started - boot, ...ms, other: end - started - top } }));
    });
  `;
}

const WORDS = `account audit backup billing browser cache calendar catalog checkout cluster color contract coverage dashboard database deploy diagram document email export
  form graph health image import inventory invoice layout ledger locale login mailer metrics migration mobile notebook page parser payment pipeline policy profile
  queue report review router schedule schema search server session slide spreadsheet storage survey table template terminal test theme ticket token video webhook widget`.split(/\s+/);

/** `count` made-up skills, about as long as real ones, the same for every run of a seed. */
export function syntheticLibrary(home: string, count: number, manual: boolean): string[] {
  const random = rng(count);
  const words = (n: number) => Array.from({ length: n }, () => WORDS[Math.floor(random() * WORDS.length)]!).join(' ');
  mkdirSync(join(home, 'library', 'skills'), { recursive: true });
  return Array.from({ length: count }, (_, i) => {
    const name = `synthetic-${words(1)}-${i}`;
    const dir = join(home, 'library', 'skills', name);
    mkdirSync(dir);
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${words(24)}\n${manual ? 'disable-model-invocation: true\n' : ''}---\n${words(400)}\n`);
    return name;
  });
}

/**
 * Random unit vectors in embed.ts's cache format. With a prompt's vector cached, the hook ranks by
 * embeddings without loading a model, so the load and the inference are not measured.
 */
export async function syntheticEmbeddings(dir: string, library: Capability[], prompts: string[]): Promise<void> {
  const DIM = 384;
  const random = rng(DIM);
  const texts = [...library.map(capabilityText), ...prompts.map((p) => `Represent this sentence for searching relevant passages: ${p}`)];
  const keys = texts.map((text) => createHash('sha1').update(`${EMBED_MODEL}\n${text}`).digest('hex'));
  const vectors = new Float32Array(keys.length * DIM);
  for (let i = 0; i < keys.length; i++) {
    const v = Float32Array.from({ length: DIM }, () => random() - 0.5);
    const norm = Math.hypot(...v);
    vectors.set(v.map((x) => x / norm), i * DIM);
  }
  const header = Buffer.from(JSON.stringify({ model: EMBED_MODEL, dim: DIM, keys }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'embeddings.bin'), Buffer.concat([length, header, Buffer.from(vectors.buffer)]));
  const store = new EmbeddingStore(dir);
  if (!library.every((c) => store.vector(c))) throw new OfflineError('synthetic vectors no longer match embed.ts');
  // A prompt that misses the cache would load the model; the caller blocks fetch, so that fails here.
  for (const prompt of prompts) await store.query(prompt);
}

interface Scenario {
  name: string;
  home: string;
  prompt: string;
  embeddings: boolean;
  /** Delete the scan cache before each run. */
  cold?: boolean;
}

/** Fixed text, safe to print. Any other error offline may quote an argument, a path or a pasted key. */
class OfflineError extends Error {}

/** The library size of the earlier D11 runs. */
const LARGE = 1262;

/** Interleaved fresh-process runs of one or two builds; see the header. */
async function offline(args: string[]): Promise<void> {
  // Before anything can fail: no path below may reach the user's config or key.
  const temp = mkdtempSync(join(tmpdir(), 'loadout-hook-latency-'));
  process.env.LOADOUT_HOME = temp;
  for (const name of ['TYPESAFE_API_KEY', 'TYPESAFE_BASE_URL', 'LOADOUT_BENCH_JEV_USAGE']) delete process.env[name];
  globalThis.fetch = async () => { throw new Error('offline benchmark blocks network'); };
  try {
    let values: { baseline?: string; trials: string };
    try {
      ({ values } = parseArgs({ args, options: { offline: { type: 'boolean' }, baseline: { type: 'string' }, trials: { type: 'string', default: '20' } } }));
    } catch {
      throw new OfflineError('usage: hook-latency.ts --offline [--baseline <dist folder>] [--trials <n>]');
    }
    const trials = Number(values.trials);
    if (!Number.isInteger(trials) || trials < 1) throw new OfflineError('--trials must be a positive integer');
    if (!('registerHooks' in module)) throw new OfflineError('--offline needs Node 22.15 or later');
    const root = join(import.meta.dirname, '..');
    const arms = [...(values.baseline ? [{ arm: 'baseline', dist: resolve(values.baseline) }] : []), { arm: 'dist', dist: join(root, 'dist') }];
    const builds = arms.map(({ arm, dist }) => {
      try {
        return { arm, cliSha256: createHash('sha256').update(readFileSync(join(dist, 'cli.js'))).digest('hex') };
      } catch {
        throw new OfflineError('build missing: each folder needs cli.js');
      }
    });
    const request = 'Write an integration test for the checkout page and fix the payment errors it finds.';
    const home = (name: string, count: number, manual = false) => ({ home: join(temp, name), names: syntheticLibrary(join(temp, name), count, manual) });
    const large = home('large', LARGE), small = home('small', 100), manual = home('manual', 100, true), empty = home('empty', 0);
    const named = (l: { names: string[] }) => `/${l.names[7]} ${request}`;
    const scenarios: Scenario[] = [
      { name: 'follow-up', home: large.home, prompt: 'yes', embeddings: true },
      { name: 'blank prompt', home: large.home, prompt: ' ', embeddings: true },
      { name: 'empty library', home: empty.home, prompt: request, embeddings: true },
      { name: 'manual-only library', home: manual.home, prompt: request, embeddings: true },
      { name: 'manual skill by command', home: manual.home, prompt: named(manual), embeddings: true },
      { name: 'named skill', home: large.home, prompt: named(large), embeddings: true },
      { name: 'normal, 100 skills', home: small.home, prompt: request, embeddings: true },
      { name: `normal, ${LARGE} skills`, home: large.home, prompt: request, embeddings: true },
      { name: `normal, ${LARGE} skills, cold scan`, home: large.home, prompt: request, embeddings: true, cold: true },
      { name: `normal, ${LARGE} skills, keywords only`, home: large.home, prompt: request, embeddings: false },
    ];
    // The scan does not cache manifests changed in the last 2 s.
    await new Promise((done) => setTimeout(done, 2_100));
    for (const l of [large, small, manual]) {
      process.env.LOADOUT_HOME = l.home;
      await syntheticEmbeddings(paths.embeddings(), scanLibrary(paths.library(), { cache: true }), [request, named(l)]);
    }

    const session = 'hook-latency';
    const state = () => {
      const dir = join(paths.sessions(), 'hook');
      return existsSync(dir) ? readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8').replace(/,"updatedAt":"[^"]*"/, '')).join() : '';
    };
    const prepare = (s: Scenario) => {
      process.env.LOADOUT_HOME = s.home;
      writeFileSync(paths.config(), JSON.stringify({ embeddings: s.embeddings }));
      rmSync(paths.sessions(), { recursive: true, force: true });
      if (s.cold) rmSync(join(paths.index(), 'library-scan.json'), { force: true });
    };
    // This source, in process, sets what every child must print and remember.
    const expected = new Map<Scenario, { stdout: string; state: string; preload: string }>();
    for (const [i, s] of scenarios.entries()) {
      prepare(s);
      const replies: SystemOneResponse[] = [];
      const fake = fakeClient();
      const context = await promptContext({ prompt: s.prompt, cwd: root, session_id: session }, {
        config: loadConfig(), library: scanLibrary(paths.library(), { cache: true }), repo: repoSignals(root), stateDir: join(paths.sessions(), 'hook'),
        embeddings: s.embeddings ? await cachedEmbeddings(paths.embeddings()) : undefined,
        client: { ask: async (state, questions) => { const reply = await fake.ask(state, questions); replies.push(reply); return reply; } },
      });
      const preload = join(temp, `replay-${i}.mjs`);
      writeFileSync(preload, replayPreload(replies, `${DEFAULT_CONFIG.jev.baseUrl}/v1/systemone`));
      expected.set(s, { stdout: context ? `${hookOutput(context)}\n` : '', state: state(), preload });
    }

    const rows: { scenario: string; arm: string; trial: number; ms: number; steps?: Partial<Record<ChildStep, number>> }[] = [];
    const sample = (s: Scenario, { arm, dist }: (typeof arms)[number], trial: number, timed: boolean) => {
      prepare(s);
      const want = expected.get(s)!;
      const timing = join(temp, 'timing.mjs'), out = join(temp, 'timing.json');
      if (timed) writeFileSync(timing, timingPreload(out, pathToFileURL(dist).href + '/'));
      const imports = [want.preload, ...(timed ? [timing] : [])].flatMap((file) => ['--import', pathToFileURL(file).href]);
      const start = performance.now();
      const child = spawnSync(process.execPath, [...imports, join(dist, 'cli.js'), 'hook', 'claude'], {
        cwd: root, input: JSON.stringify({ prompt: s.prompt, cwd: root, session_id: session }), encoding: 'utf8', timeout: 30_000,
        env: { ...withoutKey(), TYPESAFE_API_KEY: 'hook-latency-fake' },
      });
      const wall = performance.now() - start;
      if (child.error || child.status !== 0 || child.stderr || child.stdout !== want.stdout || state() !== want.state) throw new OfflineError(`${arm}: hook output, diagnostics or session state differ from this source (${s.name})`);
      if (trial === 0) return; // Warm-up: the first runs also fill the file cache.
      if (!timed) return void rows.push({ scenario: s.name, arm, trial, ms: wall });
      const { lifetime, ms } = JSON.parse(readFileSync(out, 'utf8')) as { lifetime: number; ms: Partial<Record<ChildStep, number>> };
      rows.push({ scenario: s.name, arm, trial, ms: wall, steps: { ...ms, 'process start and exit': wall - lifetime } });
    };
    for (let trial = 0; trial <= trials; trial++) {
      const order = trial % 2 ? arms : [...arms].reverse();
      for (const s of scenarios) for (const timed of [false, true]) for (const arm of order) sample(s, arm, trial, timed);
    }

    const cell = (samples: number[], p: number) => (samples.length ? percentile(samples, p).toFixed(1) : '-').padStart(8);
    for (const s of scenarios) {
      console.log(`\n${s.name}`);
      for (const { arm } of arms) {
        const plain = rows.filter((r) => r.scenario === s.name && r.arm === arm && !r.steps).map((r) => r.ms);
        console.log(`  ${arm.padEnd(26)}p50 ${cell(plain, 0.5)}  p95 ${cell(plain, 0.95)}`);
      }
      for (const step of CHILD_STEPS) {
        const p50 = arms.map(({ arm }) => cell(rows.flatMap((r) => (r.scenario === s.name && r.arm === arm && r.steps?.[step] !== undefined ? [r.steps[step]] : [])), 0.5));
        console.log(`    ${step.padEnd(24)}    ${p50.join('  ')}`);
      }
    }
    const dir = join(RESULTS, `${new Date().toISOString().replace(/[:.]/g, '-')}-hook-latency-offline`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'latency.json'), persistJson({ mode: 'offline fake Jev', node: process.version, platform: process.platform, trials, skills: LARGE, builds, rows }, heldSecrets(undefined)) + '\n');
    assertNoSecrets(dir, heldSecrets(undefined));
    console.log(`\nRaw samples: ${join(dir, 'latency.json')}`);
  } finally {
    // Windows can hold a child's files open for a moment after it exits. Not rm's own maxRetries: it
    // applies again at every folder level, which takes hours for a locked skill file.
    for (let attempt = 1; ; attempt++) {
      try {
        await rm(temp, { recursive: true, force: true });
        break;
      } catch (error) {
        if (attempt === 6) throw error;
        await new Promise((done) => setTimeout(done, 500));
      }
    }
  }
}

if (isEntry(import.meta.url)) {
  // Any spelling, --offline=x too: a rejected one must also fail inside the isolation.
  if (process.argv.some((arg) => /^--offline(=|$)/.test(arg))) {
    // Out here so that creating and removing the temporary home are covered too.
    await offline(process.argv.slice(2)).catch((error: unknown) => {
      console.error(error instanceof OfflineError ? error.message : `offline benchmark failed: ${systemError(error)}`);
      process.exitCode = 1;
    });
  }
  else try {
  const { values } = parseArgs({ options: { limit: { type: 'string', default: '10' } } });
  const limit = Number(values.limit);
  const dev = readJsonl<{ id: string; request: string }>(join(DATA, 'requests.jsonl')).filter((r) => splitOf(r.id) === 'dev');
  if (!Number.isInteger(limit) || limit < 1 || limit > dev.length) throw new Error(`--limit must be an integer in 1..${dev.length}`);
  const requests = dev.slice(0, limit);
  const config = loadConfig();
  if (config.router !== 'jev') throw new Error('latency measurement needs router "jev" to exercise both requests');
  const apiKey = resolveApiKey(config);
  const secrets = heldSecrets(apiKey);
  const mode = apiKey ? 'real Jev' : 'fake client (no key; subprocess replays fake answers)';
  console.log(`Expected Jev cost: 2 requests/prompt, about $0.0011/decision (RESULTS v4).`);
  console.log(`Two passes (in-process + subprocess): up to ${4 * limit} requests, ~$${(0.0022 * limit).toFixed(4)} real; fake $0.`);
  console.log(`Mode: ${mode}; ${limit} dev prompts.`);

  const root = join(import.meta.dirname, '..');
  const cli = join(root, 'dist', 'cli.js');
  if (!existsSync(cli)) throw new Error('run npm run build first');

  const steps = ['config load', 'scanLibrary', 'cachedEmbeddings', 'Jev wide', 'Jev close', 'promptContext total', 'CLI wall clock'] as const;
  type Step = typeof steps[number];
  const rows: { id: string; ms: Partial<Record<Step, number>> }[] = [];
  const dir = join(RESULTS, `${new Date().toISOString().replace(/[:.]/g, '-')}-hook-latency`);
  mkdirSync(dir, { recursive: true });
  const client = apiKey ? jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: config.jev.model, timeoutMs: 8_000, retries: 0 }) : fakeClient();
  const endpoint = `${jevBaseUrl(config).replace(/\/$/, '')}/v1/systemone`;
  for (const request of requests) {
    const ms: Partial<Record<Step, number>> = {};
    const time = async <T>(step: Step, run: () => T | Promise<T>): Promise<T> => {
      const start = performance.now();
      try { return await run(); }
      finally { ms[step] = performance.now() - start; }
    };
    const current = await time('config load', loadConfig);
    const library = await time('scanLibrary', () => scanLibrary(paths.library(), { cache: true }));
    if (!library.some((c) => c.kind === 'skill') || !current.maxCandidates || !current.shortlist) throw new Error('needs a nonempty skill library and nonzero candidate/shortlist limits');
    const embeddings = current.embeddings ? await time('cachedEmbeddings', () => cachedEmbeddings(paths.embeddings())) : undefined;
    const replies: SystemOneResponse[] = [];
    const timed: SystemOneClient = {
      async ask(state, questions) {
        const reply = await time(replies.length === 0 ? 'Jev wide' : 'Jev close', () => client.ask(state, questions));
        replies.push(reply);
        return reply;
      },
    };
    const input = { prompt: request.request, cwd: root };
    const context = await time('promptContext total', () => promptContext(input, {
      config: current, library, embeddings, client: timed,
      repo: repoSignals(root), stateDir: join(paths.sessions(), 'hook'),
    }));
    if (replies.length !== 2) throw new Error('hook did not complete both Jev requests; no latency summary written');
    // A file avoids Windows' command-line limit when the wide answer has many keys.
    const preload = join(dir, 'fake-preload.mjs');
    if (!apiKey) writeFileSync(preload, replayPreload(replies, endpoint));
    const args = [...(!apiKey ? ['--import', pathToFileURL(preload).href] : []), cli, 'hook', 'claude'];
    const child = await time('CLI wall clock', () => spawnSync(process.execPath, args, {
      cwd: root, input: JSON.stringify(input), encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, ...(!apiKey ? { TYPESAFE_API_KEY: 'hook-latency-fake' } : {}) },
    })).finally(() => { if (!apiKey) unlinkSync(preload); });
    // Hooks exit 0 even on failure; stderr must be checked before counting a sample.
    if (child.error || child.status !== 0 || child.stderr.trim()) throw new Error('CLI hook failed or reported a diagnostic; no latency summary written');
    if (!apiKey && child.stdout.trim() !== (context ? hookOutput(context) : '')) throw new Error('fake subprocess context differs from the in-process hook');
    rows.push({ id: request.id, ms });
  }

  console.log('Step (ms)                 p50       p95');
  for (const step of steps) {
    const samples = rows.flatMap((r) => r.ms[step] === undefined ? [] : [r.ms[step]!]);
    console.log(samples.length ? `${step.padEnd(24)} ${percentile(samples, 0.5).toFixed(2).padStart(8)} ${percentile(samples, 0.95).toFixed(2).padStart(9)}` : `${step.padEnd(24)} skipped (disabled)`);
  }
  writeFileSync(join(dir, 'latency.json'), persistJson({ mode, node: process.version, limit, rows }, secrets) + '\n');
  assertNoSecrets(dir, secrets);
  console.log(`Raw samples: ${join(dir, 'latency.json')}`);
  } catch (error) { benchmarkFailure(error); }
}
