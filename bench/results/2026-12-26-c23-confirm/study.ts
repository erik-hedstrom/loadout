/**
 * C23: the free steps between the paid ones. Run from the repository root.
 *   select   raw/*.json -> seeds.jsonl (300 + 60) and removed.jsonl, near-duplicates out. Needs the local embedding model.
 *   inputs   seeds.jsonl + expand/requests.jsonl -> short.jsonl (360) and full.jsonl (the first 140 by hash)
 *   repeat <n> [file]   short.jsonl -> repeat.jsonl (or the file named), the first n by hash
 *   retry <run>  the run's keyword fallbacks -> retry.jsonl;  merge <run> <sweep dir>  puts the answered retries in
 *   union <form>   what either arm loads, as one list per request, for judge.ts -> judge-<form>/decisions.jsonl
 *   offers <form>  what either arm offers and nobody has rated yet -> judge-<form>-offers/decisions.jsonl
 *   f7 <form>      what the F7 arm loads or offers and nobody has rated yet -> judge-<form>-f7/decisions.jsonl
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, readJsonl, RESULTS } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';
import { CATEGORIES, EFFORT, MODEL, THEMES } from './plan.js';
import { ARMS, dirOf, outcome, type Form } from './replay.js';

const HERE = import.meta.dirname, FULL = 140;
const sha = (s: string) => createHash('sha256').update(`c23:${s}`).digest('hex');
const byHash = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
const write = (file: string, rows: object[]) => { writeFileSync(join(HERE, file), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); console.log(`${file}: ${rows.length}`); };
const [command, a, b] = process.argv.slice(2);

if (command === 'select') {
  const { embedder, nearest } = await import('./similar.js');
  const embed = await embedder();
  // Everything earlier studies routed: v4, C1 (seeds and expansions), the gold tasks, E25's everyday requests.
  const old = [];
  for (const [i, r] of readJsonl<{ request: string }>(join(DATA, 'seeds.jsonl')).entries()) old.push(await embed(`v4-${i + 1}`, r.request));
  for (const r of readJsonl<{ id: string; request: string }>(join(DATA, 'seeds-c1.jsonl'))) old.push(await embed(r.id, r.request));
  for (const [f, p] of [['requests.jsonl', 'v4x'], ['requests-c1.jsonl', 'c1x']] as const) for (const r of readJsonl<{ id: string; request: string }>(join(DATA, f))) old.push(await embed(`${p}-${r.id}`, r.request));
  for (const r of readJsonl<{ id: string; task: string }>(join(DATA, 'tasks.jsonl'))) old.push(await embed(r.id, r.task));
  for (const r of readJsonl<{ id: string; request: string }>(join(RESULTS, '2026-12-24-e25-evaluation', 'everyday.jsonl'))) old.push(await embed(`e25-${r.id}`, r.request));
  const kept: typeof old = [], removed: object[] = [], rows: object[] = [], closest: number[] = [];
  for (const [kind, name, count] of [...CATEGORIES.map(([n, c]) => ['seeded', n, c] as const), ...THEMES.map(([n]) => ['everyday', n, 10] as const)]) {
    let n = 0;
    const texts = (JSON.parse(readFileSync(join(HERE, 'raw', `${kind}-${name}.json`), 'utf8')) as string[]).map((t) => t.trim());
    // By hash, not in the order written: Codex wrote the short ones first, so dropping the last ones would drop the longest.
    for (const text of texts.sort((x, y) => sha(x).localeCompare(sha(y)))) {
      if (n === count) break;
      const item = await embed('', text), near = nearest(item, [...old, ...kept]);
      if (near.duplicate) { removed.push({ kind, name, request: text, near: near.id, jaccard: +near.jaccard.toFixed(2), cosine: +near.cosine.toFixed(3) }); continue; }
      const id = `c23-${kind === 'everyday' ? 'e-' : ''}${name}-${String(++n).padStart(2, '0')}`;
      item.id = id; kept.push(item); closest.push(near.cosine);
      rows.push({ id, category: kind === 'everyday' ? `everyday: ${name}` : name, kind, request: text, generatedBy: { backend: 'codex', model: MODEL, effort: EFFORT, family: 'openai' } });
    }
    if (n < count) throw new Error(`${kind} ${name}: only ${n} of ${count} left; write more`);
  }
  write('seeds.jsonl', rows); write('removed.jsonl', removed);
  closest.sort((x, y) => x - y);
  console.log(`closest earlier request, cosine: median ${closest[closest.length >> 1]!.toFixed(3)}, max ${closest.at(-1)!.toFixed(3)}`);
} else if (command === 'inputs') {
  const seeds = readJsonl<{ id: string; category: string; kind: string; request: string }>(join(HERE, 'seeds.jsonl'));
  const pickRow = ({ id, category, request }: { id: string; category: string; request: string }) => ({ id, category, request });
  write('short.jsonl', seeds.map(pickRow));
  const full = readJsonl<{ id: string; category: string; request: string }>(join(HERE, 'expand', 'requests.jsonl'));
  if (full.length !== 300) throw new Error(`${full.length} expansions, not 300`);
  write('full.jsonl', byHash(full).slice(0, FULL).map(pickRow));
} else if (command === 'repeat') write(b ?? 'repeat.jsonl', byHash(readJsonl<{ id: string }>(join(HERE, 'short.jsonl'))).slice(0, Number(a)));
else if (command === 'retry') write('retry.jsonl', readJsonl<SweepRow>(join(HERE, a!, 'decisions.jsonl')).filter((r) => !r.raw).map(({ id, category, request }) => ({ id, category, request })));
else if (command === 'merge') {
  const file = join(HERE, a!, 'decisions.jsonl'), first = join(HERE, a!, 'decisions-first.jsonl');
  if (existsSync(first)) throw new Error('already merged once: a fallback is rerun once');
  copyFileSync(file, first);
  const again = new Map(readJsonl<SweepRow>(join(b!, 'decisions.jsonl')).filter((r) => r.raw).map((r) => [r.id, r]));
  write(join(a!, 'decisions.jsonl'), readJsonl<SweepRow>(file).map((r) => (r.raw ? r : again.get(r.id) ?? r)));
  console.log(`${again.size} retries answered`);
} else if (command === 'union' || command === 'offers') {
  const form = a as Form, runs = [...ARMS.map((arm) => ({ arm, dir: dirOf(form, arm) })), ...(form === 'short' ? [{ arm: ARMS[1]!, dir: 'short-1.16.0-repeat' }] : [])];
  const rows = runs.map(({ dir }) => new Map(readJsonl<SweepRow>(join(HERE, dir, 'decisions.jsonl')).map((r) => [r.id, r])));
  const keys = (id: string, part: 'loaded' | 'offered') => [...new Set(runs.flatMap(({ arm }, i) => { const r = rows[i]!.get(id); return r?.raw ? outcome(r, arm.gate)[part] : []; }))].sort();
  const out = command === 'union' ? `judge-${form}` : `judge-${form}-offers`;
  mkdirSync(join(HERE, out), { recursive: true });
  if (existsSync(join(HERE, out, 'judge-verdicts.jsonl'))) throw new Error(`${out} has been judged already`);
  // Alphabetical and merged, so the judge cannot tell which system chose what.
  const merged = [...rows[0]!.values()].map((r) => ({ id: r.id, category: r.category, request: r.request, tier: 'medium', loaded: keys(r.id, 'loaded').map((key) => ({ key, fit: 0 })), offered: [], shortlist: [], costUsd: 0, ms: 0 }));
  if (command === 'union') write(join(out, 'decisions.jsonl'), merged);
  else {
    const blind = new Map(readJsonl<{ id: string; useful: string[] }>(join(HERE, `judge-${form}`, 'judge-blind.jsonl')).map((l) => [l.id, new Set(l.useful)]));
    write(join(out, 'decisions.jsonl'), merged.map((r) => { const loaded = new Set(r.loaded.map((p) => p.key)); return { ...r, loaded: keys(r.id, 'offered').filter((k) => !loaded.has(k) && !blind.get(r.id)!.has(k)).map((key) => ({ key, fit: 0 })) }; }).filter((r) => r.loaded.length));
  }
} else if (command === 'f7') {
  const rated = new Set(['', '-offers'].flatMap((x) => readJsonl<{ id: string; loaded: { key: string }[] }>(join(HERE, `judge-${a}${x}`, 'judge-verdicts.jsonl'))).flatMap((v) => v.loaded.map((l) => `${v.id} ${l.key}`)));
  for (const l of readJsonl<{ id: string; useful: string[] }>(join(HERE, `judge-${a}`, 'judge-blind.jsonl'))) for (const k of l.useful) rated.add(`${l.id} ${k}`);
  mkdirSync(join(HERE, `judge-${a}-f7`), { recursive: true });
  const runs = [`${a}-f7`, `${a}-1.13.0-again`].map((d) => join(HERE, d, 'decisions.jsonl')).filter((f) => existsSync(f)).map((f) => new Map(readJsonl<SweepRow>(f).filter((r) => r.raw).map((r) => [r.id, r])));
  write(join(`judge-${a}-f7`, 'decisions.jsonl'), [...runs[0]!.values()].map((r) => {
    const keys = [...new Set(runs.flatMap((run) => { const row = run.get(r.id); if (!row) return []; const o = outcome(row, ARMS[0]!.gate); return [...o.loaded, ...o.offered]; }))];
    return { id: r.id, category: r.category, request: r.request, tier: 'medium', loaded: keys.filter((k) => !rated.has(`${r.id} ${k}`)).sort().map((key) => ({ key, fit: 0 })), offered: [], shortlist: [], costUsd: 0, ms: 0 };
  }).filter((r) => r.loaded.length));
} else throw new Error('usage: study.ts select|inputs|repeat|retry|merge|union|offers|f7');
