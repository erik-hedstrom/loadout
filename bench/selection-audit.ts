/**
 * Where do irrelevant loads come from (backlog C4)? Replays `decide()` on the Jev answers stored in saved
 * sweeps and splits loads and misses by judge rating, load rule, category and run. Then it applies one rule
 * that was fixed before its effect was seen: a selected skill loads only if its own stored `specific` answer
 * is at least 0.5. No model calls.
 *
 *   npx tsx bench/selection-audit.ts [--out report.md] <judged sweep dir> <sweep dir> ...
 *
 * The first directory supplies the blind labels and adjudicated ratings. There is no split option: C4 may tune
 * on dev, and test rows are not scored until there is a change to report (AGENTS.md).
 */
import { assertNoSecrets, heldSecrets, benchmarkFailure, redact } from './redact.js';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG, loadConfig, resolveApiKey } from '../src/config.js';
import { capabilityKey } from '../src/library.js';
import { decide, policyFrom, type Policy } from '../src/route.js';
import type { Capability, ScoredCapability } from '../src/types.js';
import { auc, exactSignTest, isEntry, readJsonl } from './lib.js';
import { candidate, median, pct, readSweeps } from './need-audit.js';
import type { Pick_, SweepRow } from './sweep.js';

/** The midpoint of a yes/no answer. Trying other values here would be tuning on 99 used requests. */
const SPECIFIC = 0.5;
/** More requests than this losing a useful load is a NO-GO, whatever the benefit. */
const MAX_HARM = 1;

const RATINGS = ['helpful', 'neutral', 'misleading', 'unrated'] as const;
type Rating = (typeof RATINGS)[number];
interface Verdict { id: string; loaded: { key: string; rating: Exclude<Rating, 'unrated'> }[] }
interface Load { key: string; rating: Rating; specific: number; path: string; inject: boolean }

const policy = policyFrom(DEFAULT_CONFIG);

/** The stored decision replayed, and the same answers with the rule. Throws unless the replay is exact. */
function replay(row: SweepRow, rate: (key: string) => Rating) {
  const raw = row.raw;
  if (!raw) throw new Error(`no Jev answers to replay for ${row.id}`);
  const keys = new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])]));
  const option = new Map([...keys].map(([k, c]) => [c, k])); // Jev's answers use option keys, the judge library keys
  const run = (change: Partial<Policy> = {}) => decide(raw, keys, { ...policy, ...change });
  const now = run();
  const show = (xs: [key: string, inject?: string][]) => xs.map(([key, inject]) => `${key} ${inject ?? ''}`).join('\n');
  const stored = (xs: Pick_[]) => show(xs.map((p) => [p.key, p.inject]));
  const replayed = (xs: ScoredCapability[]) => show(xs.map((s) => [capabilityKey(s.capability), s.inject]));
  if (replayed(now.selected) !== stored(row.loaded) || replayed(now.suggested) !== stored(row.offered)) throw new Error(`replay differs from the stored decision for ${row.id}`);

  // Each load rule alone, uncapped, so a skill's path does not depend on what else was selected.
  const alone = (change: Partial<Policy>) => new Set(run({ ...change, maxSkills: keys.size }).selected.map((s) => s.capability));
  const exact = alone({ winner: undefined }), winner = alone({ minShare: Infinity });
  const specific = (c: Capability) => {
    const p = raw.close.specific?.[option.get(c)!];
    if (typeof p !== 'number') throw new Error(`no specificity answer for ${option.get(c)} in ${row.id}`);
    return p;
  };
  const load = (s: ScoredCapability): Load => ({
    key: capabilityKey(s.capability), rating: rate(capabilityKey(s.capability)), specific: specific(s.capability),
    path: !winner.has(s.capability) ? 'exact only' : exact.has(s.capability) ? 'both' : 'winner only', inject: s.inject !== undefined,
  });
  // Filter before the skill cap, as decide() would, and never edit the answers: the need gate reads them too.
  const kept = run({ maxSkills: keys.size }).selected.filter((s) => specific(s.capability) >= SPECIFIC).slice(0, policy.maxSkills);
  const isKept = new Set(kept.map((s) => s.capability));
  const offered = now.quiet ? [] : now.scored.filter((s) => !isKept.has(s.capability) && s.p >= policy.show).slice(0, policy.maxShown);
  return {
    quiet: now.quiet, shortlist: [...keys.values()].map(capabilityKey), offered: row.offered.map((p) => p.key),
    before: now.selected.map(load), after: kept.map(load), offeredAfter: offered.map((s) => capabilityKey(s.capability)),
  };
}

