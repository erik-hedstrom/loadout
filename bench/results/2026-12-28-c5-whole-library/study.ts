/**
 * C5: the test on new requests, step by step in METHOD.md's order. Run from the repository root.
 *   generate <round> [--lanes 2]   Codex writes the requests, shown nothing of the library -> raw/*.json. Uses its quota
 *   select                         raw/*.json and C27's labelled requests that were never routed -> labels/; near-duplicates to removed.jsonl
 *   sample                         the labels -> routed.jsonl, or says that another round is needed, or that the study stops
 *   route                          paid (Jev): each request with today's 200 candidates and with the whole library -> today/, whole/. Again if it says some are left
 *   union                          what any arm shows, one list per request -> ratings/decisions.jsonl
 *   score                          the marks, and what METHOD.md calls "for information"
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { jevClient, type SystemOneClient, type SystemOneResponse } from '../../../src/jev.js';
import { scanLibrary, skillExcerpt } from '../../../src/library.js';
import { route } from '../../../src/route.js';
import { catalogHash, DATA, isEntry, pool, readJsonl, RESULTS } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson, redact } from '../../redact.js';
import { pair, policyOf, readLabels, score, shown, totals, type Outcome } from '../../score.js';
import { jevUsage, spending } from '../../spend.js';
import { sweepRow, type SweepRow } from '../../sweep.js';
import { CANDIDATES, isEveryday, jobs, LEAST, NEEDED, NONE_LIMIT, passes, ROUNDS, sample } from './plan.js';

const HERE = import.meta.dirname, C23 = join(RESULTS, '2026-12-26-c23-confirm'), C27 = join(RESULTS, '2026-12-27-c27-confirm'), CAP_USD = 1.3;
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
  const todo = jobs(round).filter((j) => !existsSync(join(raw, `${j.file}.json`)));
  // One lane per category, so a later call for it sees what the earlier ones wrote.
  await pool([...new Set(todo.map((j) => `${j.kind} ${j.name}`))], lanes, async (key) => {
    for (const job of todo.filter((j) => `${j.kind} ${j.name}` === key)) {
      const stem = (file: string) => file.replace(/^\d+-|-\d+(\.json)?$/g, '');
      const earlier = readdirSync(raw).filter((f) => stem(f) === stem(job.file)).flatMap((f) => JSON.parse(readFileSync(join(raw, f), 'utf8')) as string[]);
      const what = job.kind === 'everyday' ? `${EVERYDAY}\n\nWrite ${job.ids.length} messages. Theme: ${job.about}.` : `${SEEDS}\n\nCategory: ${job.name}\nArea: ${job.about}\nGenerate exactly ${job.ids.length} distinct requests.`;
      const { requests } = await codex(earlier.length ? `${what}\n\nThese exist already. Write about other situations:\n${earlier.map((r) => `- ${r}`).join('\n')}` : what, schema) as { requests: string[] };
      if (!requests.length || requests.some((r) => !r.trim())) throw new Error(`${job.file}: ${requests.length} requests, or an empty one`);
      writeFileSync(join(raw, `${job.file}.json`), JSON.stringify(requests.slice(0, job.ids.length), null, 1) + '\n');
      console.log(`${job.file}: ${requests.length} of ${job.ids.length}`);
    }
  });
}

async function select() {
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
  for (let round = 1; round <= ROUNDS.length; round++) for (const job of jobs(round)) {
    const file = join(HERE, 'raw', `${job.file}.json`);
    if (!existsSync(file)) continue;
    for (const [i, text] of (JSON.parse(readFileSync(file, 'utf8')) as string[]).entries()) {
      written++;
      // The routed rows are stored redacted, and scores need the text that was labelled.
      if (redact(text, secrets) !== text) { removed.push({ id: job.ids[i]!, reason: 'holds a key-like string' }); continue; }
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
  const need = new Map(read<{ id: string; need: string }>('labels', 'judge-blind.jsonl').map((l) => [l.id, l.need])), rows = read<SweepRow>('labels', 'decisions.jsonl');
  const without = rows.filter((r) => !need.has(r.id)).length;
  if (without) throw new Error(`${without} requests have no label yet`);
  if (existsSync(join(HERE, 'whole'))) throw new Error('routed already: the sample is fixed');
  const needed = byHash(rows.filter((r) => need.get(r.id) !== 'none')), none = byHash(rows.filter((r) => need.get(r.id) === 'none')), rounds = new Set(readdirSync(join(HERE, 'raw')).map((f) => f.split('-')[0])).size;
  console.log(`${rows.length} labelled after ${rounds} rounds: ${needed.length} need a skill, ${none.length} do not`);
  const chosen = sample(needed, none, rounds === ROUNDS.length);
  if (chosen === 'another round') console.log(`fewer than ${NEEDED} need a skill: write round ${rounds + 1}`);
  else if (chosen === 'stop') console.log(`fewer than ${LEAST} need a skill after the last round: STOP and tell Erik`);
  else write('routed.jsonl', byHash(chosen).map(({ id, category, request }) => ({ id, category, request })));
}

/** Both runs of a request put the same first question, and often the same close one. Asked once, they are compared on the same answer. */
export function once(client: SystemOneClient): SystemOneClient {
  const answers = new Map<string, Promise<SystemOneResponse>>();
  return { ask: (state, questions, signal) => {
    const key = JSON.stringify([state, questions]);
    if (!answers.has(key)) answers.set(key, client.ask(state, questions, signal));
    return answers.get(key)!;
  } };
}

