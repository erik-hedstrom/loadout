/**
 * C5, after the scores: where the useful and the misleading skills are, among the ones Loadout loads or among the ones it only offers. It also
 * counts the marks a second time, from the stored lists and without bench/score.ts. $0. Chosen after the result was seen, so it tests nothing.
 *   npx tsx breakdown.ts > breakdown.md
 */
import { join } from 'node:path';
import { readJsonl } from '../../lib.js';
import { NONE_LIMIT } from './plan.js';

interface Routed { loaded: { key: string }[]; offered: { key: string }[]; raw: { wide: { pick: Record<string, number> } } }
type Place = 'loaded' | 'offered';
const read = <T>(...path: string[]) => readJsonl<T>(join(import.meta.dirname, ...path));
const answers = read<{ id: string; today: Routed; whole: Routed }>('answers.jsonl'), need = new Map(read<{ id: string; need: string }>('labels', 'judge-blind.jsonl').map((l) => [l.id, l.need]));
const ratings = new Map<string, string>();
for (const v of read<{ id: string; loaded: { key: string; rating: string }[] }>('ratings', 'judge-verdicts.jsonl')) for (const { key, rating } of v.loaded) if (!ratings.has(`${v.id} ${key}`)) ratings.set(`${v.id} ${key}`, rating);

interface Shown { id: string; key: string; place: Place; rating: string }
const list = (id: string, r: Routed, limit: number): Shown[] => (r.raw.wide.pick.no_skill_needed ?? 0) > limit ? []
  : (['loaded', 'offered'] as const).flatMap((place) => r[place].map(({ key }) => ({ id, key, place, rating: ratings.get(`${id} ${key}`)! })));
const today = answers.flatMap((a) => list(a.id, a.today, 1)), whole = answers.flatMap((a) => list(a.id, a.whole, NONE_LIMIT));

const requests = (shown: Shown[], of: (s: Shown) => boolean) => new Set(shown.filter(of).map((s) => s.id)), needed = (s: Shown) => need.get(s.id) !== 'none';
const ROWS: [string, (s: Shown) => boolean][] = [
  ['Useful skill, needed', (s) => needed(s) && s.rating === 'helpful'],
  ['Anything, none needed', (s) => !needed(s)],
  ['Misleading skill, all', (s) => s.rating === 'misleading'],
];
console.log(`# C5: loaded or only offered\n\nWritten by breakdown.ts after the scores. It was chosen when the result was known: a reason for a new test, not a result.\n\nRequests with, today → whole library with limit ${NONE_LIMIT} (gained / lost):\n\n| | Loaded or offered | Loaded |\n|---|---|---|`);
for (const [name, of] of ROWS) {
  const cell = (at: (s: Shown) => boolean) => { const a = requests(today, (s) => of(s) && at(s)), b = requests(whole, (s) => of(s) && at(s)); return `${a.size} → ${b.size} (${[...b].filter((id) => !a.has(id)).length} / ${[...a].filter((id) => !b.has(id)).length})`; };
  console.log(`| ${name} | ${cell(() => true)} | ${cell((s) => s.place === 'loaded')} |`);
}
const before = new Set(today.map((s) => `${s.id} ${s.key}`)), added = whole.filter((s) => !before.has(`${s.id} ${s.key}`)), n = (place: Place, rating: string) => added.filter((s) => s.place === place && s.rating === rating).length;
console.log(`\nSkills that only the whole library shows, by the judge's rating:\n\n| | Helpful | Neutral | Misleading |\n|---|---:|---:|---:|`);
for (const place of ['loaded', 'offered'] as const) console.log(`| ${place} | ${['helpful', 'neutral', 'misleading'].map((rating) => n(place, rating)).join(' | ')} |`);
const length = (shown: Shown[]) => (shown.length / requests(shown, () => true).size).toFixed(1);
console.log(`\nSkills per list, where there is one: ${length(today)} → ${length(whole)}.`);
