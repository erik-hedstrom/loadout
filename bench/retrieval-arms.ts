/**
 * Would plain retrieval choose skills as well as Jev (backlog C20)? Two steps, neither calling a model API:
 *
 *   rank   the three best skills per request for BM25, embeddings and their fusion, with their scores. Only
 *          reads the library, and refuses to run unless every skill is already embedded.
 *   score  cutoffs chosen on dev, then each arm paired with a stored Jev sweep on test. Writes each arm as a
 *          sweep, so `judge.ts --offline` scores it like any other.
 *
 *   npx tsx bench/retrieval-arms.ts rank  --out <dir> <judged sweep> <Jev sweep>
 *   npx tsx bench/retrieval-arms.ts score --out <dir> <judged sweep> <Jev sweep> [<other Jev sweep> ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG, paths } from '../src/config.js';
import { dot, EmbeddingStore } from '../src/embed.js';
import { capabilityKey, scanLibrary } from '../src/library.js';
import { bm25 } from '../src/prefilter.js';
import { hybridRank } from '../src/retrieve.js';
import { retrievalQuery } from '../src/route.js';
import { auc, exactSignTest, isEntry, readJsonl } from './lib.js';
import { pct, readSweeps } from './need-audit.js';
import { benchmarkFailure } from './redact.js';
import type { SweepRow } from './sweep.js';

const TOP = 3; // DEFAULT_CONFIG.maxSkills: no arm may load more than Jev may
interface Hit { key: string; bm25: number; cosine: number }
export interface Ranking { id: string; bm25: Hit[]; embeddings: Hit[]; fusion: Hit[] }

/** Also the tie-break order when two arms do equally well on dev. */
const ARMS = [
  { name: 'fusion-cosine', list: 'fusion', gate: 'cosine' },
  { name: 'embeddings', list: 'embeddings', gate: 'cosine' },
  { name: 'bm25', list: 'bm25', gate: 'bm25' },
  { name: 'fusion-bm25', list: 'fusion', gate: 'bm25' },
] as const;

async function rank(out: string, judged: string, jev: string): Promise<void> {
  const all = scanLibrary(paths.library());
  const offered = all.filter((c) => !c.disableModelInvocation);
  const store = new EmbeddingStore(paths.embeddings());
  const missing = all.filter((c) => !store.vector(c)).length;
  if (missing) throw new Error(`${missing} skills have no cached embedding; not embedding the library here`);

  const repo = { name: 'project', files: [], dependencies: [], languages: {} }; // as in sweep.ts
  const jevRows = new Map(readJsonl<SweepRow>(join(jev, 'decisions.jsonl')).map((r) => [r.id, r]));
  const rankings: Ranking[] = [];
  const checks = { judged: { seen: 0, absent: 0 }, jev: { seen: 0, absent: 0 } };
  for (const row of readJsonl<SweepRow>(join(judged, 'decisions.jsonl'))) {
    const query = await store.query(row.request);
    const embeddings = { store, query };
    // Every skill Jev reread came from the 200 retrieval candidates, so all should be there again.
    const check = (r: SweepRow, library: typeof all, count: { seen: number; absent: number }) => {
      if (!r.raw) return; // keyword fallback: no candidates went to Jev
      const candidates = new Set(hybridRank(retrievalQuery(r.request, repo), library, embeddings).slice(0, DEFAULT_CONFIG.maxCandidates).map((x) => capabilityKey(x.capability)));
      for (const { key } of r.shortlist) { count.seen++; if (!candidates.has(key)) count.absent++; }
    };
    check(row, all, checks.judged);
    check(jevRows.get(row.id)!, offered, checks.jev);

    const keyword = new Map(bm25(row.request, offered).map((r) => [r.capability, r.score]));
    const hits = (ranked: { capability: (typeof all)[number] }[]): Hit[] => ranked.slice(0, TOP).map(({ capability: c }) => ({
      key: capabilityKey(c), bm25: +(keyword.get(c) ?? 0).toFixed(4), cosine: +dot(query, store.vector(c)!).toFixed(6),
    }));
    rankings.push({ id: row.id, bm25: hits(hybridRank(row.request, offered)), embeddings: hits(hybridRank('', offered, embeddings)), fusion: hits(hybridRank(row.request, offered, embeddings)) });
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'rankings.jsonl'), rankings.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const line = (name: string, c: { seen: number; absent: number }) => `${name}: ${c.absent} of ${c.seen} skills Jev reread are missing from the recomputed 200 candidates`;
  const text = [`library: ${all.length} skills, ${offered.length} without manual-only`, line('judged sweep', checks.judged), line('Jev sweep', checks.jev)].join('\n') + '\n';
  writeFileSync(join(out, 'library-check.txt'), text);
  console.log(text);
}

