/**
 * C5: the test on new requests, step by step in METHOD.md's order. Run from the repository root.
 *   generate <round> [--lanes 2]   Codex writes the requests, shown nothing of the library -> raw/*.json. Uses its quota
 *   select                         raw/*.json and C27's labelled requests that were never routed -> labels/; near-duplicates to removed.jsonl
 *   sample                         the labels -> routed.jsonl, or says that another round is needed, or that the study stops
 *   route                          paid (Jev): each request with today's 200 candidates and with the whole library -> answers.jsonl. Again if it says some are left
 *   union                          what any arm shows, one list per request -> ratings/decisions.jsonl
 *   score                          the marks, and what METHOD.md calls "for information"
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from '../../../src/config.js';
import { libraryEmbeddings, type EmbeddingStore } from '../../../src/embed.js';
import { jevClient, type SystemOneClient, type SystemOneResponse } from '../../../src/jev.js';
import { scanLibrary, skillExcerpt } from '../../../src/library.js';
import { route } from '../../../src/route.js';
import type { Capability } from '../../../src/types.js';
import { catalogHash, DATA, isEntry, pool, readJsonl, RESULTS } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson, redact } from '../../redact.js';
import { pair, policyOf, readLabels, score, shown, totals, type Outcome } from '../../score.js';
import { jevUsage, spending } from '../../spend.js';
import { sweepRow, type SweepRequest, type SweepRow } from '../../sweep.js';
import { CANDIDATES, isEveryday, jobs, LEAST, NEEDED, NONE_LIMIT, passes, ROUNDS, sample } from './plan.js';

const HERE = import.meta.dirname, C23 = join(RESULTS, '2026-12-26-c23-confirm'), C27 = join(RESULTS, '2026-12-27-c27-confirm'), CAP_USD = 1.3;
/** Then Jev is down: stop before every request has used its second try. */
const FAILURES_IN_A_ROW = 5;
/** What is compared: the stored answers of one run under one policy. The first two decide. */
const ARMS = [
  { name: 'today', run: 'today', policy: '{}' },
  { name: `whole library, limit ${NONE_LIMIT}`, run: 'whole', policy: JSON.stringify({ noneLimit: NONE_LIMIT }) },
  { name: 'whole library, no limit', run: 'whole', policy: '{}' },
  { name: `today, limit ${NONE_LIMIT}`, run: 'today', policy: JSON.stringify({ noneLimit: NONE_LIMIT }) },
] as const;
const sha = (s: string) => createHash('sha256').update(`c5:${s}`).digest('hex');
const byHash = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
const read = <T>(...path: string[]) => readJsonl<T>(join(HERE, ...path));
const write = (file: string, rows: object[]) => { mkdirSync(join(HERE, file, '..'), { recursive: true }); writeFileSync(join(HERE, file), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); console.log(`${file}: ${rows.length}`); };
/** A row the judge can read: nothing in it says where a skill came from. */
const plain = (r: { id: string; category: string; request: string }, keys: string[] = []) => ({ id: r.id, category: r.category, request: r.request, tier: 'medium', loaded: keys.sort().map((key) => ({ key, fit: 0 })), offered: [], shortlist: [], costUsd: 0, ms: 0 });

