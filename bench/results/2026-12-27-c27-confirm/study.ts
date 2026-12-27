/**
 * C27: the free steps between the paid ones, in METHOD.md's order. Run from the repository root.
 *   select          raw/*.json -> labels/decisions.jsonl, near-duplicates to removed.jsonl. Needs the local embedding model.
 *   sample          the labels -> routed.jsonl, or says that another round is needed, or that the study stops
 *   retry <run>     the run's keyword fallbacks -> retry.jsonl;  merge <run> <sweep dir>  puts the answered retries in
 *   union           what any arm shows, one list per request -> ratings/decisions.jsonl
 *   aside [run]     the rows METHOD.md calls "for information", for the arms on 1.13.0, or on 1.16.0 when that may be read
 *   synthetic <dir> P60 with need 0.4 on a route-bench.ts run: what it shows on tasks that need nothing
 * STUDY_DATA=<folder> runs union and aside on C24's prompts, which prompts.ts keeps outside the repository.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, readJsonl, RESULTS } from '../../lib.js';
import type { RawRouting } from '../../../src/types.js';
import { policyOf, readLabels, score, shown, totals } from '../../score.js';
import type { SweepRow } from '../../sweep.js';
import { ARMS, jobs, ROUNDS, TARGET } from './plan.js';

const HERE = process.env.STUDY_DATA ?? import.meta.dirname;
const sha = (s: string) => createHash('sha256').update(`c27:${s}`).digest('hex');
const byHash = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
const read = <T>(...path: string[]) => readJsonl<T>(join(HERE, ...path));
const write = (file: string, rows: object[]) => { mkdirSync(join(HERE, file, '..'), { recursive: true }); writeFileSync(join(HERE, file), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); console.log(`${file}: ${rows.length}`); };
/** A row the judge can read: nothing in it says where a skill came from. */
const plain = (r: { id: string; category: string; request: string }, keys: string[] = []) => ({ id: r.id, category: r.category, request: r.request, tier: 'medium', loaded: keys.sort().map((key) => ({ key, fit: 0 })), offered: [], shortlist: [], costUsd: 0, ms: 0 });
const isEveryday = (id: string) => id.startsWith('c27-e-');
const [command, a, b] = process.argv.slice(2);

