/**
 * C5: the test on new requests, step by step in METHOD.md's order. Run from the repository root.
 *   generate <round> [--lanes 2]   Codex writes the requests, shown nothing of the library -> raw/*.json. Uses its quota
 *   select                         raw/*.json and C27's labelled requests that were never routed -> labels/; near-duplicates to removed.jsonl
 *   sample                         the labels -> routed.jsonl, or says that another round is needed, or that the study stops
 *   route                          paid (Jev): each request once, with today's 200 candidates and with the whole library -> answers.jsonl. Again if it was stopped
 *   union                          what any arm shows, one list per request -> ratings/decisions.jsonl
 *   score                          the marks, and what METHOD.md calls "for information"
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from '../../../src/config.js';
import { libraryEmbeddings, type EmbeddingStore } from '../../../src/embed.js';
import { jevClient, type SystemOneClient, type SystemOneResponse } from '../../../src/jev.js';
import { scanLibrary, skillExcerpt } from '../../../src/library.js';
import { redactText } from '../../../src/redact.js';
import { route } from '../../../src/route.js';
import type { Capability } from '../../../src/types.js';
import { catalogHash, DATA, exactSignTest, isEntry, pool, readJsonl, RESULTS } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson, redact } from '../../redact.js';
import { pair, policyOf, readLabels, score, shown, totals, type Outcome } from '../../score.js';
import { jevUsage, spending } from '../../spend.js';
import { sweepRow, type SweepRequest, type SweepRow } from '../../sweep.js';
import { CANDIDATES, jobs, LEAST, NEEDED, NONE, NONE_LIMIT, passes, ROUNDS, sample } from './plan.js';

const HERE = import.meta.dirname, C23 = join(RESULTS, '2026-12-26-c23-confirm'), C27 = join(RESULTS, '2026-12-27-c27-confirm'), CAP_USD = 1.3;
/** Then Jev is down, and going on would only use up requests. */
const FAILURES_IN_A_ROW = 5;
/** What is compared: the stored answers of one run under one policy. The first two decide. */
export const ARMS = [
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

const clean = (text: string, secrets: string[]) => redactText(redact(text, secrets)).text;
/** Holds a key-like string, or held one before it was stored. */
const keyLike = (text: string, secrets: string[]) => clean(text, secrets) !== text || /<credential>|\[REDACTED\]/.test(text);

export async function generate(dir: string, round: number, lanes: number, write?: (prompt: string, schema: unknown) => Promise<unknown>) {
  if (!ROUNDS[round - 1]) throw new Error(`rounds are 1 to ${ROUNDS.length}`);
  const { codex, EVERYDAY, SEEDS } = await import('../2026-12-26-c23-confirm/generate.js');
  const raw = join(dir, 'raw'), schema = { type: 'object', properties: { requests: { type: 'array', items: { type: 'string' } } }, required: ['requests'], additionalProperties: false };
  mkdirSync(raw, { recursive: true });
  const secrets = heldSecrets(resolveApiKey(loadConfig()));
  const todo = jobs(round).filter((j) => !existsSync(join(raw, `${j.file}.json`)));
  // One lane per category, so a later call for it sees what the earlier ones wrote.
  await pool([...new Set(todo.map((j) => `${j.kind} ${j.name}`))], lanes, async (key) => {
    for (const job of todo.filter((j) => `${j.kind} ${j.name}` === key)) {
      const stem = (file: string) => file.replace(/^\d+-|-\d+(\.json)?$/g, '');
      const earlier = readdirSync(raw).filter((f) => stem(f) === stem(job.file)).flatMap((f) => JSON.parse(readFileSync(join(raw, f), 'utf8')) as string[]).filter((r) => !keyLike(r, secrets));
      const what = job.kind === 'everyday' ? `${EVERYDAY}\n\nWrite ${job.ids.length} messages. Theme: ${job.about}.` : `${SEEDS}\n\nCategory: ${job.name}\nArea: ${job.about}\nGenerate exactly ${job.ids.length} distinct requests.`;
      const { requests } = await (write ?? codex)(earlier.length ? `${what}\n\nThese exist already. Write about other situations:\n${earlier.map((r) => `- ${r}`).join('\n')}` : what, schema) as { requests: string[] };
      if (!requests.length || requests.some((r) => !r.trim())) throw new Error(`${job.file}: ${requests.length} requests, or an empty one`);
      // `select` removes a request with something redacted in it.
      writeFileSync(join(raw, `${job.file}.json`), JSON.stringify(requests.slice(0, job.ids.length).map((r) => clean(r, secrets)), null, 1) + '\n');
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
      if (keyLike(text, secrets)) { removed.push({ id: job.ids[i]!, reason: 'holds a key-like string' }); continue; }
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
  if (chosen === 'another round') console.log(`fewer than ${NEEDED} need a skill, or fewer than ${NONE} need none: write round ${rounds + 1}`);
  else if (chosen === 'stop') console.log(`fewer than ${LEAST} need a skill, or fewer than ${NONE} need none, after the last round: STOP and tell Erik`);
  else write('routed.jsonl', byHash(chosen).map(({ id, category, request }) => ({ id, category, request })));
}

type Run = keyof typeof CANDIDATES;
const RUNS = Object.keys(CANDIDATES) as Run[];
/** One line per request, so that a run that is stopped never leaves one arm's answer without the other's. */
type Answers = { id: string } & Record<Run, SweepRow>;
const stored = <T>(file: string) => (existsSync(file) ? readJsonl<T>(file) : []);
const unique = (rows: { id: string }[], what: string) => { if (new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error(`${what}: a request is there twice`); };

/** The requests drawn, their labels and the texts that were labelled: refused unless they fit together, and unless they are what the first paid request saw. */
function inputs(dir: string): { routed: SweepRequest[]; catalogs: string[]; hashes: Record<string, string> } {
  const files = ['routed.jsonl', 'labels/judge-blind.jsonl', 'labels/decisions.jsonl'], hashes = Object.fromEntries(files.map((file) => [file, createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')]));
  const setup = join(dir, 'setup.json');
  if (existsSync(setup)) for (const [file, hash] of Object.entries(hashes)) if ((JSON.parse(readFileSync(setup, 'utf8')) as Record<string, unknown>)[file] !== hash) throw new Error(`${file} changed since the routing began`);
  const routed = readJsonl<SweepRequest>(join(dir, files[0]!)), labels = readJsonl<{ id: string; judge: { catalog: string } }>(join(dir, files[1]!)), texts = readJsonl<SweepRequest>(join(dir, files[2]!));
  unique(routed, files[0]!); unique(labels, files[1]!); unique(texts, files[2]!);
  const labelled = new Set(labels.map((l) => l.id)), text = new Map(texts.map((t) => [t.id, t.request])), bad = routed.filter((r) => !labelled.has(r.id) || text.get(r.id) !== r.request);
  if (!routed.length || bad.length) throw new Error(`without a label for this text: ${bad.map((r) => r.id).join(', ') || 'no requests at all'}`);
  return { routed, catalogs: [...new Set(labels.map((l) => l.judge.catalog))], hashes };
}

/** The answers of both arms, refused unless they are those of the whole sample. */
export function answers(dir: string): Record<Run, SweepRow[]> {
  const texts = new Map(inputs(dir).routed.map((r) => [r.id, r.request])), rows = readJsonl<Answers>(join(dir, 'answers.jsonl'));
  unique(rows, 'answers.jsonl');
  if (rows.length !== texts.size || rows.some((r) => RUNS.some((run) => r[run]?.id !== r.id || r[run].request !== texts.get(r.id)))) throw new Error('answers.jsonl does not hold both answers to each request that was drawn');
  return { today: rows.map((r) => r.today), whole: rows.map((r) => r.whole) };
}

/** Both arms put the same first question, and often the same close one. Asked once, they are compared on the same answer. */
function once(client: SystemOneClient): SystemOneClient {
  const asked = new Map<string, Promise<SystemOneResponse>>();
  return { ask: (state, questions, signal) => {
    const key = JSON.stringify([state, questions]);
    if (!asked.has(key)) asked.set(key, client.ask(state, questions, signal));
    return asked.get(key)!;
  } };
}

interface Routing { dir: string; library: Capability[]; config: Config; apiKey: string; embeddings?: EmbeddingStore; /** The version of loadout's own code. */ code: string; capUsd: number }
/**
 * Every request gets one try, with the prompt hook's own limits, and what comes of it is what the scores use: a user gets no second try either.
 * Fails while a request is left, so that no later step starts on an unfinished run.
 */
export async function routeAll({ dir, library, config, apiKey, embeddings, code, capUsd }: Routing): Promise<{ usd: number }> {
  for (const key of ['router', 'maxCandidates', 'shortlist', 'embeddings'] as const) if (config[key] !== DEFAULT_CONFIG[key]) throw new Error(`config.json changes ${key}; the study is about the default`);
  const { routed, catalogs, hashes } = inputs(dir), catalog = catalogHash(library), secrets = heldSecrets(apiKey), { model } = DEFAULT_CONFIG.jev;
  if (catalogs.length !== 1 || catalogs[0] !== catalog) throw new Error('the labels were made with another library');
  const setup = JSON.stringify({ catalog, skills: library.length, code, ...hashes }) + '\n', file = (name: string) => join(dir, name);
  if (existsSync(file('setup.json')) && readFileSync(file('setup.json'), 'utf8') !== setup) throw new Error('the library or the code of loadout changed since the first start (setup.json)');
  if (existsSync(file('other-model.json'))) throw new Error('another Jev version answered (other-model.json): STOP and tell Erik');
  const marked = routed.filter((r) => keyLike(r.request, secrets));
  if (marked.length) throw new Error(`key-like strings in ${marked.map((r) => r.id).join(', ')}`);

  const done = new Set(stored<Answers>(file('answers.jsonl')).map((r) => r.id)), todo = routed.filter((r) => !done.has(r.id)), starts = stored<{ id: string }>(file('started.jsonl')).map((r) => r.id);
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

  // Two runs at once would each keep their own account and ask everything twice.
  try { writeFileSync(file('routing.lock'), '', { flag: 'wx' }); } catch { throw new Error('routing.lock is there: another run is going, or one was killed. Then delete it'); }
  try {
    writeFileSync(file('setup.json'), setup);
    const spent = spending(file('jev-calls.jsonl'), 'jev'), jev = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model, timeoutMs: 8_000, retries: 0, onUsage: jevUsage(spent) });
    let other: string | undefined, inARow = 0, left = todo.length, why = '';
    // Refused here, so that nothing more is asked after an answer by another version.
    const checked: SystemOneClient = { ask: async (...args) => {
      const answer = await jev.ask(...args);
      if (answer.model !== model) { other = answer.model; writeFileSync(file('other-model.json'), persistJson({ asked: model, answered: other }, secrets) + '\n'); throw new Error('another Jev version answered'); }
      return answer;
    } };
    for (const item of todo) {
      if (spent.usd() >= capUsd) { why = 'stopped at the cap'; break; }
      if (inARow === FAILURES_IN_A_ROW) { why = `Jev answered none of the last ${inARow}`; break; }
      if (starts.filter((id) => id === item.id).length === 2) throw new Error(`${item.id} was interrupted twice (started.jsonl): STOP and tell Erik`);
      appendFileSync(file('started.jsonl'), JSON.stringify({ id: item.id }) + '\n');
      const client = once(checked), rows: Partial<Record<Run, SweepRow>> = {};
      for (const run of RUNS) {
        rows[run] = sweepRow(item, await go(item, run, client));
        if (other !== undefined) throw new Error(`asked for ${model}, answered by ${other}: STOP and tell Erik`);
      }
      appendFileSync(file('answers.jsonl'), persistJson({ id: item.id, ...rows }, secrets) + '\n');
      inARow = RUNS.some((run) => rows[run]!.raw) ? 0 : inARow + 1;
      left--;
    }
    assertNoSecrets(dir, secrets);
    if (left) throw new Error(`not finished, ${why}: ${left} of ${routed.length} requests left, about $${spent.usd().toFixed(4)} spent`);
    return { usd: spent.usd() };
  } finally { rmSync(file('routing.lock')); }
}

async function paid() {
  const config = loadConfig(), apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('needs a TypeSafe key');
  const git = (...args: string[]) => execFileSync('git', ['-C', join(HERE, '..', '..', '..'), ...args], { encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--', 'src')) throw new Error('src/ has changes that are not committed');
  // Skills alone, as in the prompt hook.
  const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), embeddings = await libraryEmbeddings(library, paths.embeddings());
  if (!embeddings) throw new Error('the embedding model did not load, so the router would get other candidates');
  const { usd } = await routeAll({ dir: HERE, library, config, apiKey, embeddings, code: git('rev-parse', 'HEAD:src'), capUsd: CAP_USD });
  console.log(`${library.length} skills: every request was put to both arms, about $${usd.toFixed(4)} spent`);
}

/** What any arm shows, one list per request, for the judge to rate. */
const union = (dir: string, rows = answers(dir)) => rows.today.map((r, i) => persistJson(plain(r, [...new Set(ARMS.flatMap((arm) => { const { raw } = rows[arm.run][i]!; return raw ? shown(raw, policyOf(arm.policy)).keys : []; }))]), [])).join('\n') + '\n';
export function toRate(dir: string): void {
  const file = join(dir, 'ratings', 'decisions.jsonl'), lists = union(dir);
  if (existsSync(join(dir, 'ratings', 'judge-verdicts.jsonl')) && readFileSync(file, 'utf8') !== lists) throw new Error('the ratings that exist are for other lists');
  mkdirSync(join(dir, 'ratings'), { recursive: true });
  writeFileSync(file, lists);
}

/** An arm's outcomes by request, refused unless each request drawn is among them and each skill that any arm shows is rated. */
export function outcomesOf(dir: string): (arm: (typeof ARMS)[number]) => Map<string, Outcome> {
  const rows = answers(dir), { catalogs } = inputs(dir), labels = readLabels([join(dir, 'labels'), join(dir, 'ratings')], true);
  if (readFileSync(join(dir, 'ratings', 'decisions.jsonl'), 'utf8') !== union(dir, rows)) throw new Error('the ratings are for other lists than these answers give');
  if (readJsonl<{ judge: { catalog: string } }>(join(dir, 'ratings', 'judge-verdicts.jsonl')).some((v) => v.judge.catalog !== catalogs[0])) throw new Error('the ratings were made with another library');
  return (arm) => {
    const scored = score(rows[arm.run], labels, policyOf(arm.policy));
    // Jev did not answer. The prompt hook adds nothing then.
    for (const r of rows[arm.run]) if (!r.raw) scored.set(r.id, { need: labels.blind.get(r.id)!.need, ratings: [], loaded: 0, tokens: 0, stopped: 0 });
    if (scored.size !== rows[arm.run].length) throw new Error(`${arm.name}: ${scored.size} of ${rows[arm.run].length} requests are scored`);
    const unrated = [...scored].filter(([, o]) => o.ratings.includes(undefined)).map(([id]) => id);
    if (unrated.length) throw new Error(`${arm.name}: skills without a rating on ${unrated.join(', ')}`);
    return scored;
  };
}

function report() {
  const rows = answers(HERE), of = outcomesOf(HERE);
  const groups: [string, (id: string) => boolean][] = [['all', () => true], ['written for C5', (id) => id.startsWith('c5-')], ["C27's unused", (id) => !id.startsWith('c5-')]];
  console.log('| Requests | Arm | Useful skill shown, needed | Useful skill loaded | Essential | Something shown, none needed | Skills shown: loaded + offered | Helpful / misleading | Prompts misled | Instructions injected (helpful) | Jev per prompt |\n|---|---|---|---:|---|---|---:|---|---:|---:|---:|');
  for (const [group, among] of groups) for (const arm of ARMS) {
    const t = totals(new Map([...of(arm)].filter(([id]) => among(id)))), tokens = t.tokens / (t.needed + t.none);
    console.log(`| ${group} | ${arm.name} | ${t.useful} of ${t.needed} | ${t.usefulLoaded} | ${t.essentialServed} of ${t.essential} | ${t.needless} of ${t.none} | ${t.shown}: ${t.loaded} + ${t.shown - t.loaded} | ${t.helpful} / ${t.misleading} | ${t.misled} | ${t.injected} (${t.injectedHelpful}) | ${Math.round(tokens).toLocaleString('en')} tokens, $${((tokens * DEFAULT_CONFIG.jev.inputPricePerMTok) / 1e6).toFixed(5)} |`);
  }
  const [before, after] = [of(ARMS[0]), of(ARMS[1])], needed = (o: Outcome) => o.need !== 'none', helps = (o: Outcome) => o.ratings.includes('helpful'), points = (x: number) => (100 * x).toFixed(1);
  const useful = pair(before, after, needed, helps), needless = pair(before, after, (o) => !needed(o), (o) => o.ratings.length > 0), essential = pair(before, after, (o) => o.need === 'essential', helps), misled = pair(before, after, () => true, (o) => o.ratings.includes('misleading'));
  const loads = pair(before, after, needed, (o) => o.ratings.slice(0, o.loaded).includes('helpful'));
  const marks: [string, typeof useful, boolean?][] = [['1. useful skill shown', useful, passes.useful(useful)], ['2. something shown, none needed', needless, passes.needless(needless)], ['veto: essential', essential, essential.gained >= essential.lost], ['veto: misled', misled, misled.low <= 0], ['useful skill loaded', loads]];
  console.log(`\n${ARMS[1].name}, against today:\n\n| | Gained | Lost | Points (95%) | p | |\n|---|---:|---:|---|---:|---|`);
  for (const [name, p, ok] of marks) console.log(`| ${name} | ${p.gained} | ${p.lost} | ${points(p.diff)} (${points(p.low)} to ${points(p.high)}) | ${exactSignTest(p.gained, p.lost).toFixed(3)} | ${ok === undefined ? 'information' : ok ? 'pass' : 'FAIL'} |`);
  console.log(`\n${marks.every(([, , ok]) => ok !== false) ? 'PASS' : 'FAIL'}`);
  const none = (run: Run) => rows[run].filter((r) => !r.raw).length, partly = rows.whole.filter((r) => r.raw && r.warning).length;
  console.log(`\nJev did not answer within the hook's limits (8 s, no retry), so nothing is shown: today ${none('today')}, whole library ${none('whole')}. Answered about a part of the library only: ${partly}. They are in the scores as they came; their tokens are not all known.`);
  // The first request of `whole` is answered from memory, so its time is that of the further ones alone, which were sent after it.
  const both = rows.today.flatMap((r, i) => (r.raw && rows.whole[i]!.raw ? [[r.raw.wide.ms, Math.max(r.raw.wide.ms, rows.whole[i]!.raw!.wide.ms)] as const] : [])), at = (x: number[], q: number) => [...x].sort((a, b) => a - b)[Math.floor(q * (x.length - 1))]!;
  const [first, last] = [both.map(([a]) => a), both.map(([, b]) => b)];
  console.log(`\nWide step, ms, median and 95th percentile: ${at(first, 0.5)} and ${at(first, 0.95)} for today's request, ${at(last, 0.5)} and ${at(last, 0.95)} for the slower of it and the further ones. An estimate: those were sent after it, so a delay from sending all at once would not show.`);
}

if (isEntry(import.meta.url)) {
  const [command, round] = process.argv.slice(2);
  try {
    if (command === 'generate') await generate(HERE, Number(round), Number(process.argv[process.argv.indexOf('--lanes') + 1]) || 2);
    else if (command === 'select') await select();
    else if (command === 'sample') draw();
    else if (command === 'route') await paid();
    else if (command === 'union') toRate(HERE);
    else if (command === 'score') report();
    else throw new Error('usage: study.ts generate|select|sample|route|union|score');
  } catch (error) { benchmarkFailure(error); }
}
