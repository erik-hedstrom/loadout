/**
 * F7, offline part: where a routed prompt's Jev tokens go, and what fewer candidates or a shorter shortlist would have
 * cut off in stored answers. C1 dev only, no Jev calls. Needs the real library and its embedding index, and only the
 * small local embedding model for the queries. From the repository root:
 *   npx tsx bench/results/2026-12-26-f7-jev-tokens/offline.ts > bench/results/2026-12-26-f7-jev-tokens/offline.md
 */
import { join } from 'node:path';
import { paths } from '../../../src/config.js';
import { dot, EmbeddingStore } from '../../../src/embed.js';
import { isFollowUp } from '../../../src/hook.js';
import { capabilityKey, scanLibrary, skillExcerpt } from '../../../src/library.js';
import { bm25 } from '../../../src/prefilter.js';
import { hybridRank } from '../../../src/retrieve.js';
import { closeQuestions, decide, NONE, optionKeys, retrievalQuery, wideQuestions } from '../../../src/route.js';
import type { Capability, RawRouting } from '../../../src/types.js';
import { readJsonl, RESULTS, rng, sample } from '../../lib.js';
import { candidate, median, pct, readSweeps, storedPolicy } from '../../need-audit.js';

const JUDGED = join(RESULTS, '2026-10-08T13-13-52-sweep');
/** C1, C13 (three) and C17's control, all jev-1.13.0; then C17's two runs of jev-1.16.0. */
const V13 = ['2026-10-08T13-13-52-sweep', '2026-10-16T17-54-45-sweep', '2026-10-16T18-15-07-sweep', '2026-10-16T18-22-14-sweep', '2026-12-24T11-57-32-sweep'];
const V16 = ['2026-12-24T11-54-52-sweep', '2026-12-24T12-00-10-sweep'];
const CONTROL = 4; // C17's 1.13.0 run: the only one that already leaves manual-only skills out, as main does
const CUTS = [25, 40, 60, 80, 100, 150, 200];
const REPO = { name: 'project', files: [], dependencies: [], languages: {} }; // as in sweep.ts
const STATE_REPO = { name: REPO.name, top_level_files: [], dependencies: [], languages: [] };

const { labels, runs, ids } = readSweeps(join(JUDGED, 'judge-blind.jsonl'), [...V13, ...V16].map((d) => join(RESULTS, d)), 'dev');
const verdicts = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(JUDGED, 'judge-verdicts.jsonl')).map((v) => [v.id, v.loaded]));
const rate = (id: string, key: string): 'useful' | 'not' | 'unrated' => {
  const rating = verdicts.get(id)?.find((l) => l.key === key)?.rating;
  if (rating) return rating === 'helpful' ? 'useful' : 'not';
  return labels.get(id)!.useful.includes(key) ? 'useful' : 'unrated';
};
const needed = (id: string) => labels.get(id)!.need !== 'none';

const all = scanLibrary(paths.library()).filter((c) => c.kind === 'skill');
const library = all.filter((c) => !c.disableModelInvocation);
const store = new EmbeddingStore(paths.embeddings());
if (all.some((c) => !store.vector(c))) throw new Error('some skills have no cached embedding; not embedding the library here');

interface Ranked { order: Capability[]; rank: Map<string, number>; rankAll: Map<string, number>; cosine: number; bm25: number }
const ranked = new Map<string, Ranked>();
for (const id of ids) {
  const request = runs[CONTROL]!.get(id)!.request;
  const query = await store.query(request);
  const ranks = (from: Capability[]) => hybridRank(retrievalQuery(request, REPO), from, { store, query }).map((r) => r.capability);
  const order = ranks(library);
  const index = (list: Capability[]) => new Map(list.map((c, i) => [capabilityKey(c), i + 1]));
  ranked.set(id, { order, rank: index(order), rankAll: index(ranks(all)), cosine: Math.max(...library.map((c) => dot(query, store.vector(c)!))), bm25: bm25(retrievalQuery(request, REPO), library)[0]?.score ?? 0 });
}

