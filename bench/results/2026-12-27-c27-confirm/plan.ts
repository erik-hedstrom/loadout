/** C27: which requests are written, in rounds, and the rules that are replayed on them. METHOD.md explains both. */
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readJsonl, splitOf } from '../../lib.js';
import { scanSecrets } from '../../redact.js';
import { CATEGORIES, THEMES } from '../2026-12-26-c23-confirm/plan.js';

/** Everyday requests (E25's themes) come first, 20 each. Then the categories, weighted towards those that needed a skill in C23 and C1. */
const EVERYDAY = Object.fromEntries(THEMES.map(([name]) => [name, 20]));
const STEERED = { apps: 60, media: 50, web: 60, backend: 40, data: 40, documents: 50 };
export const ROUNDS: Record<string, number>[] = [
  { apps: 60, media: 50, web: 60, backend: 45, data: 45, documents: 60, business: 30, science: 20, ml: 20, security: 20, devops: 20, integrations: 10, debug: 10, everyday: 10, writing: 10, productivity: 5, questions: 5 },
  STEERED,
  STEERED,
];
/** One Codex call writes at most this many. */
const BATCH = 30;
export const TARGET = { needed: 260, none: 340, noneEveryday: 100, least: 200 };

interface Job { file: string; kind: 'everyday' | 'seeded'; name: string; about: string; ids: string[] }
/** Every request has its id before it is written, and only ids of the test split are used (AGENTS.md, evaluation discipline). */
export function jobs(round: number): Job[] {
  const taken = new Map<string, number>(), out: Job[] = [];
  const add = (r: number, kind: Job['kind'], name: string, about: string, count: number) => {
    const prefix = `c27-${kind === 'everyday' ? 'e-' : ''}${name}`, ids: string[] = [];
    let n = taken.get(prefix) ?? 0;
    while (ids.length < count) { const id = `${prefix}-${String(++n).padStart(3, '0')}`; if (splitOf(id) === 'test') ids.push(id); }
    taken.set(prefix, n);
    if (r === round) for (let i = 0; i < count; i += BATCH) out.push({ file: `${r}-${prefix.slice(4)}-${i / BATCH + 1}`, kind, name, about, ids: ids.slice(i, i + BATCH) });
  };
  for (let r = 1; r <= round; r++) {
    if (r === 1) for (const [name, theme] of THEMES) add(r, 'everyday', name, theme, EVERYDAY[name]!);
    for (const [name, , gloss] of CATEGORIES) if (ROUNDS[r - 1]![name]) add(r, 'seeded', name, gloss, ROUNDS[r - 1]![name]!);
  }
  return out;
}

export const isEveryday = (id: string): boolean => id.startsWith('c27-e-');
/**
 * The requests to route, from the labelled ones in the order they are taken in. `none` leans on requests outside the everyday themes, and
 * those themes are only written in round 1, so another round is asked for when the others cannot fill it. After the last round a gap in
 * one kind is filled with the other.
 */
export function sample<T extends { id: string }>(needed: T[], none: T[], lastRound: boolean): T[] | 'another round' | 'stop' {
  const everyday = none.filter((r) => isEveryday(r.id)), other = none.filter((r) => !isEveryday(r.id));
  const others = TARGET.none - Math.min(TARGET.noneEveryday, everyday.length);
  if (!lastRound && (needed.length < TARGET.needed || other.length < others)) return 'another round';
  if (needed.length < TARGET.least) return 'stop';
  const filled = other.slice(0, others);
  return [...needed.slice(0, TARGET.needed), ...filled, ...everyday.slice(0, TARGET.none - filled.length)];
}

/** The real path of a folder that private prompts may be written to: outside every git checkout, whatever link or spelling leads there, and without links that lead out of it. */
export function privateFolder(folder: string): string {
  const real = realpathSync.native(folder);
  for (let dir = real; dir !== dirname(dir); dir = dirname(dir)) if (existsSync(join(dir, '.git'))) throw new Error('a folder for private prompts must be outside every git checkout');
  if (scanSecrets(real, []).length) throw new Error('a folder for private prompts must hold plain files only, no links');
  return real;
}

/** The labels in a study's folder must come from the library that is routed. */
export function checkLabels(folder: string, catalog: string): void {
  const file = join(folder, 'labels', 'judge-blind.jsonl');
  if (existsSync(file) && readJsonl<{ judge?: { catalog?: string } }>(file).some((l) => l.judge?.catalog !== catalog)) throw new Error('the labels were made with another library');
}

/** Whatever one of these shows is rated. The first two decide, the third is for information, the last is read only if the first passes. */
export const RULE = { none: 0.2, fit: 0.6 };
export const ARMS = [
  { name: 'today, 1.13.0', run: 'jev-1.13.0', policy: {} },
  { name: 'P60, 1.13.0', run: 'jev-1.13.0', policy: { promptRule: RULE } },
  { name: 'B50, 1.13.0', run: 'jev-1.13.0', policy: { promptRule: { none: 0.2, fit: 0.7 } } },
  { name: 'P60 with need 0.4, 1.16.0', run: 'jev-1.16.0', policy: { promptRule: RULE, need: 0.4 } },
];
