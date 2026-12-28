/**
 * Score a stored sweep under any policy, or compare two, against a judge's
 * labels. No model calls: decide() runs on the stored Jev answers.
 *
 *   npx tsx bench/score.ts <sweep dir> --labels <judge dir> [--policy '{"promptRule":{"none":0.2,"fit":0.6}}'] [--split dev|test]
 *   npx tsx bench/score.ts <sweep dir> … --against <sweep dir> [--against-policy '{…}']
 *
 * --labels may be given several times. The blind labels come from the first
 * folder that has them. The first rating of a skill counts. A skill without one
 * is helpful when the blind list names it, except with --rated-only, for labels
 * from judge.ts --pass rate, which rates the blind list too; that pass must be
 * finished. A policy changes only the values it names; the rest is what loadout
 * ships. --against makes the first sweep the candidate and prints the marks
 * (see `marks`).
 *
 * Sweeps of skills only: a row with an MCP server is refused. Not covered:
 * skills that a request names itself, which the hook adds whatever the router
 * says. Under C26's rule it never stopped early for them, so the saved tokens are an
 * upper bound.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { capabilityKey } from '../src/library.js';
import { decide, NONE, type Policy } from '../src/route.js';
import { isEntry, pairedInterval, readJsonl, splitOf, wilson } from './lib.js';
import { candidate, storedPolicy } from './need-audit.js';
import { benchmarkFailure } from './redact.js';
import type { SweepRow } from './sweep.js';

type Raw = NonNullable<SweepRow['raw']>;
export type Rating = 'helpful' | 'neutral' | 'misleading';
/**
 * With `promptRule`, a policy scores C26's rule for prompts. It was a setting of loadout until C27 showed that it loses useful skills (RESULTS), and
 * lives on here so that both can be recomputed: nothing when the first answer gives "no skill needed" more than `none`, else one list of at most
 * maxSkills in close order, each with an expected fit of at least `fit` and a larger share than "no skill needed".
 * `noneLimit` (C5): nothing when the first answer gives "no skill needed" more than this.
 */
export type Scored = Policy & { promptRule?: { none: number; fit: number }; noneLimit?: number };
/** The part of a choice that went to "no skill needed". */
export const noneShare = (pick: Record<string, number>): number => pick[NONE] ?? 0;
interface Blind { id: string; need: 'none' | 'helpful' | 'essential'; useful: string[] }
interface Labels { blind: Map<string, Blind>; ratings: Map<string, Rating>; requests: Map<string, string>; /** With ratedOnly: how often a request's ratings were asked for. */ asked?: Map<string, number> }

export function readLabels(dirs: string[], ratedOnly = false): Labels {
  const files = (name: string) => dirs.map((d) => join(d, name)).filter((f) => existsSync(f));
  const [blindFile] = files('judge-blind.jsonl');
  if (!blindFile) throw new Error('no judge-blind.jsonl in the label folders');
  const ratings = new Map<string, Rating>(), asked = new Map<string, number>();
  for (const v of files('judge-verdicts.jsonl').flatMap((f) => readJsonl<{ id: string; loaded: { key: string; rating: Rating }[] }>(f))) {
    asked.set(v.id, (asked.get(v.id) ?? 0) + 1);
    for (const l of v.loaded) if (!ratings.has(`${v.id} ${l.key}`)) ratings.set(`${v.id} ${l.key}`, l.rating);
  }
  // Two forms of one request share an id, and a label holds only for the text the judge read.
  const requests = new Map<string, string>();
  for (const { id, request } of files('decisions.jsonl').flatMap((f) => readJsonl<SweepRow>(f))) {
    if (requests.has(id) && requests.get(id) !== request) throw new Error(`the label folders have two texts for ${id}`);
    requests.set(id, request);
  }
  return { requests, ...(ratedOnly ? { asked } : {}), blind: new Map(readJsonl<Blind>(blindFile).map((b) => [b.id, ratedOnly ? { ...b, useful: [] } : b])), ratings };
}

/** What loadout ships, with the named values changed, inside `inject` and `winner` too. A misspelled one would silently score another policy. */
export function policyOf(json = '{}'): Scored {
  const policy: Record<string, unknown> = { ...storedPolicy }, unknown: string[] = [];
  for (const [name, value] of Object.entries<object>(JSON.parse(json))) {
    const now = name === 'promptRule' ? { none: undefined, fit: undefined } : name === 'noneLimit' ? 1 : policy[name];
    if (now === undefined) unknown.push(name);
    else if (typeof now !== 'object') policy[name] = value;
    else {
      unknown.push(...Object.keys(value).filter((k) => !(k in now!)).map((k) => `${name}.${k}`));
      policy[name] = { ...now, ...value };
    }
  }
  const { promptRule: rule } = policy as { promptRule?: { none?: number; fit?: number } };
  if (rule && (rule.none === undefined || rule.fit === undefined)) unknown.push('promptRule without both none and fit');
  if (unknown.length) throw new Error(`no such policy value: ${unknown.join(', ')}`);
  return policy as unknown as Scored;
}