const out = console.log;
const table = (head: string[], rows: (string | number)[][]) => out(['', `| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''].join('\n'));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

out('# F7 offline: C1 dev, stored answers, no Jev calls\n');
out(`${ids.length} requests, ${ids.filter(needed).length} need a skill (blind judge). Library: ${all.length} skills, ${library.length} without manual-only.`);
const absent = runs.map((run, i) => { let n = 0, seen = 0; for (const id of ids) for (const k of run.get(id)!.raw?.shortlist ?? []) { seen++; const key = run.get(id)!.raw!.sources![k]!.slice('skill:'.length); if (!((i < CONTROL ? ranked.get(id)!.rankAll : ranked.get(id)!.rank).get(key)! <= 200)) n++; } return `${n}/${seen}`; });
out(`Check of the recomputed order: skills Jev reread that are outside the recomputed 200, per stored run: ${absent.join(', ')}.`);

// 1. Tokens
out('\n## 1. Where the tokens go\n');
const chars = (x: unknown) => JSON.stringify(x).length;
const parts = ids.map((id) => {
  const row = runs[CONTROL]!.get(id)!, raw = row.raw!;
  const keys = optionKeys(ranked.get(id)!.order.slice(0, 200));
  const q = wideQuestions(keys) as Record<string, { criteria?: Record<string, unknown> }>;
  const options = q.pick!.criteria!, state = { request: row.request, repository: STATE_REPO };
  const candidates = Object.entries(options).filter(([k]) => k !== NONE);
  const wideAll = chars({ state, questions: q });
  const cand = candidates.reduce((n, [k, v]) => n + chars({ [k]: v }) - 1, 0);
  const label = candidates.length * chars({ trust: 'third-party' });
  const byKey = new Map(library.map((c) => [capabilityKey(c), c]));
  const short = raw.shortlist.map((k) => [k, byKey.get(raw.sources![k]!.slice('skill:'.length))] as const).filter((x): x is readonly [string, Capability] => !!x[1]);
  const close = closeQuestions(short.map(([k, c]) => [k, c]), skillExcerpt) as Record<string, { criteria?: Record<string, unknown> }>;
  const texts = Object.entries(close.pick!.criteria!).filter(([k]) => k !== NONE).reduce((n, [k, v]) => n + chars({ [k]: v }) - 1, 0);
  return {
    wideTokens: raw.wide.inputTokens, closeTokens: raw.close.inputTokens, wideAll, cand, label, state: chars(state), tier: chars(q.model_tier), need: chars(q.need_procedure) + chars(q.general_enough), pick: chars({ ...q.pick, criteria: {} }) + chars({ [NONE]: options[NONE] }),
    closeAll: chars({ state, questions: close }), texts, shortlist: short.length,
    descriptions: ranked.get(id)!.order.slice(0, 200).map((c) => c.description.length),
  };
});
const col = (f: (p: (typeof parts)[number]) => number) => mean(parts.map(f));
const wideRatio = col((p) => p.wideAll) / col((p) => p.wideTokens), closeRatio = col((p) => p.closeAll) / col((p) => p.closeTokens);
out(`Measured (usage reported by the API, C17's jev-1.13.0 run): wide ${col((p) => p.wideTokens).toFixed(0)} tokens (${Math.min(...parts.map((p) => p.wideTokens))} to ${Math.max(...parts.map((p) => p.wideTokens))}), close ${col((p) => p.closeTokens).toFixed(0)} (${Math.min(...parts.map((p) => p.closeTokens))} to ${Math.max(...parts.map((p) => p.closeTokens))}), together ${col((p) => p.wideTokens + p.closeTokens).toFixed(0)}.`);
out(`The rows below are ESTIMATES: characters of the rebuilt JSON body, turned into tokens at the request's own mean ratio (wide ${wideRatio.toFixed(2)}, close ${closeRatio.toFixed(2)} characters per token). TypeSafe publishes no tokenizer.`);
const est = (f: (p: (typeof parts)[number]) => number, ratio: number) => (col(f) / ratio).toFixed(0);
table(['Part', 'Estimated tokens'], [
  ['Wide: 200 candidates', est((p) => p.cand, wideRatio)], ['of which per candidate', (col((p) => p.cand) / 200 / wideRatio).toFixed(1)], ['of which the `trust` label, all 200', est((p) => p.label, wideRatio)],
  ['Wide: instructions of `pick` and the no-skill option', est((p) => p.pick, wideRatio)], ['Wide: `model_tier` question (the hook does not use its answer)', est((p) => p.tier, wideRatio)], ['Wide: two need questions', est((p) => p.need, wideRatio)],
  ['Wide: prompt and repository', est((p) => p.state, wideRatio)],
  ['Close: prompt and repository, again', est((p) => p.state, closeRatio)], ['Close: 8 skills, each text once', est((p) => p.texts, closeRatio)], ['Close: the same texts again, in the fit and specific questions', est((p) => 2 * p.texts, closeRatio)],
  ['Close: questions, fit levels, no-skill option', est((p) => p.closeAll - p.state - 3 * p.texts, closeRatio)],
]);
const descriptions = sorted(parts.flatMap((p) => p.descriptions));
out(`Candidate descriptions: median ${median(descriptions)} characters; ${pct(descriptions.filter((n) => n > 300).length, descriptions.length).split(' (')[0]} are longer than the 300 the wide request shows.`);
table(['Description clipped at', 'Estimated wide tokens saved', 'Share of the wide request'], [250, 200, 150, 100].map((n) => {
  const saved = mean(parts.map((p) => p.descriptions.reduce((t, d) => t + Math.max(0, Math.min(d, 300) - n), 0))) / wideRatio;
  return [n, saved.toFixed(0), `${((100 * saved) / col((p) => p.wideTokens)).toFixed(0)}%`];
}));
out('What a shorter description loses cannot be read from the stored answers: Jev never saw the shorter text.');

// 2. Candidates
out('\n## 2. Retrieval rank of the skills that matter\n');
const keysOf = (picks: { key: string }[]) => picks.map((p) => p.key);
type Pair = { id: string; key: string; rank: number };
const pairsOf = (run: number, pick: (id: string) => string[]): Pair[] => ids.flatMap((id) => [...new Set(pick(id))].map((key) => ({ id, key, rank: (run < CONTROL ? ranked.get(id)!.rankAll : ranked.get(id)!.rank).get(key) ?? Infinity })));
const row = (run: number, id: string) => runs[run]!.get(id)!;
const lossRow = (name: string, pairs: Pair[]) => [name, pairs.length, pairs.length ? median(sorted(pairs.map((p) => p.rank))) : '—', ...CUTS.map((n) => pct(pairs.filter((p) => p.rank > n).length, pairs.length))];
out('Share of request-skill pairs whose skill sits below the cut, so could not be found (95% Wilson interval; pairs of one request are not independent, so the intervals are too narrow).');
table(['Pairs', 'n', 'Median rank', ...CUTS.map((n) => `lost at ${n}`)], [
  lossRow('Blind judge: useful', pairsOf(CONTROL, (id) => (needed(id) ? labels.get(id)!.useful : []))),
  lossRow('1.13.0 (C17): loaded, useful', pairsOf(CONTROL, (id) => keysOf(row(CONTROL, id).loaded).filter((k) => rate(id, k) === 'useful'))),
  lossRow('1.13.0 (C17): loaded, all', pairsOf(CONTROL, (id) => keysOf(row(CONTROL, id).loaded))),
  lossRow('1.13.0 (C17): offered, useful', pairsOf(CONTROL, (id) => keysOf(row(CONTROL, id).offered).filter((k) => rate(id, k) === 'useful'))),
  lossRow('1.13.0 (C17): offered, all', pairsOf(CONTROL, (id) => keysOf(row(CONTROL, id).offered))),
  lossRow('1.13.0 (C17): injected', pairsOf(CONTROL, (id) => keysOf(row(CONTROL, id).loaded.filter((p) => p.inject)))),
]);
out('Requests that need a skill and got a useful one, and would have none left of those the run loaded (Wilson). An upper bound on what survives is all this gives: Jev answers over the set it is shown.');
const requestLoss = (run: number, pick: (id: string) => string[]) => {
  const pairs = pairsOf(run, pick), have = [...new Set(pairs.map((p) => p.id))];
  return [have.length, ...CUTS.map((n) => pct(have.filter((id) => pairs.filter((p) => p.id === id).every((p) => p.rank > n)).length, have.length))];
};
const usefulLoaded = (run: number) => (id: string) => (needed(id) ? keysOf(row(run, id).loaded).filter((k) => rate(id, k) === 'useful') : []);
table(['Run', 'Requests', ...CUTS.map((n) => `lost at ${n}`)], [
  ...V13.map((d, i) => [`1.13.0 ${d.slice(0, 16)}, useful load`, ...requestLoss(i, usefulLoaded(i))]),
  ...V16.map((d, i) => [`1.16.0 ${d.slice(0, 16)}, useful load at gate 0.5`, ...requestLoss(V13.length + i, usefulLoaded(V13.length + i))]),
  ['1.13.0 (C17), useful loaded or offered', ...requestLoss(CONTROL, (id) => (needed(id) ? [...keysOf(row(CONTROL, id).loaded), ...keysOf(row(CONTROL, id).offered)].filter((k) => rate(id, k) === 'useful') : []))],
  ['Blind judge: any useful skill', ...requestLoss(CONTROL, (id) => (needed(id) ? labels.get(id)!.useful : []))],
]);

// 3. Shortlist
out('\n## 3. The close request: how many of the 8 reread skills matter\n');
const replay = (raw: Omit<RawRouting, 'candidates'>, keep: string[], need: number) => {
  const keys = new Map(keep.map((k) => [k, candidate(raw.sources?.[k])]));
  const d = decide({ ...raw, shortlist: keep }, keys, { ...storedPolicy, need });
  const k = (s: (typeof d.selected)[number]) => capabilityKey(s.capability);
  return { loaded: d.selected.map(k), offered: d.suggested.map(k), injected: d.selected.filter((s) => s.inject).map(k) };
};
const VERSIONS = [{ name: '1.13.0 (C17), gate 0.5', run: CONTROL, need: 0.5 }, { name: '1.16.0 run 1, gate 0.3', run: 5, need: 0.3 }, { name: '1.16.0 run 2, gate 0.3', run: 6, need: 0.3 }];
out('`decide()` replayed with only the first k wide picks. Shares are kept as answered, so they are a little low: with fewer options Jev would spread the same probability over fewer skills.');
const outcomes = (v: (typeof VERSIONS)[number], keep: (raw: Omit<RawRouting, 'candidates'>) => string[]) => {
  const now = ids.map((id) => ({ id, raw: row(v.run, id).raw!, ...replay(row(v.run, id).raw!, keep(row(v.run, id).raw!), v.need) }));
  const useful = (id: string, ks: string[]) => ks.some((k) => rate(id, k) === 'useful');
  const need = now.filter((r) => needed(r.id)), none = now.filter((r) => !needed(r.id));
  return [need.filter((r) => useful(r.id, r.loaded)).length, need.filter((r) => useful(r.id, [...r.loaded, ...r.offered])).length, none.filter((r) => r.loaded.length).length, none.filter((r) => r.loaded.length + r.offered.length).length, now.filter((r) => r.injected.length).length, `${now.flatMap((r) => r.offered).length} / ${now.flatMap((r) => r.offered.filter((k) => rate(r.id, k) === 'useful')).length}`, mean(now.map((r) => keep(r.raw).length)).toFixed(1)];
};
const rules: [string, (raw: Omit<RawRouting, 'candidates'>) => string[]][] = [
  ...[8, 6, 5, 4, 3, 2, 1].map((k): [string, (raw: Omit<RawRouting, 'candidates'>) => string[]] => [`first ${k}`, (raw) => raw.shortlist.slice(0, k)]),
  ...[0.01, 0.02, 0.05].map((p): [string, (raw: Omit<RawRouting, 'candidates'>) => string[]] => [`wide pick ≥ ${p}`, (raw) => raw.shortlist.filter((k) => (raw.wide.pick[k] ?? 0) >= p)]),
];
for (const v of VERSIONS) {
  out(`${v.name}, ${ids.filter(needed).length} need a skill and ${ids.length - ids.filter(needed).length} do not:`);
  table(['Reread', 'Useful load', 'Useful load or offer', 'Needless load', 'Needless load or offer', 'Injections', 'Skills offered: all / useful', 'Skills reread, mean'], rules.map(([name, keep]) => [name, ...outcomes(v, keep)]));
}

// 4. Skipping
out('\n## 4. Requests that could be skipped\n');
const best = (raw: Omit<RawRouting, 'candidates'>) => (raw.wide.need.need_procedure! + 1 - raw.wide.need.general_enough! + 1) / 3;
const answered = (v: (typeof VERSIONS)[number]) => ids.map((id) => ({ id, raw: row(v.run, id).raw!, ...replay(row(v.run, id).raw!, row(v.run, id).raw!.shortlist, v.need) }));
const shown = (r: ReturnType<typeof answered>[number]) => r.loaded.length + r.offered.length > 0;
const usefulShown = (r: ReturnType<typeof answered>[number]) => needed(r.id) && [...r.loaded, ...r.offered].some((k) => rate(r.id, k) === 'useful');
out('Leaving out the close request when the wide answer already says no. "Certain": the need score stays below the gate even with specificity 1, so nothing can change.');
table(['Version', 'Rule', 'Requests skipped', 'of which need a skill', 'had a useful load or offer', 'showed something'], VERSIONS.flatMap((v) => {
  const rows = answered(v);
  const line = (name: string, skip: typeof rows) => [v.name, name, pct(skip.length, rows.length), skip.filter((r) => needed(r.id)).length, skip.filter(usefulShown).length, skip.filter(shown).length];
  return [line('certain', rows.filter((r) => best(r.raw) < v.need)), ...[0.5, 0.8, 0.9].map((p) => line(`wide \`${NONE}\` ≥ ${p}`, rows.filter((r) => (r.raw.wide.pick[NONE] ?? 0) >= p)))];
}));
const raws = answered(VERSIONS[0]!);
out('Before any Jev request:\n');
out(`- Shorter than three words, which the hook already skips: ${ids.filter((id) => isFollowUp(row(CONTROL, id).request)).length} of ${ids.length}.`);
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g));
let near = 0;
ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => { const x = words(row(CONTROL, a).request), y = words(row(CONTROL, b).request), both = [...x].filter((w) => y.has(w)).length; if (both / (x.size + y.size - both) >= 0.8) near++; }));
out(`- Pairs of requests with a word overlap (Jaccard) of 0.8 or more: ${near}. C1 has no sessions, so repeats within one are not shown.`);
for (const [name, f] of [['best embedding similarity', (id: string) => ranked.get(id)!.cosine], ['best BM25 score', (id: string) => ranked.get(id)!.bm25]] as const) {
  const useful = raws.filter((r) => needed(r.id) && r.loaded.some((k) => rate(r.id, k) === 'useful')).map((r) => f(r.id));
  const cells = [0, 1, 2].map((lost) => { const cut = sorted(useful)[lost]!; return `${ids.filter((id) => f(id) < cut).length} skipped with ${lost} useful loads lost (${ids.filter((id) => !needed(id) && f(id) < cut).length} of them need nothing)`; });
  out(`- Skipping below a cutoff on the ${name}, chosen in hindsight: ${cells.join('; ')}.`);
}