/** The lowest cutoff that at most k values are above. */
const cutoff = (values: number[], k: number) => (k < 0 ? Infinity : [...values].sort((a, b) => b - a)[k] ?? -Infinity);

interface Rule { open: number; extra: number }
/** The best skill decides whether anything loads; the next two have a cutoff of their own. */
export const select = (scores: number[], rule: Rule): number[] =>
  scores[0] !== undefined && scores[0] > rule.open ? scores.flatMap((s, i) => (i === 0 || s > rule.extra ? [i] : [])) : [];

/** Match Jev on dev twice: requests that need nothing but get a load, then loads in total. */
export function chooseRule(dev: { scores: number[]; none: boolean }[], jevNoneLoaded: number, jevLoads: number): Rule {
  const open = cutoff(dev.filter((d) => d.none).map((d) => d.scores[0] ?? 0), jevNoneLoaded);
  const opened = dev.filter((d) => d.scores[0] !== undefined && d.scores[0] > open);
  return { open, extra: cutoff(opened.flatMap((d) => d.scores.slice(1)), jevLoads - opened.length) };
}

/**
 * Jev minus retrieval on "a useful skill loaded" (1, 0 or -1), at its lowest and highest over every way the
 * unrated skills could turn out. A skill both arms loaded is useful for both or for neither.
 */
export function difference(jev: string[], other: string[], rate: (key: string) => string): [low: number, high: number] {
  const groups = [jev.filter((k) => !other.includes(k)), other.filter((k) => !jev.includes(k)), jev.filter((k) => other.includes(k))]
    .map((g) => g.filter((k) => rate(k) === 'unrated'));
  const values = Array.from({ length: 8 }, (_, bits) => {
    const useful = new Set(groups.flatMap((g, i) => (bits & (1 << i) ? g : [])));
    const hit = (keys: string[]) => Number(keys.some((k) => rate(k) === 'helpful' || useful.has(k)));
    return hit(jev) - hit(other);
  });
  return [Math.min(...values), Math.max(...values)];
}

/** Paired result with the Bonett-Price (2012) adjusted Wald interval and the exact sign test. */
function paired(differences: number[]) {
  const n = differences.length, wins = differences.filter((d) => d > 0).length, losses = differences.filter((d) => d < 0).length;
  const a = (wins + 1) / (n + 2), b = (losses + 1) / (n + 2), half = 1.96 * Math.sqrt((a + b - (a - b) ** 2) / (n + 2));
  const points = (x: number) => `${x > 0 ? '+' : ''}${(100 * x).toFixed(0)}`;
  const p = exactSignTest(wins, losses);
  return { wins, losses, p, text: `${points((wins - losses) / n)} (${points(a - b - half)} to ${points(a - b + half)}), ${wins} for Jev, ${losses} against, p = ${p.toFixed(3)}` };
}

