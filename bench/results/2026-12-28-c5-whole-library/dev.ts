/**
 * C5, first look on old requests (C23's short form; nothing here decides): does Jev show more useful skills when it is asked about the
 * whole library in several requests, and may the extra skills be described more briefly? Paid (Jev). A second start goes on where the first stopped.
 *   npx tsx dev.ts            asks and stores; prints counts only
 *   npx tsx dev.ts --score    $0, from the stored answers -> dev.md, with the chance that the study passes
 *
 * Per request: today's first request (the 200 best of the local search), the rest of the library in further requests of at most 200 with the
 * same question, once with descriptions of 300 characters as today and once of 120, and a close request for each shortlist.
 */
import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { jevClient, type Question } from '../../../src/jev.js';
import { canAutoInvoke, capabilityKey, scanLibrary, skillExcerpt } from '../../../src/library.js';
import { hybridRank } from '../../../src/retrieve.js';
import { closeQuestions, decide, NONE, optionKeys, policyFrom, retrievalQuery, wideQuestions } from '../../../src/route.js';
import type { Capability } from '../../../src/types.js';
import { hashSeed, pairedInterval, readJsonl, rng, splitOf } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson } from '../../redact.js';
import { jevUsage, spending } from '../../spend.js';
import { NEEDED, NONE_LIMIT, NONE as NONE_REQUESTS, passes } from './plan.js';

const HERE = import.meta.dirname, C23 = join(HERE, '..', '2026-12-26-c23-confirm'), OUT = join(HERE, 'dev.jsonl');
const PER_REQUEST = 200, SHORTLIST = 8, CAP_USD = 0.7, SHORT_CHARS = 120, NONE_NEEDED = 60;
type Pick = Record<string, number>;
interface Close { shortlist: string[]; pick: Pick; fit: Record<string, Record<string, number>>; specific: Record<string, number>; tokens: number }
interface Row { id: string; first: Pick; need: Record<string, number>; firstTokens: number; rest: Record<'long' | 'short', { picks: Pick[]; tokens: number; ms: number }>; firstMs: number; keys: Record<string, string>; close: Record<'today' | 'long' | 'short', Close> }

/**
 * One distribution from the Choices of several wide requests. "No skill needed" is the one option they share, so a skill
 * counts by how many times likelier it was than that. Jev rounds to two decimals: half a step stands in for a zero.
 * This was in src/route.ts for the study, up to bee6682.
 */
function mergePicks(picks: Pick[]): Pick {
  const odds = picks.flatMap((pick) => Object.entries(pick).filter(([key]) => key !== NONE).map(([key, p]) => [key, p / Math.max(pick[NONE] ?? 0, 0.005)] as const));
  const total = 1 + odds.reduce((sum, [, o]) => sum + o, 0);
  return Object.fromEntries([...odds.map(([key, o]) => [key, o / total] as const), [NONE, 1 / total]]);
}
const best = (order: string[], pick: Pick) => order.map((key, i) => ({ key, p: pick[key] ?? 0, i })).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, SHORTLIST).map(({ key }) => key);
const nonzero = (pick: Pick) => Object.fromEntries(Object.entries(pick).filter(([k, p]) => p > 0 || k === NONE));

const labels = new Map(readJsonl<{ id: string; need: string; useful: string[] }>(join(C23, 'judge-short', 'judge-blind.jsonl')).map((b) => [b.id, b]));
const requests = readJsonl<{ id: string; category: string; request: string }>(join(C23, 'short-1.13.0', 'decisions.jsonl')).filter((r) => labels.has(r.id));
const byHash = (a: { id: string }, b: { id: string }) => hashSeed(`c5:${a.id}`) - hashSeed(`c5:${b.id}`);
const sample = [...requests.filter((r) => labels.get(r.id)!.need !== 'none'), ...requests.filter((r) => labels.get(r.id)!.need === 'none').sort(byHash).slice(0, NONE_NEEDED)];