/** The skills a policy puts in front of the agent, first the `loaded` ones and then those it only offers, and the one it injects. */
export function shown(raw: Raw, policy: Scored): { keys: string[]; loaded: number; injected?: string } {
  const { promptRule: rule, noneLimit = 1, ...plain } = policy, keys = new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])]));
  if (rule) for (const k of raw.shortlist) if (noneShare(raw.wide.pick) > rule.none || (raw.close.pick[k] ?? 0) <= noneShare(raw.close.pick)) keys.delete(k);
  if (noneShare(raw.wide.pick) > noneLimit) keys.clear();
  const d = decide(raw, keys, rule ? { ...plain, fitBy: 'expected', fit: rule.fit, winner: undefined, maxShown: 0 } : plain);
  const injected = d.selected.find((s) => s.inject);
  return { keys: [...d.selected, ...d.suggested].map((s) => capabilityKey(s.capability)), loaded: d.selected.length, ...(injected ? { injected: capabilityKey(injected.capability) } : {}) };
}

export interface Outcome { need: Blind['need']; ratings: (Rating | undefined)[]; loaded: number; injected?: Rating | 'unrated'; tokens: number; stopped: number }
/** By request id. A request that Jev did not answer, or that has no label, is left out. `missing` stands in for a rating nobody gave. */
export function score(rows: SweepRow[], { blind, ratings, requests, asked }: Labels, policy: Scored, missing?: Rating): Map<string, Outcome> {
  const out = new Map<string, Outcome>();
  for (const { id, request, raw } of rows) {
    const label = blind.get(id);
    if (label && requests.get(id) !== request) throw new Error(`${id} is not the request that was labelled`);
    if (!raw || !label) continue;
    if (out.has(id)) throw new Error(`duplicate request ID: ${id}`);
    const rate = (key: string) => {
      const rating = ratings.get(`${id} ${key}`);
      if (!rating && asked && (asked.get(id) ?? 0) < 2) throw new Error(`the ratings are not finished: ${key} for ${id} has none and was not asked for twice`);
      return rating ?? (label.useful.includes(key) ? 'helpful' : missing);
    };
    const { keys, loaded, injected } = shown(raw, policy);
    out.set(id, {
      need: label.need, ratings: keys.map(rate), loaded, ...(injected ? { injected: rate(injected) ?? 'unrated' } : {}),
      tokens: raw.wide.inputTokens + raw.close.inputTokens,
      stopped: policy.promptRule && noneShare(raw.wide.pick) > policy.promptRule.none ? raw.close.inputTokens : 0,
    });
  }
  return out;
}

const helps = (o: Outcome) => o.ratings.includes('helpful');
const shows = (o: Outcome) => o.ratings.length > 0;
const misleads = (o: Outcome) => o.ratings.includes('misleading');
const count = <T>(items: T[], test: (item: T) => boolean) => items.filter(test).length;

export function totals(outcomes: Map<string, Outcome>) {
  const all = [...outcomes.values()], needed = all.filter((o) => o.need !== 'none'), none = all.filter((o) => o.need === 'none');
  const ratings = all.flatMap((o) => o.ratings), essential = all.filter((o) => o.need === 'essential');
  return {
    needed: needed.length, useful: count(needed, helps), usefulLoaded: count(needed, (o) => o.ratings.slice(0, o.loaded).includes('helpful')), essential: essential.length, essentialServed: count(essential, helps),
    none: none.length, needless: count(none, shows), shown: ratings.length, loaded: all.reduce((n, o) => n + o.loaded, 0), helpful: count(ratings, (r) => r === 'helpful'),
    misleading: count(ratings, (r) => r === 'misleading'), unrated: count(ratings, (r) => r === undefined), misled: count(all, misleads),
    injected: count(all, (o) => o.injected !== undefined), injectedHelpful: count(all, (o) => o.injected === 'helpful'),
    stops: count(all, (o) => o.stopped > 0), tokens: all.reduce((n, o) => n + o.tokens, 0), tokensSaved: all.reduce((n, o) => n + o.stopped, 0),
  };
}

interface Pair { both: number; gained: number; lost: number; neither: number; diff: number; low: number; high: number }
/** Paired over the requests both sides have: `gained` holds only for the candidate, `lost` only for the control. */
export function pair(control: Map<string, Outcome>, now: Map<string, Outcome>, among: (o: Outcome) => boolean, test: (o: Outcome) => boolean): Pair {
  const n = { both: 0, gained: 0, lost: 0, neither: 0 };
  for (const [id, before] of control) {
    const after = now.get(id);
    if (after && among(before)) n[test(before) ? (test(after) ? 'both' : 'lost') : test(after) ? 'gained' : 'neither']++;
  }
  return { ...n, ...pairedInterval(n.both, n.gained, n.lost, n.neither) };
}