export function selectionAudit(judged: string, others: string[]): string {
  const dirs = [judged, ...others];
  const { labels, runs, ids } = readSweeps(join(judged, 'judge-blind.jsonl'), dirs, 'dev');
  const verdicts = readJsonl<Verdict>(join(judged, 'judge-verdicts.jsonl'));
  const ratings = new Map(verdicts.map((v) => [v.id, new Map(v.loaded.map((l) => [l.key, l.rating]))]));
  if (ratings.size !== verdicts.length) throw new Error('duplicate request ID in judge-verdicts.jsonl');

  const requests = ids.map((id) => {
    const { need, useful: listed } = labels.get(id)!, rated = ratings.get(id);
    // As judge.ts --offline: a rating given with the router's choice in view overrides the blind list.
    const rate = (key: string): Rating => rated?.get(key) ?? (listed.includes(key) ? 'helpful' : 'unrated');
    const useful = [...new Set([...listed, ...(rated?.keys() ?? [])])].filter((k) => rate(k) === 'helpful');
    return { id, need, listed, useful, category: runs[0]!.get(id)!.category, rows: runs.map((run) => replay(run.get(id)!, rate)) };
  });
  type Request = (typeof requests)[number];
  type Row = Request['rows'][number];
  type Arm = 'before' | 'after';

  const rowsOf = (set: Request[]) => set.flatMap((r) => r.rows);
  const loadsOf = (set: Request[], arm: Arm = 'before') => rowsOf(set).flatMap((r) => r[arm]);
  const count = (loads: Load[], rating: Rating) => loads.filter((l) => l.rating === rating).length;
  const covered = (loads: Load[]) => loads.some((l) => l.rating === 'helpful');
  const none = requests.filter((r) => r.need === 'none'), needed = requests.filter((r) => r.need !== 'none');
  const runsWhere = (r: Request, test: (row: Row) => boolean) => r.rows.filter(test).length;
  const useful = (loads: Load[], unrated: boolean) => count(loads, 'helpful') + (unrated ? count(loads, 'unrated') : 0);
  const needless = (set: Request[], arm: Arm) => pct(rowsOf(set.filter((r) => r.need === 'none')).filter((r) => r[arm].length).length, rowsOf(set.filter((r) => r.need === 'none')).length);
  const coverage = (set: Request[], arm: Arm) => pct(rowsOf(set.filter((r) => r.need !== 'none')).filter((r) => covered(r[arm])).length, rowsOf(set.filter((r) => r.need !== 'none')).length);
  const all = loadsOf(requests), kept = loadsOf(requests, 'after');
  // One entry per (request, skill): repeated runs are not independent evidence.
  const pairs = requests.flatMap((r) => {
    const loads = loadsOf([r]);
    return [...new Set(loads.map((l) => l.key))].map((key) => {
      const seen = loads.filter((l) => l.key === key);
      return { id: r.id, need: r.need, key, rating: seen[0]!.rating, paths: [...new Set(seen.map((l) => l.path))], runs: seen.length, specific: seen.reduce((sum, l) => sum + l.specific, 0) / seen.length };
    });
  });

  const lines = [
    '# Selection audit (dev split)', '',
    `\`decide()\` replayed on stored answers for ${ids.length} dev requests in ${dirs.length} runs: ${dirs.join(', ')}. Labels and ratings: ${judged}. ` +
      `The replay reproduces the stored loads, their order, the offers and the injection flags in all ${ids.length * dirs.length} rows (it stops otherwise).`, '',
    `Judge labels: ${(['essential', 'helpful', 'none'] as const).map((n) => `${requests.filter((r) => r.need === n).length} ${n}`).join(', ')}. ` +
      'A rating the judge gave with the first run\'s loads in view overrides its blind list. "Unrated" loads are neither on the blind list nor rated afterwards; they are not counted as harmful. ' +
      'Intervals are 95% Wilson; pooled rows repeat the same requests, so pooled intervals are optimistic.', '',
    '## Per run', '', '| Run | Loads | Helpful / neutral / misleading / unrated | Needed requests with a useful load | None requests with a load |', '|---|---:|---|---|---|',
    ...dirs.map((_, i) => {
      const run = requests.map((r) => ({ ...r, rows: [r.rows[i]!] })), loads = loadsOf(run);
      return `| ${i + 1} | ${loads.length} | ${RATINGS.map((s) => count(loads, s)).join(' / ')} | ${coverage(run, 'before')} | ${needless(run, 'before')} |`;
    }),
    '', `Known-useful / all loads: ${pct(useful(all, false), all.length)} with unrated counted not useful, ${pct(useful(all, true), all.length)} counted useful. ` +
      `On the blind list alone: ${requests.reduce((n, r) => n + loadsOf([r]).filter((l) => r.listed.includes(l.key)).length, 0)}/${all.length}.`,
    '', '## Loads by rule (pooled)', '',
    'Exact: P(exact) and share pass. Winner: the close comparison\'s winner passes on share and expected fit.', '',
    '| Rule passed | Loads | Helpful | Neutral | Misleading | Unrated | On none requests | Injected | Distinct pairs: helpful / neutral / misleading / unrated |', '|---|---:|---:|---:|---:|---:|---:|---:|---|',
    ...['exact only', 'winner only', 'both'].map((path) => {
      const loads = all.filter((l) => l.path === path);
      return `| ${path} | ${loads.length} | ${RATINGS.map((s) => count(loads, s)).join(' | ')} | ${loadsOf(none).filter((l) => l.path === path).length} | ${loads.filter((l) => l.inject).length} | ${RATINGS.map((s) => pairs.filter((p) => p.paths.includes(path) && p.rating === s).length).join(' / ')} |`;
    }),
  ];
  const injected = all.filter((l) => l.inject);
  lines.push('', `Injected loads: ${injected.length} (${RATINGS.map((s) => `${count(injected, s)} ${s}`).join(', ')}); on none requests: ${loadsOf(none).filter((l) => l.inject).length}.`);

  const stage = (r: Request, row: Row) => {
    const has = (keys: string[]) => r.useful.some((k) => keys.includes(k));
    if (!r.useful.length) return 'no useful skill left after adjudication';
    if (row.quiet) return has(row.shortlist) ? 'gate quiet, useful skill shortlisted' : 'gate quiet, useful skill not shortlisted';
    return has(row.offered) ? 'offered, not loaded' : has(row.shortlist) ? 'shortlisted, below both load rules' : 'not shortlisted';
  };
  const missed = needed.flatMap((r) => r.rows.filter((row) => !covered(row.before)).map((row) => ({ need: r.need, stage: stage(r, row) })));
  lines.push(
    '', '## Needed requests without a useful load (pooled rows)', '', '| Where the useful skill stopped | Helpful | Essential |', '|---|---:|---:|',
    ...['gate quiet, useful skill shortlisted', 'gate quiet, useful skill not shortlisted', 'offered, not loaded', 'shortlisted, below both load rules', 'not shortlisted', 'no useful skill left after adjudication']
      .map((s) => `| ${s} | ${missed.filter((m) => m.stage === s && m.need === 'helpful').length} | ${missed.filter((m) => m.stage === s && m.need === 'essential').length} |`),
    '', '## Business and web (pooled rows; few requests, so counts first)', '',
    '| Category | Requests (needed) | Loads | Helpful / neutral / misleading / unrated | Needed requests with a useful load | None requests with a load |', '|---|---:|---:|---|---|---|',
    ...([['business', (c) => c === 'business'], ['web', (c) => c === 'web'], ['all others', (c) => c !== 'business' && c !== 'web']] as [string, (c: string) => boolean][]).map(([name, is]) => {
      const set = requests.filter((r) => is(r.category)), loads = loadsOf(set);
      return `| ${name} | ${set.length} (${set.filter((r) => r.need !== 'none').length}) | ${loads.length} | ${RATINGS.map((s) => count(loads, s)).join(' / ')} | ${coverage(set, 'before')} | ${needless(set, 'before')} |`;
    }),
  );

  const tally = (set: Request[], test: (row: Row) => boolean) => `${set.filter((r) => runsWhere(r, test) === dirs.length).length} in every run, ${set.filter((r) => { const n = runsWhere(r, test); return n > 0 && n < dirs.length; }).length} in some, of ${set.length}`;
  const sameSet = requests.filter((r) => new Set(r.rows.map((row) => row.before.map((l) => l.key).sort().join('\n'))).size === 1).length;
  lines.push(
    '', '## Stability across runs', '',
    `- Same loaded set in every run: ${pct(sameSet, requests.length)}.`,
    `- None requests with a load: ${tally(none, (row) => row.before.length > 0)}.`,
    `- Needed requests without a useful load: ${tally(needed, (row) => !covered(row.before))}.`,
    `- Distinct request and skill pairs: ${pairs.length} (${RATINGS.map((s) => `${pairs.filter((p) => p.rating === s).length} ${s}`).join(', ')}); loaded in every run: ${pairs.filter((p) => p.runs === dirs.length).length}.`,
  );

  lines.push(
    '', '## Loads not known to be useful, one line per request and skill', '', '| Request | Judge: need | Skill | Rating | Rule passed | Runs |', '|---|---|---|---|---|---:|',
    ...pairs.filter((p) => p.rating !== 'helpful').map((p) => `| ${p.id} | ${p.need} | ${p.key} | ${p.rating} | ${p.paths.join(', ')} | ${p.runs}/${dirs.length} |`),
  );

  const usefulRuns = (r: Request, arm: Arm) => runsWhere(r, (row) => covered(row[arm])), loadedRuns = (r: Request, arm: Arm) => runsWhere(r, (row) => row[arm].length > 0);
  const lostUseful = (r: Request) => usefulRuns(r, 'before') - usefulRuns(r, 'after'), lostLoad = (r: Request) => loadedRuns(r, 'before') - loadedRuns(r, 'after');
  const harm = requests.filter((r) => lostUseful(r) > 0);
  const benefit = none.filter((r) => lostLoad(r) > 0 && !harm.includes(r));
  const dropped = (r: Request) => r.rows.flatMap((row) => row.before.filter((l) => !row.after.some((k) => k.key === l.key)).map((l) => ({ ...l, id: r.id, offered: row.offeredAfter.includes(l.key) })));
  const removed = requests.flatMap(dropped);
  const essentialLost = requests.filter((r) => r.need === 'essential').flatMap(dropped).filter((l) => l.rating === 'helpful');
  const names = (xs: string[]) => (xs.length ? ` (${[...new Set(xs)].join(', ')})` : '');
  const signs = (set: Request[], lost: (r: Request) => number) => `${set.length} request${set.length === 1 ? '' : 's'}${names(set.map((r) => `${r.id} ${lost(r)}/${dirs.length}`))}`;
  const p = exactSignTest(benefit.length, harm.length);
  const answers = (is: Rating[]) => pairs.filter((x) => is.includes(x.rating)).map((x) => x.specific).sort((a, b) => a - b);
  const good = answers(['helpful']), bad = answers(['neutral', 'misleading']);
  const rises = [false, true].every((unrated) => kept.length > 0 && useful(kept, unrated) / kept.length > useful(all, unrated) / all.length);
  const checks: [string, boolean][] = [
    ['No known-useful load removed from an essential request', essentialLost.length === 0],
    [`Harm in at most ${MAX_HARM} request`, harm.length <= MAX_HARM],
    [`Benefit exceeds harm, exact sign test p < 0.05 (p = ${p.toFixed(3)})`, benefit.length > harm.length && p < 0.05],
    ['Load precision rises with unrated counted not useful and counted useful', rises],
  ];
  const both = (f: (arm: Arm) => string) => `${f('before')} | ${f('after')}`;
  lines.push(
    '', `## Counterfactual: load only when the skill's own \`specific\` ≥ ${SPECIFIC}`, '',
    'Rule and criteria were fixed before this table was computed; this audit tries no other value.', '',
    '| | Current | With the rule |', '|---|---|---|',
    `| Needed requests with a useful load | ${both((arm) => coverage(requests, arm))} |`,
    `| None requests with a load | ${both((arm) => needless(requests, arm))} |`,
    `| Useful loads, unrated counted not useful | ${both((arm) => pct(useful(loadsOf(requests, arm), false), loadsOf(requests, arm).length))} |`,
    `| Useful loads, unrated counted useful | ${both((arm) => pct(useful(loadsOf(requests, arm), true), loadsOf(requests, arm).length))} |`,
    `| Injected loads | ${both((arm) => String(loadsOf(requests, arm).filter((l) => l.inject).length))} |`,
    '', '| Effect | |', '|---|---|',
    `| Loads removed | ${removed.length} of ${all.length} |`,
    `| … by rating | ${RATINGS.map((s) => `${count(removed, s)} ${s}`).join(', ')} |`,
    `| … by rule passed | ${['exact only', 'winner only', 'both'].map((path) => `${removed.filter((l) => l.path === path).length} ${path}`).join(', ')} |`,
    `| … still offered to the agent | ${removed.filter((l) => l.offered).length} |`,
    '', 'Per request, over the runs (the fraction is how many runs changed):', '',
    `- Benefit: ${signs(benefit, lostLoad)}. A none request loads nothing in more runs and loses no known-useful load.`,
    `- Harm: ${signs(harm, lostUseful)}. A request keeps no known-useful load in more runs.`,
    `- On the blind need label alone (the first version of these conditions): benefit ${none.filter((r) => lostLoad(r) > 0).length}, harm ${needed.filter((r) => lostUseful(r) > 0).length}.`,
    `- Useful loads removed from essential requests: ${essentialLost.length}${names(essentialLost.map((l) => `${l.id} ${l.key}`))}.`,
    `- Known-useful pairs removed in some run: ${names(removed.filter((l) => l.rating === 'helpful').map((l) => `${l.id} ${l.key}`)).trim() || 'none'}.`,
    `- AUC of \`specific\` for known-useful against neutral or misleading loads, one mean per request and skill: ${auc(good, bad).toFixed(3)} (${good.length} against ${bad.length}; medians ${median(good).toFixed(2)} and ${median(bad).toFixed(2)}).`,
    '', '| Condition for a later fresh evaluation | Met |', '|---|---|', ...checks.map(([name, ok]) => `| ${name} | ${ok ? 'yes' : 'no'} |`), '',
    checks.every(([, ok]) => ok) ? '**GO** to a fresh blinded evaluation, not to a policy change.' : '**NO-GO**: the rule does not earn a fresh evaluation on this evidence.',
  );
  return lines.join('\n') + '\n';
}

if (isEntry(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
    if (!positionals.length) throw new Error('usage: selection-audit.ts [--out file] <judged sweep dir> <sweep dir> ...');
    const secrets = heldSecrets(resolveApiKey(loadConfig()));
    const report = redact(selectionAudit(positionals[0]!, positionals.slice(1)), secrets);
    if (values.out) {
      writeFileSync(values.out, report);
      assertNoSecrets(dirname(values.out), secrets);
    }
    console.log(report);
  } catch (error) { benchmarkFailure(error); }
}