async function routeAll() {
  const config = loadConfig(), apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('needs a TypeSafe key');
  const { router, shortlist, embeddings: on } = DEFAULT_CONFIG;
  if (config.router !== router || config.shortlist !== shortlist || config.embeddings !== on) throw new Error('config.json changes the retrieval; the study is about the default');
  const git = (...args: string[]) => execFileSync('git', ['-C', join(HERE, '..', '..', '..'), ...args], { encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--', 'src')) throw new Error('src/ has changes that are not committed');
  // Skills alone, as in the prompt hook.
  const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill'), embeddings = await libraryEmbeddings(library, paths.embeddings());
  if (!embeddings) throw new Error('the embedding model did not load, so the router would get other candidates');
  const setup = JSON.stringify({ catalog: catalogHash(library), skills: library.length, code: git('rev-parse', 'HEAD:src') }) + '\n', file = join(HERE, 'setup.json');
  if (existsSync(file) && readFileSync(file, 'utf8') !== setup) throw new Error('the library or the code of loadout changed since the first start (setup.json)');
  if (read<{ judge: { catalog: string } }>('labels', 'judge-blind.jsonl').some((l) => l.judge.catalog !== catalogHash(library))) throw new Error('the labels were made with another library');
  writeFileSync(file, setup);
  const spent = spending(join(HERE, 'jev-calls.jsonl'), 'jev'), secrets = heldSecrets(apiKey), model = DEFAULT_CONFIG.jev.model;
  const jev = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model, onUsage: jevUsage(spent) }), runs = Object.keys(CANDIDATES) as (keyof typeof CANDIDATES)[];
  for (const run of runs) mkdirSync(join(HERE, run), { recursive: true });
  // `whole` is written last, so a request without it was not finished.
  const done = new Set(existsSync(join(HERE, 'whole', 'decisions.jsonl')) ? read<SweepRow>('whole', 'decisions.jsonl').map((r) => r.id) : []);
  let left = 0;
  for (const item of read<{ id: string; category: string; request: string }>('routed.jsonl')) {
    if (done.has(item.id)) continue;
    if (spent.usd() >= CAP_USD) throw new Error(`stopped at the cap, about $${spent.usd().toFixed(4)} spent`);
    const task = item.request.trim(), client = once(jev), rows: string[] = [];
    // route() would go on with keywords alone when this fails. The store keeps the vector, so it is not computed twice.
    await embeddings.query(task);
    for (const run of runs) {
      const d = await route({ task, repo: { name: 'project', files: [], dependencies: [], languages: {} }, library, config: { ...DEFAULT_CONFIG, maxCandidates: CANDIDATES[run] }, client, excerpt: skillExcerpt, embeddings });
      if (d.raw && d.raw.model !== model) throw new Error(`asked for ${model}, answered by ${d.raw.model}`);
      if (d.raw) rows.push(persistJson(sweepRow(item, d), secrets) + '\n');
    }
    if (rows.length === runs.length) runs.forEach((run, i) => appendFileSync(join(HERE, run, 'decisions.jsonl'), rows[i]!)); else left++;
  }
  assertNoSecrets(HERE, secrets);
  console.log(`${library.length} skills, about $${spent.usd().toFixed(4)} spent`);
  if (left) throw new Error(`${left} requests are left without both answers: start again`);
}