async function ask() {
  const config = loadConfig(), apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('needs a TypeSafe key');
  const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill' && canAutoInvoke(c));
  const embeddings = await libraryEmbeddings(library, paths.embeddings());
  if (!embeddings || library.length < 600) throw new Error('needs the real library and the embedding model');
  const spent = spending(join(HERE, 'dev-calls.jsonl'), 'jev'), secrets = heldSecrets(apiKey);
  const client = jevClient({ apiKey, baseUrl: jevBaseUrl(config), model: DEFAULT_CONFIG.jev.model, onUsage: jevUsage(spent) });
  const repo = { name: 'project', files: [], dependencies: [], languages: {} };
  const done = new Set(existsSync(OUT) ? readJsonl<Row>(OUT).map((r) => r.id) : []);
  for (const { id, request } of sample.filter((r) => !done.has(r.id))) {
    if (spent.usd() >= CAP_USD) throw new Error('stopped at the cap');
    const task = request.trim(), ranked = hybridRank(retrievalQuery(task, repo), library, { store: embeddings, query: await embeddings.query(task) }).map((r) => r.capability);
    const keys = optionKeys(ranked), order = [...keys.keys()], parts: string[][] = [];
    for (let i = 0; i < order.length; i += PER_REQUEST) parts.push(order.slice(i, i + PER_REQUEST));
    const state = { request: task, repository: { name: repo.name, top_level_files: [], dependencies: [], languages: [] } };
    const some = (names: string[], chars?: number) => new Map(names.map((k) => { const c = keys.get(k)!; return [k, chars && c.description.length > chars ? { ...c, description: `${c.description.slice(0, chars - 1)}…` } : c] as [string, Capability]; }));
    const choice = (a: unknown): Pick => (a as { probabilities: Pick }).probabilities;
    const wide = async (questions: Record<string, Question>) => { const at = Date.now(), r = await client.ask(state, questions); return { r, ms: Date.now() - at }; };
    const pickOnly = (names: string[], chars?: number) => ({ pick: wideQuestions(some(names, chars)).pick! });
    const [first, long, short] = await Promise.all([
      wide(wideQuestions(some(parts[0]!))),
      Promise.all(parts.slice(1).map((p) => wide(pickOnly(p)))),
      Promise.all(parts.slice(1).map((p) => wide(pickOnly(p, SHORT_CHARS)))),
    ]);
    const need = Object.fromEntries(['need_procedure', 'general_enough'].map((q) => [q, (first.r.answers[q] as { noul: number }).noul]));
    const rest = (all: typeof long) => ({ picks: all.map(({ r }) => choice(r.answers.pick)), tokens: all.reduce((n, { r }) => n + r.usage.input_tokens, 0), ms: Math.max(...all.map((a) => a.ms)) });
    const firstPick = choice(first.r.answers.pick), extra = { long: rest(long), short: rest(short) };
    const lists = { today: best(parts[0]!, firstPick), long: best(order, mergePicks([firstPick, ...extra.long.picks])), short: best(order, mergePicks([firstPick, ...extra.short.picks])) };
    const close = {} as Row['close'];
    for (const [arm, shortlist] of Object.entries(lists) as [keyof typeof lists, string[]][]) {
      // The same eight in the same order would ask the same question again.
      const same = Object.values(close).find((c) => c.shortlist.join('\n') === shortlist.join('\n'));
      if (same) { close[arm] = same; continue; }
      const r = await client.ask(state, closeQuestions(shortlist.map((k) => [k, keys.get(k)!]), skillExcerpt));
      close[arm] = {
        shortlist, pick: choice(r.answers.pick), tokens: r.usage.input_tokens,
        fit: Object.fromEntries(shortlist.map((k, i) => [k, choice(r.answers[`fit_${i}`])])), specific: Object.fromEntries(shortlist.map((k, i) => [k, (r.answers[`specific_${i}`] as { noul: number }).noul])),
      };
    }
    const used = new Set(Object.values(close).flatMap((c) => c.shortlist));
    const row: Row = { id, first: nonzero(firstPick), need, firstTokens: first.r.usage.input_tokens, firstMs: first.ms, rest: { long: { ...extra.long, picks: extra.long.picks.map(nonzero) }, short: { ...extra.short, picks: extra.short.picks.map(nonzero) } }, keys: Object.fromEntries([...used].map((k) => [k, capabilityKey(keys.get(k)!)])), close };
    appendFileSync(OUT, persistJson(row, secrets) + '\n');
  }
  assertNoSecrets(HERE, secrets);
  console.log(`${sample.length} requests stored, about $${spent.usd().toFixed(4)} spent`);
}