async function generate(round: number, lanes: number) {
  if (!ROUNDS[round - 1]) throw new Error(`rounds are 1 to ${ROUNDS.length}`);
  const { codex, EVERYDAY, SEEDS } = await import('../2026-12-26-c23-confirm/generate.js');
  const raw = join(HERE, 'raw'), schema = { type: 'object', properties: { requests: { type: 'array', items: { type: 'string' } } }, required: ['requests'], additionalProperties: false };
  mkdirSync(raw, { recursive: true });
  const secrets = heldSecrets(resolveApiKey(loadConfig()));
  const todo = jobs(round).filter((j) => !existsSync(join(raw, `${j.file}.json`)));
  // One lane per category, so a later call for it sees what the earlier ones wrote.
  await pool([...new Set(todo.map((j) => `${j.kind} ${j.name}`))], lanes, async (key) => {
    for (const job of todo.filter((j) => `${j.kind} ${j.name}` === key)) {
      const stem = (file: string) => file.replace(/^\d+-|-\d+(\.json)?$/g, '');
      const earlier = readdirSync(raw).filter((f) => stem(f) === stem(job.file)).flatMap((f) => JSON.parse(readFileSync(join(raw, f), 'utf8')) as string[]);
      const what = job.kind === 'everyday' ? `${EVERYDAY}\n\nWrite ${job.ids.length} messages. Theme: ${job.about}.` : `${SEEDS}\n\nCategory: ${job.name}\nArea: ${job.about}\nGenerate exactly ${job.ids.length} distinct requests.`;
      const { requests } = await codex(earlier.length ? `${what}\n\nThese exist already. Write about other situations:\n${earlier.map((r) => `- ${r}`).join('\n')}` : what, schema) as { requests: string[] };
      if (!requests.length || requests.some((r) => !r.trim())) throw new Error(`${job.file}: ${requests.length} requests, or an empty one`);
      // `select` removes a request with something redacted in it.
      writeFileSync(join(raw, `${job.file}.json`), JSON.stringify(requests.slice(0, job.ids.length).map((r) => redact(r, secrets)), null, 1) + '\n');
      console.log(`${job.file}: ${requests.length} of ${job.ids.length}`);
    }
  });
}

const notRouted = () => { if (existsSync(join(HERE, 'setup.json'))) throw new Error('routing has begun: the sample is fixed'); };
/** Refuses a round that Codex did not finish: which requests are in the sample would depend on where it stopped. */
function roundsWritten(): number {
  const written = ROUNDS.map((_, i) => jobs(i + 1).filter((job) => existsSync(join(HERE, 'raw', `${job.file}.json`))).length), rounds = written.filter(Boolean).length;
  if (!rounds || written.some((n, i) => n !== (i < rounds ? jobs(i + 1).length : 0))) throw new Error(`calls stored per round: ${written.join(', ')} of ${ROUNDS.map((_, i) => jobs(i + 1).length).join(', ')}. Run generate again`);
  return rounds;
}

async function select() {
  notRouted();
  const rounds = roundsWritten();
  const { embedder, nearest } = await import('../2026-12-26-c23-confirm/similar.js');
  const embed = await embedder(), old = [], secrets = heldSecrets(resolveApiKey(loadConfig()));
  // Everything earlier studies routed, and all that C27 kept.
  for (const [i, r] of readJsonl<{ request: string }>(join(DATA, 'seeds.jsonl')).entries()) old.push(await embed(`v4-${i + 1}`, r.request));
  const earlier: [string, string][] = [['', join(DATA, 'seeds-c1.jsonl')], ['v4x-', join(DATA, 'requests.jsonl')], ['c1x-', join(DATA, 'requests-c1.jsonl')], ['', join(DATA, 'tasks.jsonl')], ['e25-', join(RESULTS, '2026-12-24-e25-evaluation', 'everyday.jsonl')],
    ['', join(C23, 'seeds.jsonl')], ['c23x-', join(C23, 'full.jsonl')], ['', join(C27, 'labels', 'decisions.jsonl')]];
  for (const [prefix, file] of earlier) for (const r of readJsonl<{ id: string; request?: string; task?: string }>(file)) old.push(await embed(`${prefix}${r.id}`, (r.request ?? r.task)!));
  const routed = new Set(readJsonl<{ id: string }>(join(C27, 'routed.jsonl')).map((r) => r.id)), unused = <T extends { id: string }>(file: string) => readJsonl<T>(join(C27, 'labels', file)).filter((r) => !routed.has(r.id));
  const rows: object[] = unused('decisions.jsonl'), kept: typeof old = [], removed: object[] = [];
  let written = 0;
  for (let round = 1; round <= rounds; round++) for (const job of jobs(round)) {
    for (const [i, text] of (JSON.parse(readFileSync(join(HERE, 'raw', `${job.file}.json`), 'utf8')) as string[]).entries()) {
      written++;
      // The routed rows are stored redacted, and scores need the text that was labelled.
      if (text.includes('<credential>') || redact(text, secrets) !== text) { removed.push({ id: job.ids[i]!, reason: 'holds a key-like string' }); continue; }
      const item = await embed(job.ids[i]!, text.trim()), near = nearest(item, [...old, ...kept]);
      if (near.duplicate) { removed.push({ id: item.id, request: item.text, near: near.id, jaccard: +near.jaccard.toFixed(2), cosine: +near.cosine.toFixed(3) }); continue; }
      kept.push(item);
      rows.push(plain({ id: item.id, category: job.kind === 'everyday' ? `everyday: ${job.name}` : job.name, request: item.text }));
    }
  }
  console.log(`${written} written, ${removed.length} removed`);
  write('labels/decisions.jsonl', rows); write('removed.jsonl', removed);
  // C27's own labels, by the same judge and library. The judge only labels what has none.
  if (!existsSync(join(HERE, 'labels', 'judge-blind.jsonl'))) write('labels/judge-blind.jsonl', unused('judge-blind.jsonl'));
}