function union() {
  const runs = new Map(ARMS.map(({ run }) => [run, new Map(read<SweepRow>(run, 'decisions.jsonl').map((r) => [r.id, r.raw!]))]));
  write('ratings/decisions.jsonl', read<SweepRow>('routed.jsonl').map((r) => plain(r, [...new Set(ARMS.flatMap((arm) => {
    const raw = runs.get(arm.run)!.get(r.id);
    if (!raw) throw new Error(`${r.id} is not routed yet`);
    return shown(raw, policyOf(arm.policy)).keys;
  }))])));
}

function report() {
  const labels = readLabels([join(HERE, 'labels'), join(HERE, 'ratings')], true), rows = Object.fromEntries(['today', 'whole'].map((run) => [run, read<SweepRow>(run, 'decisions.jsonl')])) as Record<'today' | 'whole', SweepRow[]>;
  const outcomes = (arm: (typeof ARMS)[number], among: (r: SweepRow) => boolean = () => true, missing?: 'helpful' | 'misleading') => score(rows[arm.run].filter(among), labels, policyOf(arm.policy), missing);
  const length = (r: SweepRow) => r.request.split(/\s+/).length;
  const groups: [string, (r: SweepRow) => boolean][] = [['all', () => true], ['apps and web', (r) => /^(apps|web)$/.test(r.category)], ['documents', (r) => r.category === 'documents'], ['other categories', (r) => !/^(apps|web|documents|everyday: .*)$/.test(r.category)],
    ['everyday themes', (r) => isEveryday(r.id)], ['under 15 words', (r) => length(r) < 15], ['15 to 44 words', (r) => length(r) >= 15 && length(r) < 45], ['45 words or more', (r) => length(r) >= 45]];
  console.log('| Requests | Arm | Useful skill shown, needed | Essential | Something shown, none needed | Skills shown | Helpful / misleading / unrated | Prompts misled | Jev tokens per prompt |\n|---|---|---|---|---|---:|---|---:|---:|');
  for (const [group, among] of groups) for (const arm of ARMS) {
    const t = totals(outcomes(arm, among));
    console.log(`| ${group} | ${arm.name} | ${t.useful} of ${t.needed} | ${t.essentialServed} of ${t.essential} | ${t.needless} of ${t.none} | ${t.shown} | ${t.helpful} / ${t.misleading} / ${t.unrated} | ${t.misled} | ${Math.round(t.tokens / (t.needed + t.none)).toLocaleString('en')} |`);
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
  const ms = (run: 'today' | 'whole') => rows[run].map((r) => r.raw!.wide.ms).sort((a, b) => a - b), at = (x: number[], q: number) => x[Math.floor(q * (x.length - 1))];
  // The first request of `whole` is answered from memory, so this is the time of its further requests.
  console.log(`\nWide step, ms, median and 95th percentile: ${at(ms('today'), 0.5)} and ${at(ms('today'), 0.95)} for the first request, ${at(ms('whole'), 0.5)} and ${at(ms('whole'), 0.95)} for the further ones, which are sent at the same time.`);
}

if (isEntry(import.meta.url)) {
  const [command, round] = process.argv.slice(2);
  try {
    if (command === 'generate') await generate(Number(round), Number(process.argv[process.argv.indexOf('--lanes') + 1]) || 2);
    else if (command === 'select') await select();
    else if (command === 'sample') draw();
    else if (command === 'route') await routeAll();
    else if (command === 'union') union();
    else if (command === 'score') report();
    else throw new Error('usage: study.ts generate|select|sample|route|union|score');
  } catch (error) { benchmarkFailure(error); }
}