// 5. The same ranks when the query also holds a repository, as in the hook
out('\n## 5. Ranks with repository signals in the query\n');
out('C1 was routed with an empty repository, but the hook adds top-level file names, dependencies and languages to the keyword query. The three below are made up for this check. Same pairs as in section 2; `none` repeats it.');
const REPOS = {
  none: REPO,
  'web app': { name: 'storefront', files: ['README.md', 'app', 'components', 'lib', 'public', 'prisma', 'tests', 'next.config.ts', 'package.json', 'playwright.config.ts', 'tailwind.config.ts', 'tsconfig.json', 'docker-compose.yml', 'vercel.json'], dependencies: ['next', 'react', 'react-dom', '@prisma/client', 'stripe', 'tailwindcss', 'zod', 'typescript', 'eslint', 'vitest', '@playwright/test', 'prettier', '@types/node', '@types/react'], languages: { tsx: 80, ts: 60, css: 5, md: 4, json: 4 } },
  'python service': { name: 'billing-api', files: ['README.md', 'Dockerfile', 'Makefile', 'alembic', 'alembic.ini', 'docs', 'infra', 'pyproject.toml', 'src', 'tests', 'uv.lock'], dependencies: ['pyproject.toml'], languages: { py: 120, sql: 12, md: 8, yml: 6, tf: 5 } },
  'mixed monorepo': { name: 'platform', files: ['.changeset', '.husky', 'AGENTS.md', 'CLAUDE.md', 'README.md', 'apps', 'docs', 'infra', 'packages', 'scripts', 'services', 'turbo.json', 'package.json', 'pnpm-workspace.yaml'], dependencies: ['turbo', 'typescript', 'eslint', 'prettier', 'husky', 'lint-staged', 'vitest', 'tsx', '@changesets/cli', 'go.mod'], languages: { ts: 400, tsx: 150, go: 90, yaml: 40, md: 30, sh: 12, sql: 10, py: 8 } },
};
const rows5: (string | number)[][] = [];
for (const [name, repo] of Object.entries(REPOS)) {
  const rank = new Map<string, Map<string, number>>();
  for (const id of ids) {
    const request = row(CONTROL, id).request;
    rank.set(id, new Map(hybridRank(retrievalQuery(request, repo), library, { store, query: await store.query(request) }).map((r, i) => [capabilityKey(r.capability), i + 1])));
  }
  for (const [what, pick] of [['useful load, C17', usefulLoaded(CONTROL)], ['any skill the judge listed', (id: string) => (needed(id) ? labels.get(id)!.useful : [])]] as const) {
    const have = ids.filter((id) => pick(id).length);
    rows5.push([name, what, have.length, ...CUTS.map((n) => have.filter((id) => pick(id).every((k) => (rank.get(id)!.get(k) ?? Infinity) > n)).length)]);
  }
}
table(['Repository', 'Requests with', 'n', ...CUTS.map((n) => `lost at ${n}`)], rows5);

