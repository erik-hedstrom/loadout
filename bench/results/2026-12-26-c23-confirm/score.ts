/**
 * C23: the decision rule of METHOD.md, from stored answers and ratings. No model calls.
 *   npx tsx bench/results/2026-12-26-c23-confirm/score.ts [study folder]
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { exactSignTest, readJsonl, wilson } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';
import { ARMS, dirOf, outcome, type Form, type Outcome } from './replay.js';
import { lossP, MARGIN, pairedInterval } from './stats.js';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : import.meta.dirname;
interface Blind { id: string; need: string; useful: string[] }
interface Verdict { id: string; loaded: { key: string; rating: string }[] }
type Rows = Map<string, SweepRow>;
type Rating = 'useful' | 'not' | 'unrated';

const read = (dir: string, model: string): Rows => {
  const list = readJsonl<SweepRow>(join(ROOT, dir, 'decisions.jsonl')), rows: Rows = new Map(list.map((r) => [r.id, r]));
  if (rows.size !== list.length) throw new Error(`${dir}: duplicate ids`);
  for (const r of list) {
    if (!r.raw) continue; // keyword fallback: reported below, not compared
    if (r.raw.model !== model) throw new Error(`${dir}: ${r.id} answered by ${r.raw.model}`);
    if (outcome(r, 0.5).loaded.join() !== r.loaded.map((p) => p.key).join()) throw new Error(`${dir}: ${r.id} does not replay to the stored loads`);
  }
  return rows;
};
const isEveryday = (id: string) => id.startsWith('c23-e-');
const pts = (x: number) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`;
const pc = (k: number, n: number) => `${k} of ${n} (${Math.round((100 * k) / n)}%, ${wilson(k, n)})`;

function load(form: Form) {
  const judge = (dir: string) => (existsSync(join(ROOT, dir, 'judge-verdicts.jsonl')) ? readJsonl<Verdict>(join(ROOT, dir, 'judge-verdicts.jsonl')) : []);
  const blind = new Map(readJsonl<Blind>(join(ROOT, `judge-${form}`, 'judge-blind.jsonl')).map((l) => [l.id, l]));
  // A rating given with the skill in view wins over the blind list, as in C17. The second pass rates only unrated skills.
  const ratings = new Map<string, string>();
  for (const v of [...judge(`judge-${form}-offers`), ...judge(`judge-${form}`)]) for (const l of v.loaded) ratings.set(`${v.id} ${l.key}`, l.rating);
  const rate = (id: string, key: string): Rating => { const r = ratings.get(`${id} ${key}`); return r ? (r === 'helpful' ? 'useful' : 'not') : blind.get(id)!.useful.includes(key) ? 'useful' : 'unrated'; };
  const runs = ARMS.map((arm) => read(dirOf(form, arm), arm.model));
  const all = [...runs[0]!.keys()];
  const ids = all.filter((id) => blind.has(id) && runs.every((r) => r.get(id)?.raw));
  return { form, blind, ratings, rate, runs, ids, all };
}
type Study = ReturnType<typeof load>;
type Test = (id: string, o: Outcome, counts: (r: Rating) => boolean) => boolean;
const study = { short: load('short'), full: load('full') };

const loads: Test = (_, o) => o.loaded.length > 0;
const shows: Test = (_, o) => o.loaded.length + o.offered.length > 0;
const injects: Test = (_, o) => o.injected !== undefined;
const makeTests = (s: Study) => ({
  usefulLoad: ((id, o, c) => o.loaded.some((k) => c(s.rate(id, k)))) as Test,
  usefulShown: ((id, o, c) => [...o.loaded, ...o.offered].some((k) => c(s.rate(id, k)))) as Test,
  usefulInjected: ((id, o, c) => o.injected !== undefined && c(s.rate(id, o.injected))) as Test,
});
const strict = (r: Rating) => r === 'useful', generous = (r: Rating) => r !== 'not';

function compare(s: Study, ids: string[], test: Test, counts = strict, candidateGate = ARMS[1]!.gate) {
  let both = 0, gained = 0, lost = 0, neither = 0;
  for (const id of ids) {
    const control = test(id, outcome(s.runs[0]!.get(id)!, ARMS[0]!.gate), counts), now = test(id, outcome(s.runs[1]!.get(id)!, candidateGate), counts);
    if (control && now) both++; else if (now) gained++; else if (control) lost++; else neither++;
  }
  return { n: ids.length, control: both + lost, now: both + gained, gained, lost, p: exactSignTest(gained, lost), ...pairedInterval(both, gained, lost, neither) };
}
type Result = ReturnType<typeof compare>;
const row = (label: string, r: Result, verdict = '') => console.log(`| ${label} | ${pc(r.control, r.n)} | ${pc(r.now, r.n)} | ${r.gained} / ${r.lost}, p = ${r.p.toFixed(3)} | ${pts(r.diff)} (${pts(r.low)} to ${pts(r.high)}) | ${verdict} |`);
const head = () => { console.log('| | 1.13.0, gate 0.5 | 1.16.0, gate 0.3 | Gained / lost | Difference in points (95%) | |'); console.log('|---|---|---|---|---|---|'); };
const split = (s: Study) => {
  const seeded = s.ids.filter((id) => !isEveryday(id)), everyday = s.ids.filter(isEveryday);
  return { seeded, everyday, need: seeded.filter((id) => s.blind.get(id)!.need !== 'none'), none: seeded.filter((id) => s.blind.get(id)!.need === 'none') };
};

console.log('# C23 scores\n');
for (const s of Object.values(study)) {
  const g = split(s);
  console.log(`- ${s.form}: ${s.all.length} requests, ${s.ids.length} compared (${s.all.filter((id) => !s.blind.has(id)).length} without a blind label; keyword fallbacks ${s.runs.map((r) => [...r.values()].filter((x) => !x.raw).length).join(' and ')}). Need a skill: ${g.need.length} of ${g.seeded.length}. Everyday: ${g.everyday.length}, of which the judge says ${g.everyday.filter((id) => s.blind.get(id)!.need !== 'none').length} need one.`);
}

// --- The rule -------------------------------------------------------------------------------------
const S = split(study.short), F = split(study.full), T = makeTests(study.short), TF = makeTests(study.full);
const none = [...S.none, ...S.everyday];
let passed = true, worse = false;
const check = (label: string, results: [string, Result][], ok: (r: Result) => boolean, bad: (r: Result) => boolean) => {
  const all = results.every(([, r]) => ok(r));
  passed &&= all; worse ||= results.every(([, r]) => bad(r));
  results.forEach(([how, r]) => row(`${label}${how}`, r, ok(r) ? 'pass' : 'fail'));
};
console.log('\n## The rule, short form\n'); head();
const noLoss = (r: Result) => r.low > -MARGIN.useful, lost = (r: Result) => r.high < 0;
const twice = (test: Test): [string, Result][] => [['', compare(study.short, S.need, test)], [', unrated counted as useful', compare(study.short, S.need, test, generous)]];
check('1. Skill needed: useful skill loaded', twice(T.usefulLoad), noLoss, lost);
check('2. None needed: something loaded', [['', compare(study.short, none, loads)]], (r) => r.high < MARGIN.needless, (r) => r.low > 0);
check('3. Skill needed: useful skill loaded or offered', twice(T.usefulShown), noLoss, lost);
check('4. Skill needed: useful skill injected', twice(T.usefulInjected), noLoss, lost);
console.log('\n## The guard, full-length form\n'); head();
let vetoed = false;
for (const [label, test] of [['useful skill loaded', TF.usefulLoad], ['useful skill loaded or offered', TF.usefulShown], ['useful skill injected', TF.usefulInjected]] as const) {
  const r = compare(study.full, F.need, test), oneSided = lossP(r.gained, r.lost), veto = oneSided < 0.05;
  vetoed ||= veto;
  row(`5. Skill needed: ${label}`, r, `${veto ? 'veto' : 'no veto'}, one-sided p = ${oneSided.toFixed(3)}`);
}
console.log(`\n**Rule: ${passed && !vetoed ? 'switch' : 'do not switch'}.** Checks 1 to 4 ${passed ? 'pass' : 'do not all pass'}; the guard ${vetoed ? 'vetoes' : 'does not veto'}; ${worse || vetoed ? 'a loss is shown' : 'no loss is shown'}.`);

// --- Reported beside the rule ---------------------------------------------------------------------
console.log('\n## Beside the rule\n'); head();
row('Short, everyday: something loaded', compare(study.short, S.everyday, loads));
row('Short, none needed by the judge (300 only): something loaded', compare(study.short, S.none, loads));
row('Short, none needed, without the everyday ones the judge gives a skill: something loaded', compare(study.short, none.filter((id) => study.short.blind.get(id)!.need === 'none'), loads));
row('Short, none needed: something loaded or offered', compare(study.short, none, shows));
row('Short, none needed: something injected', compare(study.short, none, injects));
row('Short, skill needed: anything injected', compare(study.short, S.need, injects));
row('Full-length, skill needed: anything injected', compare(study.full, F.need, injects));
for (const [label, test] of [['useful skill loaded', TF.usefulLoad], ['useful skill loaded or offered', TF.usefulShown], ['useful skill injected', TF.usefulInjected]] as const) row(`Full-length, skill needed: ${label}, unrated counted as useful`, compare(study.full, F.need, test, generous));
row('Full-length, none needed: something loaded', compare(study.full, F.none, loads));

console.log('\n## Loaded skills by rating\n\n| Form, arm | Loads | Useful | Misleading | Unrated | Offers unrated |\n|---|---:|---|---|---:|---:|');
for (const s of Object.values(study)) ARMS.forEach((arm, i) => {
  const out = s.ids.map((id) => ({ id, o: outcome(s.runs[i]!.get(id)!, arm.gate) })), l = out.flatMap(({ id, o }) => o.loaded.map((k) => ({ id, k })));
  console.log(`| ${s.form}, ${arm.name} | ${l.length} | ${pc(l.filter(({ id, k }) => s.rate(id, k) === 'useful').length, l.length)} | ${pc(l.filter(({ id, k }) => s.ratings.get(`${id} ${k}`) === 'misleading').length, l.length)} | ${l.filter(({ id, k }) => s.rate(id, k) === 'unrated').length} | ${out.flatMap(({ id, o }) => o.offered.filter((k) => s.rate(id, k) === 'unrated')).length} |`);
});

if (existsSync(join(ROOT, 'short-1.16.0-repeat', 'decisions.jsonl'))) {
  const again = read('short-1.16.0-repeat', ARMS[1]!.model), first = study.short.runs[1]!, ids = [...again.keys()].filter((id) => again.get(id)!.raw && first.get(id)?.raw);
  const same = (f: (o: Outcome) => string) => pc(ids.filter((id) => f(outcome(first.get(id)!, 0.3)) === f(outcome(again.get(id)!, 0.3))).length, ids.length);
  console.log(`\n## Second 1.16.0 run, short form\n\nSame loaded set: ${same((o) => [...o.loaded].sort().join())}. Same loaded or offered set: ${same((o) => [...o.loaded, ...o.offered].sort().join())}. Same injection: ${same((o) => o.injected ?? '')}. Same answer to "something loaded": ${same((o) => String(o.loaded.length > 0))}.`);
}

console.log('\n## Other gates for 1.16.0, exploratory (short form; not part of the rule)\n\n| Gate | Useful loaded | Something loaded, none needed | Useful loaded or offered | Useful injected |\n|---:|---|---|---|---|');
for (const gate of [0, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5]) {
  const n = (ids: string[], test: Test) => { const r = compare(study.short, ids, test, strict, gate); return `${pc(r.now, r.n)}, ${r.gained} / ${r.lost}`; };
  console.log(`| ${gate} | ${n(S.need, T.usefulLoad)} | ${n(none, loads)} | ${n(S.need, T.usefulShown)} | ${n(S.need, T.usefulInjected)} |`);
}

console.log('\n## Tokens and time per decision\n\n| Run | Decisions | Jev input tokens, mean | p50 | $ per 1,000 decisions at $0.021 / $0.042 per million | ms p50 / p95 |\n|---|---:|---:|---:|---|---|');
const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1]!;
let total = 0;
for (const [dir, model] of [['short-1.13.0', 'jev-1.13.0'], ['short-1.16.0', 'jev-1.16.0'], ['short-1.16.0-repeat', 'jev-1.16.0'], ['full-1.13.0', 'jev-1.13.0'], ['full-1.16.0', 'jev-1.16.0']] as const) {
  if (!existsSync(join(ROOT, dir, 'decisions.jsonl'))) continue;
  const rows = [...read(dir, model).values()].filter((r) => r.raw), tokens = rows.map((r) => r.raw!.wide.inputTokens! + r.raw!.close.inputTokens!), sum = tokens.reduce((x, y) => x + y, 0), mean = sum / rows.length;
  total += (sum / 1e6) * (model === 'jev-1.16.0' ? 0.021 : 0.042);
  console.log(`| ${dir} | ${rows.length} | ${mean.toFixed(0)} | ${q(tokens, 0.5)} | $${(mean * 0.021 / 1000).toFixed(2)} / $${(mean * 0.042 / 1000).toFixed(2)} | ${q(rows.map((r) => r.ms), 0.5)} / ${q(rows.map((r) => r.ms), 0.95)} |`);
}
console.log(`\nJev cost of these runs at the 2026-12-26 prices: $${total.toFixed(3)} (answered requests only).`);