export function score(out: string, judged: string, jevDirs: string[]): string {
  const labelsFile = join(judged, 'judge-blind.jsonl');
  const splits = { dev: readSweeps(labelsFile, [judged, ...jevDirs], 'dev'), test: readSweeps(labelsFile, [judged, ...jevDirs], 'test') };
  const { labels, runs: [judgedRun, jev, ...others] } = splits.dev;
  const rankings = new Map(readJsonl<Ranking>(join(out, 'rankings.jsonl')).map((r) => [r.id, r]));
  const adjudicated = new Map(readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(join(judged, 'judge-verdicts.jsonl')).map((v) => [v.id, new Map(v.loaded.map((l) => [l.key, l.rating]))]));
  const listed = (id: string, key: string) => labels.get(id)!.useful.includes(key);
  /** As in judge.ts: a rating given with the loaded set in view wins over the blind list. */
  const rate = (id: string) => (key: string) => adjudicated.get(id)?.get(key) ?? (listed(id, key) ? 'helpful' : 'unrated');
  const needed = (id: string) => labels.get(id)!.need !== 'none';
  const keys = (run: Map<string, SweepRow>) => (id: string) => run.get(id)!.loaded.map((p) => p.key);
  const jevLoads = keys(jev!);

  const arms = ARMS.map((arm) => {
    const hits = (id: string) => rankings.get(id)![arm.list];
    const scores = (id: string) => hits(id).map((h) => h[arm.gate]);
    const { ids } = splits.dev;
    const rule = chooseRule(ids.map((id) => ({ scores: scores(id), none: !needed(id) })), ids.filter((id) => !needed(id) && jevLoads(id).length).length, ids.flatMap(jevLoads).length);
    const loads = (id: string) => select(scores(id), rule).map((i) => hits(id)[i]!.key);
    const devHits = ids.filter((id) => needed(id) && loads(id).some((k) => listed(id, k))).length;
    return { ...arm, hits, scores, rule, loads, devHits };
  });
  const contender = arms.reduce((best, arm) => (arm.devHits > best.devHits ? arm : best));

  for (const arm of arms) {
    mkdirSync(join(out, arm.name), { recursive: true });
    const rows = [...judgedRun!.values()].map(({ id, category, request }) => ({
      id, category, request, tier: 'medium', offered: [], shortlist: [], costUsd: 0, ms: 0,
      loaded: arm.loads(id).map((key) => ({ key, fit: arm.hits(id).find((h) => h.key === key)![arm.gate] })),
    }));
    writeFileSync(join(out, arm.name, 'decisions.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }

  const lines = ['# Jev against plain retrieval', '', `Contender, chosen on dev: **${contender.name}**.`, '',
    '| Arm | Cutoff, best skill | Cutoff, next two | Dev: listed blind, loaded when needed |', '|---|---:|---:|---|',
    ...arms.map((a) => `| ${a.name} | ${a.rule.open} | ${a.rule.extra} | ${pct(a.devHits, splits.dev.ids.filter(needed).length)} |`),
    `| Jev | | | ${pct(splits.dev.ids.filter((id) => needed(id) && jevLoads(id).some((k) => listed(id, k))).length, splits.dev.ids.filter(needed).length)} |`];
  for (const split of ['dev', 'test'] as const) {
    const need = splits[split].ids.filter(needed), none = splits[split].ids.filter((id) => !needed(id));
    const table = [{ name: 'Jev', loads: jevLoads }, ...arms];
    lines.push('', `## ${split}`, '', '| Arm | Useful loaded: listed blind | known useful | unrated useful too | Quiet when none needed | Loads: useful / neutral / misleading / unrated |', '|---|---|---|---|---|---|',
      ...table.map(({ name, loads }) => {
        const share = (ok: (id: string, key: string) => boolean) => pct(need.filter((id) => loads(id).some((k) => ok(id, k))).length, need.length);
        const ratings = splits[split].ids.flatMap((id) => loads(id).map(rate(id)));
        return `| ${name} | ${share(listed)} | ${share((id, k) => rate(id)(k) === 'helpful')} | ${share((id, k) => ['helpful', 'unrated'].includes(rate(id)(k)))} | ${pct(none.filter((id) => !loads(id).length).length, none.length)} | ${['helpful', 'neutral', 'misleading', 'unrated'].map((r) => ratings.filter((x) => x === r).length).join(' / ')} of ${ratings.length} |`;
      }));
    const compare = (name: string, mine: (id: string) => string[], arm: (typeof arms)[number]) => {
      const bounds = need.map((id) => difference(mine(id), arm.loads(id), rate(id)));
      const blind = need.map((id) => Number(mine(id).some((k) => listed(id, k))) - Number(arm.loads(id).some((k) => listed(id, k))));
      const quiet = none.map((id) => Number(!mine(id).length) - Number(!arm.loads(id).length));
      const [low, high, q] = [paired(bounds.map((b) => b[0])), paired(bounds.map((b) => b[1])), paired(quiet)];
      const useful = low.wins > low.losses && low.p < 0.05 ? 'Jev better' : high.losses > high.wins && high.p < 0.05 ? 'Jev worse' : 'not shown';
      const calm = q.p >= 0.05 ? 'not shown' : q.wins > q.losses ? 'Jev better' : 'Jev worse';
      return `| ${name} against ${arm.name} | ${low.text} | ${high.text} | ${useful} | ${paired(blind).text} | ${q.text} | ${calm} |`;
    };
    lines.push('', 'Jev minus retrieval in points, paired per request.', '', '| | Useful loaded, unrated against Jev | unrated for Jev | Verdict | Listed blind | Quiet when none needed | Verdict |', '|---|---|---|---|---|---|---|',
      ...arms.map((a) => compare('Jev', jevLoads, a)), ...others.map((run, i) => compare(`earlier Jev sweep ${i + 1}`, keys(run), contender)));

    const first = (order: (id: string) => string[], n: number) => pct(need.filter((id) => order(id).slice(0, n).some((k) => listed(id, k))).length, need.length);
    const jevOrder = (id: string) => jev!.get(id)!.shortlist.map((p) => p.key);
    const signal = (value: (id: string) => number) => auc(need.map(value), none.map(value)).toFixed(2);
    lines.push('', 'No cutoff: the ranking alone against the blind lists, and how well the score that opens the gate separates requests that need a skill.', '', '| Arm | Best skill is listed | One of the best three is | AUC, needed against none |', '|---|---|---|---:|',
      `| Jev | ${first(jevOrder, 1)} | ${first(jevOrder, TOP)} | ${signal((id) => jev!.get(id)!.need ?? 0)} |`,
      ...arms.map((a) => `| ${a.name} | ${first((id) => a.hits(id).map((h) => h.key), 1)} | ${first((id) => a.hits(id).map((h) => h.key), TOP)} | ${signal((id) => a.scores(id)[0] ?? 0)} |`),
      '', `Best skill listed, Jev against ${contender.name}: ${paired(need.map((id) => Number(listed(id, jevOrder(id)[0]!)) - Number(listed(id, contender.hits(id)[0]!.key)))).text}.`);
  }
  const unrated = splits.test.ids.map((id) => ({ id, keys: [...new Set([...jevLoads(id), ...contender.loads(id)])].filter((k) => rate(id)(k) === 'unrated') })).filter((r) => r.keys.length);
  writeFileSync(join(out, 'unrated-test.jsonl'), unrated.map((r) => JSON.stringify(r)).join('\n') + '\n');
  lines.push('', `Unrated on test, Jev and ${contender.name} together: ${unrated.flatMap((r) => r.keys).length} pairs on ${unrated.length} requests (unrated-test.jsonl).`);
  return lines.join('\n') + '\n';
}

if (isEntry(import.meta.url)) {
  try {
    const { values, positionals: [step, judged, ...jev] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
    if (!values.out || !judged || !jev.length || (step !== 'rank' && step !== 'score')) throw new Error('usage: retrieval-arms.ts rank|score --out <dir> <judged sweep> <Jev sweep> ...');
    if (step === 'rank') await rank(values.out, judged, jev[0]!);
    else {
      const report = score(values.out, judged, jev);
      writeFileSync(join(values.out, 'report.md'), report);
      console.log(report);
    }
  } catch (error) { benchmarkFailure(error); }
}