function score() {
  const rows = readJsonl<Row>(OUT), policy = policyFrom(DEFAULT_CONFIG);
  type Arm = keyof Row['close'];
  const shown = (row: Row, arm: Arm, limit: number) => {
    const c = row.close[arm], pick = arm === 'today' ? row.first : mergePicks([row.first, ...row.rest[arm].picks]);
    if ((pick[NONE] ?? 0) > limit) return [];
    const caps = new Map(c.shortlist.map((k) => [k, { id: row.keys[k]!, kind: 'skill', name: row.keys[k]!, description: '', source: '' } satisfies Capability]));
    const d = decide({ wide: { pick, need: row.need, tier: {}, inputTokens: 0, ms: 0 }, shortlist: c.shortlist, close: { pick: c.pick, fit: c.fit, specific: c.specific, inputTokens: 0, ms: 0 } }, caps, policy);
    return [...d.selected, ...d.suggested].map((s) => s.capability.name);
  };
  const needs = (row: Row) => labels.get(row.id)!.need !== 'none', good = (row: Row, keys: string[]) => keys.some((k) => labels.get(row.id)!.useful.includes(k));
  const holds = (row: Row, arm: Arm, limit: number) => { const keys = shown(row, arm, limit); return needs(row) ? good(row, keys) : keys.length > 0; };
  const needed = rows.filter(needs), none = rows.filter((r) => !needs(r));
  console.log('| Asked about | Nothing shown when "no skill needed" is above | Useful skill shown, needed | Useful one among the 8 compared | Something shown, none needed | Skills shown | Jev tokens per prompt |\n|---|---|---|---|---|---:|---:|');
  const name = { today: '200 skills', long: 'all, 300 characters', short: 'all, 120 characters after the first 200' };
  for (const arm of ['today', 'long', 'short'] as const) for (const limit of [1, 0.7, NONE_LIMIT, 0.3]) {
    const reach = needed.filter((r) => good(r, r.close[arm].shortlist.map((k) => r.keys[k]!))).length, tokens = rows.reduce((n, r) => n + r.firstTokens + r.close[arm].tokens + (arm === 'today' ? 0 : r.rest[arm].tokens), 0);
    console.log(`| ${name[arm]} | ${limit === 1 ? '–' : limit} | ${needed.filter((r) => holds(r, arm, limit)).length} of ${needed.length} | ${reach} of ${needed.length} | ${none.filter((r) => holds(r, arm, limit)).length} of ${none.length} | ${rows.reduce((n, r) => n + shown(r, arm, limit).length, 0)} | ${Math.round(tokens / rows.length).toLocaleString('en')} |`);
  }
  const median = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1];
  console.log(`\nTime of the wide step, median: ${median(rows.map((r) => r.firstMs))} ms for the first request, ${median(rows.map((r) => Math.max(r.firstMs, r.rest.short.ms)))} ms until the last of the four has answered. Seven ran at once here.`);

  type Cells = [number, number, number, number];
  const cells = (group: Row[]): Cells => group.reduce<Cells>((c, r) => { const a = holds(r, 'short', NONE_LIMIT), b = holds(r, 'today', 1); c[a ? (b ? 0 : 1) : b ? 2 : 3]++; return c; }, [0, 0, 0, 0]);
  const random = rng(5), RUNS = 20_000;
  const draw = (rates: Cells, n: number): Cells => { const c: Cells = [0, 0, 0, 0], total = rates.reduce((a, b) => a + b); for (let i = 0; i < n; i++) { let x = random() * total, at = 0; while (x >= rates[at]!) x -= rates[at++]!; c[at]!++; } return c; };
  const often = (rates: Cells, n: number, mark: (p: ReturnType<typeof pairedInterval> & { gained: number; lost: number }) => boolean) => { let k = 0; for (let i = 0; i < RUNS; i++) { const c = draw(rates, n); k += Number(mark({ gained: c[1], lost: c[2], ...pairedInterval(...c) })); } return `${((100 * k) / RUNS).toFixed(0)}%`; };
  const u = cells(needed), z = cells(none);
  const inSplit = (split: string) => { const [x, y] = [needed, none].map((g) => cells(g.filter((r) => splitOf(r.id) === split))) as [Cells, Cells]; return `${x.join(' / ')} and ${y.join(' / ')}`; };
  console.log(`\nWhole library with the limit of ${NONE_LIMIT}, against today: both / only the new one / only today's / neither. Useful: ${u.join(' / ')}. Needless: ${z.join(' / ')}.`);
  console.log(`The same by the split of AGENTS.md, useful and needless: dev ${inSplit('dev')}, test ${inSplit('test')}.`);
  // How much hangs on two decimals: every "no skill needed" moved half a step one way, every stored skill half a step the other way. The sums are then no longer 1, so this is no exact bound.
  const share = (r: Row, step: number) => mergePicks([r.first, ...r.rest.short.picks].map((pick) => Object.fromEntries(Object.entries({ [NONE]: 0, ...pick }).map(([k, p]) => [k, Math.max(0, p + (k === NONE ? step : -step))]))))[NONE]!;
  const moved = (step: number) => rows.filter((r) => (share(r, step) > NONE_LIMIT) !== (share(r, 0) > NONE_LIMIT)).length;
  console.log(`\nJev rounds to two decimals. With every "no skill needed" half a step higher and every skill half a step lower, the merged one crosses ${NONE_LIMIT} upwards on ${moved(0.005)} of the ${rows.length} requests; the other way round, downwards on ${moved(-0.005)}. A check of sensitivity, not a bound.`);
  console.log(`\n| Chance to pass, ${RUNS.toLocaleString('en')} simulated studies | At these rates | If less good |\n|---|---|---|`);
  console.log(`| Useful, ${NEEDED} requests | ${often([u[0] - 1, u[1], u[2] + 1, u[3]], NEEDED, passes.useful)}, with one loss added | ${often([u[0] - 2, u[1] - 1, u[2] + 2, u[3] + 1], NEEDED, passes.useful)}, one gain fewer and two losses |`);
  console.log(`| Needless, ${NONE_REQUESTS} requests | ${often(z, NONE_REQUESTS, passes.needless)} | ${often([z[0], z[1] + 1, z[2], z[3] - 1], NONE_REQUESTS, passes.needless)}, with one more gained |`);
}

try { if (process.argv.includes('--score')) score(); else await ask(); } catch (error) { benchmarkFailure(error); }