function draw() {
  notRouted();
  const labels = read<{ id: string; need: string; judge: { catalog: string } }>('labels', 'judge-blind.jsonl'), rows = read<SweepRow>('labels', 'decisions.jsonl');
  const need = new Map(labels.map((l) => [l.id, l.need])), without = rows.filter((r) => !need.has(r.id)).length;
  if (need.size !== labels.length || new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error('a request is there twice');
  if (without) throw new Error(`${without} requests have no label yet`);
  const needed = byHash(rows.filter((r) => need.get(r.id) !== 'none')), none = byHash(rows.filter((r) => need.get(r.id) === 'none')), rounds = roundsWritten();
  console.log(`${rows.length} labelled after ${rounds} rounds: ${needed.length} need a skill, ${none.length} do not`);
  const chosen = sample(needed, none, rounds === ROUNDS.length);
  if (chosen === 'another round') console.log(`fewer than ${NEEDED} need a skill: write round ${rounds + 1}`);
  else if (chosen === 'stop') console.log(`fewer than ${LEAST} need a skill after the last round: STOP and tell Erik`);
  else write('routed.jsonl', byHash(chosen).map(({ id, category, request }) => ({ id, category, request })));
}

type Run = keyof typeof CANDIDATES;
const RUNS = Object.keys(CANDIDATES) as Run[];
/** One line per request, so that a run that is stopped never leaves one arm's answer without the other's. */
type Answers = { id: string } & Record<Run, SweepRow>;
interface Failure { id: string; run: Run; why: string }
const stored = <T>(file: string) => (existsSync(file) ? readJsonl<T>(file) : []);
/** What was fixed before the first paid answer: the requests and their labels. */
const frozen = (dir: string) => Object.fromEntries(['routed.jsonl', 'labels/judge-blind.jsonl'].map((file) => [file, createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')]));

/** The answers of both arms, refused unless they are those of the whole frozen sample. */
export function answers(dir: string): Record<Run, SweepRow[]> {
  const setup = JSON.parse(readFileSync(join(dir, 'setup.json'), 'utf8')) as Record<string, unknown>;
  for (const [file, hash] of Object.entries(frozen(dir))) if (setup[file] !== hash) throw new Error(`${file} changed since the routing began`);
  const texts = new Map(readJsonl<SweepRequest>(join(dir, 'routed.jsonl')).map((r) => [r.id, r.request])), rows = readJsonl<Answers>(join(dir, 'answers.jsonl'));
  const bad = rows.filter((r) => RUNS.some((run) => r[run]?.id !== r.id || r[run].request !== texts.get(r.id) || !r[run].raw || r[run].warning)).map((r) => r.id);
  if (bad.length) throw new Error(`not two whole answers to the request that was drawn: ${bad.join(', ')}`);
  if (new Set(rows.map((r) => r.id)).size !== rows.length || rows.length !== texts.size) throw new Error(`${rows.length} lines of answers for ${texts.size} requests`);
  return { today: rows.map((r) => r.today), whole: rows.map((r) => r.whole) };
}

/** Both arms put the same first question, and often the same close one. Asked once, they are compared on the same answer. */
export function once(client: SystemOneClient): SystemOneClient {
  const asked = new Map<string, Promise<SystemOneResponse>>();
  return { ask: (state, questions, signal) => {
    const key = JSON.stringify([state, questions]);
    if (!asked.has(key)) asked.set(key, client.ask(state, questions, signal));
    return asked.get(key)!;
  } };
}

export interface Routing { dir: string; items: SweepRequest[]; library: Capability[]; config: Config; apiKey: string; embeddings?: EmbeddingStore; /** The version of loadout's own code. */ code: string; capUsd: number }
/** Fails while a request is left, so that no later step starts on an unfinished run. */
export async function routeAll({ dir, items, library, config, apiKey, embeddings, code, capUsd }: Routing): Promise<{ usd: number }> {
  for (const key of ['router', 'maxCandidates', 'shortlist', 'embeddings'] as const) if (config[key] !== DEFAULT_CONFIG[key]) throw new Error(`config.json changes ${key}; the study is about the default`);
  const setup = JSON.stringify({ catalog: catalogHash(library), skills: library.length, code, ...frozen(dir) }) + '\n', setupFile = join(dir, 'setup.json');
  if (existsSync(setupFile) && readFileSync(setupFile, 'utf8') !== setup) throw new Error('the library, the code of loadout, the sample or the labels changed since the first start (setup.json)');
  if (readJsonl<{ judge: { catalog: string } }>(join(dir, 'labels', 'judge-blind.jsonl')).some((l) => l.judge.catalog !== catalogHash(library))) throw new Error('the labels were made with another library');

  const answersFile = join(dir, 'answers.jsonl'), failuresFile = join(dir, 'failures.jsonl'), failures = stored<Failure>(failuresFile), done = new Set(stored<Answers>(answersFile).map((r) => r.id));
  const todo = items.filter((i) => !done.has(i.id)), failedTwice = () => { const id = failures.find((f, i) => failures.some((g, j) => j < i && g.id === f.id))?.id; if (id) throw new Error(`${id} failed twice (failures.jsonl): STOP and tell Erik`); };
  failedTwice();
  const go = (item: SweepRequest, run: Run, client: SystemOneClient) => route({
    task: item.request.trim(), repo: { name: 'project', files: [], dependencies: [], languages: {} }, library, config: { ...DEFAULT_CONFIG, maxCandidates: CANDIDATES[run] }, client, excerpt: skillExcerpt, embeddings,
  });
  // Free, and for all requests before the first is paid for: the arms may differ only in what is asked after the first request.
  for (const item of todo) {
    // route() would go on with keywords alone when this fails. The store keeps the vector, so it is not computed twice.
    await embeddings?.query(item.request.trim());
    const first = await Promise.all(RUNS.map(async (run) => { let asked = ''; await go(item, run, { ask: async (...question) => { asked ||= JSON.stringify(question.slice(0, 2)); throw new Error('not sent'); } }); return asked; }));
    if (!first[0] || first[0] !== first[1]) throw new Error(`${item.id}: the arms do not begin with the same request to Jev`);
  }
  writeFileSync(setupFile, setup);

  const spent = spending(join(dir, 'jev-calls.jsonl'), 'jev'), secrets = heldSecrets(apiKey), { model } = DEFAULT_CONFIG.jev;
  // The prompt hook's own limits, so that a failure here is one a user would have had.
  const jev = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model, timeoutMs: 8_000, retries: 0, onUsage: jevUsage(spent) });
  let other: string | undefined, inARow = 0, left = todo.length, why = 'some requests failed once';
  // Seen here, because a decision keeps only the version that gave the first of its answers.
  const seen: SystemOneClient = { ask: async (...args) => { const answer = await jev.ask(...args); if (answer.model !== model) other = answer.model; return answer; } };
  for (const item of todo) {
    if (spent.usd() >= capUsd) { why = 'stopped at the cap'; break; }
    if (inARow === FAILURES_IN_A_ROW) { why = `stopped after ${inARow} failures in a row`; break; }
    const client = once(seen), rows: Partial<Record<Run, SweepRow>> = {};
    let failure: Failure | undefined;
    for (const run of RUNS) {
      const d = await go(item, run, client);
      if (other) throw new Error(`asked for ${model}, answered by ${other}`);
      if (!d.raw || d.warning) { failure = { id: item.id, run, why: d.warning ?? 'no answer' }; break; }
      rows[run] = sweepRow(item, d);
    }
    if (failure) { failures.push(failure); appendFileSync(failuresFile, persistJson(failure, secrets) + '\n'); inARow++; }
    else { appendFileSync(answersFile, persistJson({ id: item.id, ...rows }, secrets) + '\n'); inARow = 0; left--; }
  }
  assertNoSecrets(dir, secrets);
  failedTwice();
  if (left) throw new Error(`not finished, ${why}: ${left} of ${items.length} requests left, about $${spent.usd().toFixed(4)} spent`);
  return { usd: spent.usd() };
}

async function paid() {
  const config = loadConfig(), apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('needs a TypeSafe key');
  const git = (...args: string[]) => execFileSync('git', ['-C', join(HERE, '..', '..', '..'), ...args], { encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--', 'src')) throw new Error('src/ has changes that are not committed');
  // Skills alone, as in the prompt hook.
  const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), embeddings = await libraryEmbeddings(library, paths.embeddings());
  if (!embeddings) throw new Error('the embedding model did not load, so the router would get other candidates');
  const { usd } = await routeAll({ dir: HERE, items: read<SweepRequest>('routed.jsonl'), library, config, apiKey, embeddings, code: git('rev-parse', 'HEAD:src'), capUsd: CAP_USD });
  console.log(`${library.length} skills: every request has both answers, about $${usd.toFixed(4)} spent`);
}

function union() {
  const rows = answers(HERE), raw = Object.fromEntries(RUNS.map((run) => [run, new Map(rows[run].map((r) => [r.id, r.raw!]))])) as Record<Run, Map<string, NonNullable<SweepRow['raw']>>>;
  write('ratings/decisions.jsonl', read<SweepRow>('routed.jsonl').map((r) => plain(r, [...new Set(ARMS.flatMap((arm) => shown(raw[arm.run].get(r.id)!, policyOf(arm.policy)).keys))])));
}

function report() {
  const labels = readLabels([join(HERE, 'labels'), join(HERE, 'ratings')], true), rows = answers(HERE);
  const outcomes = (arm: (typeof ARMS)[number], among: (r: SweepRow) => boolean = () => true, missing?: 'helpful' | 'misleading') => score(rows[arm.run].filter(among), labels, policyOf(arm.policy), missing);
  const length = (r: SweepRow) => r.request.split(/\s+/).length;
  const groups: [string, (r: SweepRow) => boolean][] = [['all', () => true], ['apps and web', (r) => /^(apps|web)$/.test(r.category)], ['documents', (r) => r.category === 'documents'], ['other categories', (r) => !/^(apps|web|documents|everyday: .*)$/.test(r.category)],
    ['everyday themes', (r) => isEveryday(r.id)], ['written for C5', (r) => r.id.startsWith('c5-')], ["C27's unused", (r) => !r.id.startsWith('c5-')], ['under 15 words', (r) => length(r) < 15], ['15 to 44 words', (r) => length(r) >= 15 && length(r) < 45], ['45 words or more', (r) => length(r) >= 45]];
  console.log('| Requests | Arm | Useful skill shown, needed | Useful skill loaded | Essential | Something shown, none needed | Skills shown: loaded + offered | Helpful / misleading / unrated | Prompts misled | Instructions injected (helpful) | Jev per prompt |\n|---|---|---|---:|---|---|---:|---|---:|---:|---:|');
  for (const [group, among] of groups) for (const arm of ARMS) {
    const t = totals(outcomes(arm, among)), tokens = t.tokens / (t.needed + t.none);
    console.log(`| ${group} | ${arm.name} | ${t.useful} of ${t.needed} | ${t.usefulLoaded} | ${t.essentialServed} of ${t.essential} | ${t.needless} of ${t.none} | ${t.shown}: ${t.loaded} + ${t.shown - t.loaded} | ${t.helpful} / ${t.misleading} / ${t.unrated} | ${t.misled} | ${t.injected} (${t.injectedHelpful}) | ${Math.round(tokens).toLocaleString('en')} tokens, $${((tokens * DEFAULT_CONFIG.jev.inputPricePerMTok) / 1e6).toFixed(5)} |`);
  }
  const helps = (o: Outcome) => o.ratings.includes('helpful'), shows = (o: Outcome) => o.ratings.length > 0, points = (x: number) => (100 * x).toFixed(1);
  console.log(`\n${ARMS[1].name}, against today:\n\n| Skills nobody rated count as | Useful | Needless | Essential gained / lost | Prompts misled | Passes |\n|---|---|---|---|---|---|`);
  for (const missing of ['misleading', 'helpful'] as const) {
    const [before, after] = [outcomes(ARMS[0], undefined, missing), outcomes(ARMS[1], undefined, missing)];
    const useful = pair(before, after, (o) => o.need !== 'none', helps), needless = pair(before, after, (o) => o.need === 'none', shows), essential = pair(before, after, (o) => o.need === 'essential', helps), misled = pair(before, after, () => true, (o) => o.ratings.includes('misleading'));
    const ok = [passes.useful(useful), passes.needless(needless), essential.gained >= essential.lost, misled.low <= 0];
    const cell = (p: typeof useful, passed: boolean) => `${p.gained} gained, ${p.lost} lost: ${points(p.diff)} points (${points(p.low)} to ${points(p.high)}), ${passed ? 'pass' : 'FAIL'}`;
    console.log(`| ${missing} | ${cell(useful, ok[0]!)} | ${cell(needless, ok[1]!)} | ${essential.gained} / ${essential.lost} ${ok[2] ? 'pass' : 'FAIL'} | ${cell(misled, ok[3]!)} | ${ok.every(Boolean) ? 'yes' : 'no'} |`);
  }
  // The first request of `whole` is answered from memory, so its time is that of the further ones alone.
  const at = (x: number[], q: number) => [...x].sort((a, b) => a - b)[Math.floor(q * (x.length - 1))]!, first = rows.today.map((r) => r.raw!.wide.ms), last = rows.whole.map((r, i) => Math.max(first[i]!, r.raw!.wide.ms));
  console.log(`\nWide step, ms, median and 95th percentile: ${at(first, 0.5)} and ${at(first, 0.95)} for today's request, ${at(last, 0.5)} and ${at(last, 0.95)} until all four have answered.`);
  const failures = stored<Failure>(join(HERE, 'failures.jsonl')), failed = (run: Run) => failures.filter((f) => f.run === run).length;
  console.log(`Failed with the hook's limits (8 s, no retry), then asked again: ${failed('today')} requests in today's part, ${failed('whole')} in what only the whole library asks.`);
}

if (isEntry(import.meta.url)) {
  const [command, round] = process.argv.slice(2);
  try {
    if (command === 'generate') await generate(Number(round), Number(process.argv[process.argv.indexOf('--lanes') + 1]) || 2);
    else if (command === 'select') await select();
    else if (command === 'sample') draw();
    else if (command === 'route') await paid();
    else if (command === 'union') union();
    else if (command === 'score') report();
    else throw new Error('usage: study.ts generate|select|sample|route|union|score');
  } catch (error) { benchmarkFailure(error); }
}