if (command === 'select') {
  const { embedder, nearest } = await import('../2026-12-26-c23-confirm/similar.js');
  const embed = await embedder();
  // Everything earlier studies routed.
  const old = [];
  for (const [i, r] of readJsonl<{ request: string }>(join(DATA, 'seeds.jsonl')).entries()) old.push(await embed(`v4-${i + 1}`, r.request));
  const earlier: [string, string][] = [['', join(DATA, 'seeds-c1.jsonl')], ['v4x-', join(DATA, 'requests.jsonl')], ['c1x-', join(DATA, 'requests-c1.jsonl')], ['', join(DATA, 'tasks.jsonl')],
    ['e25-', join(RESULTS, '2026-12-24-e25-evaluation', 'everyday.jsonl')], ['', join(RESULTS, '2026-12-26-c23-confirm', 'seeds.jsonl')], ['c23x-', join(RESULTS, '2026-12-26-c23-confirm', 'full.jsonl')]];
  for (const [prefix, file] of earlier) for (const r of readJsonl<{ id: string; request?: string; task?: string }>(file)) old.push(await embed(`${prefix}${r.id}`, (r.request ?? r.task)!));
  const kept: typeof old = [], removed: object[] = [], rows: { id: string }[] = [];
  let written = 0;
  for (let round = 1; round <= ROUNDS.length; round++) for (const job of jobs(round)) {
    const file = join(HERE, 'raw', `${job.file}.json`);
    if (!existsSync(file)) continue;
    for (const [i, text] of (JSON.parse(readFileSync(file, 'utf8')) as string[]).entries()) {
      written++;
      const item = await embed(job.ids[i]!, text.trim()), near = nearest(item, [...old, ...kept]);
      if (near.duplicate) { removed.push({ id: item.id, request: item.text, near: near.id, jaccard: +near.jaccard.toFixed(2), cosine: +near.cosine.toFixed(3) }); continue; }
      kept.push(item);
      rows.push(plain({ id: item.id, category: job.kind === 'everyday' ? `everyday: ${job.name}` : job.name, request: item.text }));
    }
  }
  console.log(`${written} written, ${removed.length} near-duplicates removed`);
  write('labels/decisions.jsonl', rows); write('removed.jsonl', removed);
} else if (command === 'sample') {
  const need = new Map(read<{ id: string; need: string }>('labels', 'judge-blind.jsonl').map((l) => [l.id, l.need])), rows = read<SweepRow>('labels', 'decisions.jsonl');
  const without = rows.filter((r) => !need.has(r.id)).length;
  if (without) throw new Error(`${without} requests have no label yet`);
  if (existsSync(join(HERE, 'jev-1.13.0'))) throw new Error('routed already: the sample is fixed');
  const needed = byHash(rows.filter((r) => need.get(r.id) !== 'none')), none = byHash(rows.filter((r) => need.get(r.id) === 'none'));
  const rounds = new Set(readdirSync(join(HERE, 'raw')).map((f) => f.split('-')[0])).size;
  console.log(`${rows.length} labelled after ${rounds} rounds: ${needed.length} need a skill, ${none.length} do not`);
  if ((needed.length < TARGET.needed || none.length < TARGET.none) && rounds < ROUNDS.length) console.log(`fewer than ${TARGET.needed} and ${TARGET.none}: write round ${rounds + 1}`);
  else if (needed.length < TARGET.least) console.log(`fewer than ${TARGET.least} after the last round: STOP and tell Erik`);
  else {
    const everyday = none.filter((r) => isEveryday(r.id)).slice(0, TARGET.noneEveryday), other = none.filter((r) => !isEveryday(r.id)).slice(0, TARGET.none - everyday.length);
    write('routed.jsonl', byHash([...needed.slice(0, TARGET.needed), ...everyday, ...other]).map(({ id, category, request }) => ({ id, category, request })));
  }
} else if (command === 'retry') write('retry.jsonl', read<SweepRow>(a!, 'decisions.jsonl').filter((r) => !r.raw).map(({ id, category, request }) => ({ id, category, request })));
else if (command === 'merge') {
  const file = join(HERE, a!, 'decisions.jsonl'), first = join(HERE, a!, 'decisions-first.jsonl');
  if (existsSync(first)) throw new Error('already merged once: a fallback is rerun once');
  copyFileSync(file, first);
  const again = new Map(readJsonl<SweepRow>(join(b!, 'decisions.jsonl')).filter((r) => r.raw).map((r) => [r.id, r]));
  write(join(a!, 'decisions.jsonl'), readJsonl<SweepRow>(file).map((r) => (r.raw ? r : again.get(r.id) ?? r)));
  console.log(`${again.size} retries answered`);
} else if (command === 'union') {
  const runs = new Map([...new Set(ARMS.map((arm) => arm.run))].map((run) => [run, new Map(read<SweepRow>(run, 'decisions.jsonl').map((r) => [r.id, r]))]));
  write('ratings/decisions.jsonl', read<SweepRow>('routed.jsonl').map((r) => plain(r, [...new Set(ARMS.flatMap((arm) => {
    const raw = runs.get(arm.run)!.get(r.id)?.raw;
    return raw ? shown(raw, policyOf(JSON.stringify(arm.policy))).keys : [];
  }))])));
} else if (command === 'aside') {
  const labels = readLabels([join(HERE, 'labels'), join(HERE, 'ratings')], true), length = (r: SweepRow) => r.request.split(/\s+/).length;
  const groups: [string, (r: SweepRow) => boolean][] = [['all', () => true], ['helpful', (r) => labels.blind.get(r.id)?.need === 'helpful'], ['essential', (r) => labels.blind.get(r.id)?.need === 'essential'],
    ['everyday themes', (r) => isEveryday(r.id)], ['under 15 words', (r) => length(r) < 15], ['15 to 44 words', (r) => length(r) >= 15 && length(r) < 45], ['45 words or more', (r) => length(r) >= 45]];
  console.log('| Requests | Rule | Useful skill shown, needed | Something shown, none needed | Skills shown | Misleading |\n|---|---|---|---|---:|---:|');
  for (const [group, among] of groups) for (const arm of ARMS.filter((arm) => arm.run === (a ?? 'jev-1.13.0'))) {
    const t = totals(score(read<SweepRow>(arm.run, 'decisions.jsonl').filter(among), labels, policyOf(JSON.stringify(arm.policy))));
    console.log(`| ${group} | ${arm.name} | ${t.useful} of ${t.needed} | ${t.needless} of ${t.none} | ${t.shown} | ${t.misleading} |`);
  }
} else if (command === 'synthetic') {
  const policy = policyOf(JSON.stringify(ARMS[3]!.policy)), sizes = new Map<number, { needless: number; none: number; found: number; gold: number }>();
  for (const { size, gold, raw } of readJsonl<{ size: number; gold: string[]; raw?: RawRouting }>(join(a!, 'rows.jsonl'))) {
    if (!raw) continue;
    const { keys } = shown(raw, policy), n = sizes.get(size) ?? { needless: 0, none: 0, found: 0, gold: 0 };
    if (gold.length) (n.gold++, (n.found += Number(gold.every((g) => keys.includes(g)))));
    else (n.none++, (n.needless += Number(keys.length > 0)));
    sizes.set(size, n);
  }
  for (const [size, n] of sizes) console.log(`${size} skills: something shown on ${n.needless} of ${n.none} tasks that need nothing; the right skill on ${n.found} of ${n.gold}`);
} else throw new Error('usage: study.ts select|sample|retry|merge|union|aside|synthetic');