// 6. Added 2026-12-26 after the paid runs: users without the optional embeddings, and smaller libraries
out('\n## 6. Without embeddings, and in smaller libraries (added after the paid runs)\n');
out('Requests whose useful skill, loaded by a stored 1.13.0 run (C17), would sit below the cut. Without embeddings, keywords rank alone and a skill that shares no word with the request is not a candidate at all, unless the library is no larger than the cut.');
const lost = (from: Capability[], id: string, keys: string[], n: number, withEmbeddings: boolean, query: Float32Array) => {
  if (from.length <= n) return false; // route() then sends the whole library
  const top = new Set(hybridRank(retrievalQuery(row(CONTROL, id).request, REPO), from, withEmbeddings ? { store, query } : undefined).slice(0, n).map((r) => capabilityKey(r.capability)));
  return keys.every((k) => !top.has(k));
};
const random = rng(7), DRAWS = 20;
const cases = [];
for (const id of ids) { const keys = usefulLoaded(CONTROL)(id); if (keys.length) cases.push({ id, keys, query: await store.query(row(CONTROL, id).request) }); }
const rows6: (string | number)[][] = [];
for (const size of [library.length, 600, 200, 120]) for (const embeddings of [true, false]) {
  const draws = size === library.length ? 1 : DRAWS;
  const counts = new Map(CUTS.map((n) => [n, 0]));
  for (const { id, keys, query } of cases) for (let d = 0; d < draws; d++) {
    const own = library.filter((c) => keys.includes(capabilityKey(c))), rest = library.filter((c) => !keys.includes(capabilityKey(c)));
    const from = size === library.length ? library : [...own, ...sample(rest, size - own.length, random)];
    for (const n of CUTS) if (lost(from, id, keys, n, embeddings, query)) counts.set(n, counts.get(n)! + 1);
  }
  rows6.push([size, embeddings ? 'yes' : 'no', ...CUTS.map((n) => `${((100 * counts.get(n)!) / (cases.length * draws)).toFixed(0)}%`)]);
}
out(`${cases.length} requests. A smaller library is the request's useful skills plus random others, ${DRAWS} draws each.`);
table(['Skills in the library', 'Embeddings', ...CUTS.map((n) => `lost at ${n}`)], rows6);