/** The two marks, on pairs of "a helpful skill is shown" and of "something is shown". */
export const keepsUseful = (p: Pick<Pair, 'low'>) => p.low > -0.05;
export const cutsNeedless = (p: Omit<Pair, 'neither' | 'diff' | 'low'>) => 3 * (p.both + p.gained) <= 2 * (p.both + p.lost) && p.high < 0;

/**
 * What a rule or a Jev version has to pass to replace the control, on requests nobody tuned on:
 * 1. useful: "a helpful skill is shown when one is needed" excludes a loss of 5 points;
 * 2. needless: "something is shown when none is needed" on at least a third fewer requests, the interval below zero.
 * Vetoes: fewer essential requests served, or more prompts with a misleading skill, the interval above zero.
 */
export function marks(control: Map<string, Outcome>, now: Map<string, Outcome>) {
  const useful = pair(control, now, (o) => o.need !== 'none', helps), needless = pair(control, now, (o) => o.need === 'none', shows);
  const essential = pair(control, now, (o) => o.need === 'essential', helps), misled = pair(control, now, () => true, misleads);
  const verdict = {
    useful: keepsUseful(useful),
    needless: cutsNeedless(needless),
    noEssentialLoss: essential.gained >= essential.lost,
    noMoreMisled: misled.low <= 0,
  };
  return { useful, needless, essential, misled, verdict, passes: Object.values(verdict).every(Boolean), shownLoss: useful.high < 0 };
}

const share = (k: number, n: number) => (n ? `${k} of ${n} (${((100 * k) / n).toFixed(0)}%, ${wilson(k, n)})` : '–');
const points = (x: number) => (100 * x).toFixed(1);

if (isEntry(import.meta.url)) {
  try {
  const { values: v, positionals: [dir] } = parseArgs({
    allowPositionals: true,
    options: { labels: { type: 'string', multiple: true }, policy: { type: 'string' }, against: { type: 'string' }, 'against-policy': { type: 'string' }, split: { type: 'string' }, 'rated-only': { type: 'boolean' } },
  });
  if (!dir || !v.labels || (v.split && !['dev', 'test'].includes(v.split))) throw new Error('usage: score.ts <sweep dir> --labels <judge dir> [--policy <json>] [--against <sweep dir> [--against-policy <json>]] [--split dev|test] [--rated-only]');
  const labels = readLabels(v.labels, v['rated-only']);
  const read = (from: string) => readJsonl<SweepRow>(join(from, 'decisions.jsonl')).filter((r) => !v.split || splitOf(r.id) === v.split);
  const sides = [{ name: 'sweep', rows: read(dir), policy: policyOf(v.policy) }, ...(v.against ? [{ name: 'against', rows: read(v.against), policy: policyOf(v['against-policy']) }] : [])];
  console.log('| | Useful skill shown, needed | Essential | Something shown, none needed | Skills shown | Helpful / misleading / unrated | Prompts with a misleading skill | Injected (helpful) | Stopped early | Jev tokens saved, at most |\n|---|---|---|---|---:|---|---:|---|---|---|');
  const notes: string[] = [];
  for (const { name, rows, policy } of sides) {
    const t = totals(score(rows, labels, policy));
    console.log(`| ${name} | ${share(t.useful, t.needed)} | ${t.essentialServed} of ${t.essential} | ${share(t.needless, t.none)} | ${t.shown} | ${t.helpful} / ${t.misleading} / ${t.unrated} | ${t.misled} | ${t.injected} (${t.injectedHelpful}) | ${t.stops} of ${t.needed + t.none} | ${((100 * t.tokensSaved) / t.tokens).toFixed(1)}% |`);
    const left = rows.filter((r) => !r.raw || !labels.blind.has(r.id)).length;
    if (left) notes.push(`\n${name}: ${left} requests without a Jev answer or a label are left out.`);
  }
  notes.forEach((note) => console.log(note));
  if (sides[1]) {
    console.log('\n| Skills nobody rated count as | Useful | Needless | Essential gained / lost | Prompts misled | Passes |\n|---|---|---|---|---|---|');
    for (const missing of ['misleading', 'helpful'] as const) {
      const m = marks(score(sides[1].rows, labels, sides[1].policy, missing), score(sides[0]!.rows, labels, sides[0]!.policy, missing));
      const cell = (p: Pair, ok: boolean) => `${p.gained} gained, ${p.lost} lost: ${points(p.diff)} points (${points(p.low)} to ${points(p.high)}), ${ok ? 'pass' : 'FAIL'}`;
      console.log(`| ${missing} | ${cell(m.useful, m.verdict.useful)}${m.shownLoss ? ', a loss is shown' : ''} | ${cell(m.needless, m.verdict.needless)} | ${m.essential.gained} / ${m.essential.lost} ${m.verdict.noEssentialLoss ? 'pass' : 'FAIL'} | ${cell(m.misled, m.verdict.noMoreMisled)} | ${m.passes ? 'yes' : 'no'} |`);
    }
  }
  } catch (error) { benchmarkFailure(error); }
}
