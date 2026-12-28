/** C5: which requests are written, how many are routed, and what the new search has to pass. METHOD.md explains all of it. */
import type { pairedInterval } from '../../lib.js';
import { splitOf } from '../../lib.js';
import { CATEGORIES, THEMES } from '../2026-12-26-c23-confirm/plan.js';

/** Requests routed: that need a skill, and that need none, of these from the everyday themes. */
export const NEEDED = 180, NONE = 250, NONE_EVERYDAY = 60;
/** Fewer than this many that need a skill after the last round, and the study stops. */
export const LEAST = 140;
/** The new search shows nothing when Jev thinks it likelier than not that no skill is needed. */
export const NONE_LIMIT = 0.5;
export const CANDIDATES = { today: 200, whole: 1000 };
type Interval = ReturnType<typeof pairedInterval>;
export const passes = {
  useful: (p: Pick<Interval, 'low'>) => p.low > 0,
  needless: (p: Pick<Interval, 'high'>) => p.high < 0.05,
};

/** The categories that needed a skill most often in C27, and in round 1 also E25's everyday themes. */
export const ROUNDS: Record<string, number>[] = [{ documents: 75, apps: 90, web: 90, media: 40, data: 35 }, { documents: 45, apps: 45, web: 45 }];
const EVERYDAY_EACH = 12, BATCH = 30;
interface Job { file: string; kind: 'everyday' | 'seeded'; name: string; about: string; ids: string[] }
/** Every request has its id before it is written, and only ids of the test split are used (AGENTS.md, evaluation discipline). */
export function jobs(round: number): Job[] {
  const taken = new Map<string, number>(), out: Job[] = [];
  const add = (r: number, kind: Job['kind'], name: string, about: string, count: number) => {
    const prefix = `c5-${kind === 'everyday' ? 'e-' : ''}${name}`, ids: string[] = [];
    let n = taken.get(prefix) ?? 0;
    while (ids.length < count) { const id = `${prefix}-${String(++n).padStart(3, '0')}`; if (splitOf(id) === 'test') ids.push(id); }
    taken.set(prefix, n);
    if (r === round) for (let i = 0; i < count; i += BATCH) out.push({ file: `${r}-${prefix.slice(3)}-${i / BATCH + 1}`, kind, name, about, ids: ids.slice(i, i + BATCH) });
  };
  for (let r = 1; r <= round; r++) {
    if (r === 1) for (const [name, theme] of THEMES) add(r, 'everyday', name, theme, EVERYDAY_EACH);
    for (const [name, , gloss] of CATEGORIES) if (ROUNDS[r - 1]![name]) add(r, 'seeded', name, gloss, ROUNDS[r - 1]![name]!);
  }
  return out;
}

export const isEveryday = (id: string): boolean => id.startsWith('c5-e-');
/** From the labelled requests, in the order they are taken in. */
export function sample<T extends { id: string }>(needed: T[], none: T[], lastRound: boolean): T[] | 'another round' | 'stop' {
  if (needed.length < NEEDED && !lastRound) return 'another round';
  if (needed.length < LEAST) return 'stop';
  const everyday = none.filter((r) => isEveryday(r.id)).slice(0, NONE_EVERYDAY), other = none.filter((r) => !isEveryday(r.id)).slice(0, NONE - everyday.length);
  return [...needed.slice(0, NEEDED), ...other, ...everyday];
}
