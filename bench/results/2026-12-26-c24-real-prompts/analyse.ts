/**
 * C24: the tables, from the committed rows only. No model calls.
 *   npx tsx analyse.ts                        # writes analyse.md
 *   npx tsx analyse.ts --import <folder>      # first copies the public part of part 1 out of the private folder: no prompt, no judge note
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readJsonl, wilson } from '../../lib.js';
import { toolEvents } from '../../stream.js';
import { HERE, opened, turnTokens } from './common.js';

const { values: v } = parseArgs({ options: { import: { type: 'string' } } });
const POLICIES = ['today', 'gate-0.3'] as const, PRICE = { today: 0.042, 'gate-0.3': 0.021 };
interface Route { id: string; stratum: 'erik' | 'agent'; followUp: boolean; need: number | null; quiet: boolean | null; offered: string[]; injected: string[]; pointed: string[]; contextBytes: number; jevTokens: number; ms: number }
interface Label { id: string; need: string; useful: string[]; ratings: Record<string, Record<string, string>>; missedBetter: Record<string, string | null> }
const jsonl = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

if (v.import) {
  const labels = new Map<string, Label>();
  for (const p of POLICIES) {
    const dir = join(v.import, `route-${p}`);
    writeFileSync(join(HERE, `route-${p}.jsonl`), jsonl(readJsonl<Route>(join(dir, 'hook.jsonl'))));
    const blind = join(v.import, 'route-today', 'judge-blind.jsonl'), verdicts = join(dir, 'judge-verdicts.jsonl');
    if (!existsSync(blind)) continue;
    for (const b of readJsonl<any>(blind)) if (!labels.has(b.id)) labels.set(b.id, { id: b.id, need: b.need, useful: b.useful, ratings: {}, missedBetter: {} });
    if (existsSync(verdicts)) for (const j of readJsonl<any>(verdicts)) {
      const l = labels.get(j.id)!;
      l.ratings[p] = Object.fromEntries(j.loaded.map((x: any) => [x.key, x.rating]));
      l.missedBetter[p] = j.missed_better;
    }
  }
  // The Sonnet rows were written with a wrong `opened` and wrong output tokens: both are taken from the streams again (METHOD.md, corrections).
  for (const model of ['sonnet', 'opus']) {
    const file = join(HERE, `rows-${model}.jsonl`);
    if (!existsSync(file)) continue;
    writeFileSync(file, jsonl(readJsonl<any>(file).map((r) => {
      const stream = readFileSync(join(v.import!, 'streams', `${r.session}-${r.model}-${r.arm}-${r.repeat}-${r.run}.jsonl`), 'utf8');
      const events = stream.split('\n').map((l) => JSON.parse(l).e), results = events.filter((e) => e.type === 'result');
      return { ...r, opened: opened(toolEvents(events.map((e) => JSON.stringify(e)).join('\n')).events), turns: r.turns.map((t: any, i: number) => ({ ...t, tokens: turnTokens(results[i]) })), requests: r.requests.map(({ output: _, ...q }: any) => q) };
    })));
  }
  if (labels.size) writeFileSync(join(HERE, 'labels.jsonl'), jsonl([...labels.values()]));
}

const out: string[] = ['# C24 tables', '', 'Written by analyse.ts from the rows in this folder. Method: [METHOD.md](METHOD.md).', ''];
const pct = (n: number, d: number) => (d ? `${n}/${d} = ${Math.round((100 * n) / d)}% (${wilson(n, d)})` : '-');

// --- Part 1 ---------------------------------------------------------------------------------------
if (existsSync(join(HERE, 'route-today.jsonl'))) {
  const labels = new Map((existsSync(join(HERE, 'labels.jsonl')) ? readJsonl<Label>(join(HERE, 'labels.jsonl')) : []).map((l) => [l.id, l]));
  out.push('## Routing', '', 'Wilson 95% intervals. A surfaced skill is helpful if the judge rated it so with the choice in view, else if it is on the blind list.', '');
  out.push('| Stratum | Policy | Prompts | Not routed | Surfaced | Injected or pointed to | Judge: needs a skill | Useful | Needless | Missed | Skills shown that help | Misleading | Jev tokens a prompt |', '|---|---|---:|---:|---|---:|---|---|---|---|---|---:|---:|');
  for (const stratum of ['erik', 'agent'] as const) for (const p of POLICIES) {
    const rows = readJsonl<Route>(join(HERE, `route-${p}.jsonl`)).filter((r) => r.stratum === stratum);
    const shown = (r: Route) => [...new Set([...r.offered, ...r.injected])];
    const helps = (r: Route) => { const l = labels.get(r.id)!, rated = l.ratings[p] ?? {}; return shown(r).filter((k) => (rated[k] ? rated[k] === 'helpful' : l.useful.includes(k))); };
    const judged = rows.filter((r) => labels.has(r.id)), surfaced = rows.filter((r) => shown(r).length), js = judged.filter((r) => shown(r).length), needs = judged.filter((r) => labels.get(r.id)!.need !== 'none');
    const all = js.flatMap(shown).length, good = js.flatMap(helps).length, bad = js.reduce((n, r) => n + Object.values(labels.get(r.id)!.ratings[p] ?? {}).filter((x) => x === 'misleading').length, 0);
    out.push(`| ${stratum} | ${p} | ${rows.length} | ${rows.filter((r) => r.followUp).length} | ${pct(surfaced.length, rows.length)} | ${rows.filter((r) => r.injected.length + r.pointed.length).length} | ${pct(needs.length, judged.length)} | ${pct(js.filter((r) => helps(r).length).length, judged.length)} | ${pct(js.filter((r) => !helps(r).length).length, judged.length)} | ${pct(needs.filter((r) => !helps(r).length).length, needs.length)} | ${pct(good, all)} | ${bad} | ${Math.round(rows.reduce((n, r) => n + r.jevTokens, 0) / rows.length)} |`);
  }
  out.push('');
  for (const p of POLICIES) { const t = readJsonl<Route>(join(HERE, `route-${p}.jsonl`)).reduce((n, r) => n + r.jevTokens, 0); out.push(`Jev, ${p}: ${t.toLocaleString('en-US')} tokens, $${((t * PRICE[p]) / 1e6).toFixed(3)}.`); }
  out.push('');
}

// --- Part 2 ---------------------------------------------------------------------------------------
let seed = 24;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
function interval(xs: number[]): [number, number] {
  const meds = Array.from({ length: 10_000 }, () => median(xs.map(() => xs[Math.floor(random() * xs.length)]!))).sort((a, b) => a - b);
  return [meds[250]!, meds[9749]!];
}
const sum = (r: any, k: string) => r.turns.reduce((n: number, t: any) => n + t.tokens[k], 0);
const METRICS: [string, (r: any) => number, (n: number) => string][] = [
  ['Claude, list price', (r) => r.usd, (n) => `$${n.toFixed(3)}`],
  ['Jev', (r) => (r.jev.inputTokens * PRICE.today) / 1e6, (n) => `$${n.toFixed(4)}`],
  ['Model requests', (r) => r.requests.length, (n) => n.toFixed(1)],
  ['Uncached input tokens', (r) => sum(r, 'uncached'), (n) => Math.round(n).toLocaleString('en-US')],
  ['Cache-write tokens', (r) => sum(r, 'write5m') + sum(r, 'write1h'), (n) => Math.round(n).toLocaleString('en-US')],
  ['Cache-read tokens', (r) => sum(r, 'read'), (n) => Math.round(n).toLocaleString('en-US')],
  ['Output tokens', (r) => sum(r, 'output'), (n) => Math.round(n).toLocaleString('en-US')],
  ['Of them thinking', (r) => sum(r, 'thinking'), (n) => Math.round(n).toLocaleString('en-US')],
  ['Time to first token, first prompt', (r) => r.turns[0].firstTokenMs / 1000, (n) => `${n.toFixed(1)} s`],
  ['Wall time', (r) => r.wallMs / 1000, (n) => `${Math.round(n)} s`],
];
const ARMS = ['none', 'native', 'loadout'];
for (const model of ['sonnet', 'opus']) {
  const file = join(HERE, `rows-${model}.jsonl`);
  if (!existsSync(file)) continue;
  const rows = readJsonl<any>(file), ok = rows.filter((r) => !r.problem), key = (r: any) => `${r.session}/${r.repeat}`;
  const cells = [...new Set(rows.map(key))], full = cells.filter((c) => ARMS.every((a) => ok.some((r) => key(r) === c && r.arm === a)));
  const get = (c: string, arm: string) => ok.find((r) => key(r) === c && r.arm === arm)!;
  out.push(`## Sessions: ${model} (${ok[0]?.resolved}, Claude Code ${ok[0]?.version})`, '', `${rows.length} runs, ${rows.length - ok.length} invalid, ${ok.filter((r) => r.capped).length} ended at a limit; ${full.length} of ${cells.length} sessions complete in all three arms. $${rows.reduce((n, r) => n + r.usd, 0).toFixed(2)} at list price in total.`, '');
  if (!full.length) continue;
  out.push('Per session: median of each arm, and the median of the paired differences with a bootstrap 95% interval.', '', '| | none | native | loadout | loadout - none | loadout - native |', '|---|---:|---:|---:|---|---|');
  const diff = (f: (r: any) => number, other: string, show: (n: number) => string) => {
    const d = full.map((c) => f(get(c, 'loadout')) - f(get(c, other))), [lo, hi] = interval(d), s = (n: number) => (n < 0 ? '-' : '+') + show(Math.abs(n));
    return `${s(median(d))} (${s(lo)} to ${s(hi)})`;
  };
  for (const [name, f, show] of METRICS) out.push(`| ${name} | ${ARMS.map((a) => show(median(full.map((c) => f(get(c, a)))))).join(' | ')} | ${diff(f, 'none', show)} | ${diff(f, 'native', show)} |`);
  const share = (n: number) => `${n}/${full.length} (${wilson(n, full.length)})`;
  out.push(`| Skills listed by the hook, all sessions | ${ARMS.map((a) => (a === 'loadout' ? full.reduce((n, c) => n + get(c, a).turns.reduce((k: number, t: any) => k + t.listed.length, 0), 0) : '-')).join(' | ')} | | |`);
  out.push(`| Sessions that opened a skill | ${ARMS.map((a) => share(full.filter((c) => get(c, a).opened.length).length)).join(' | ')} | | |`);
  out.push(`| Skills opened, all sessions | ${ARMS.map((a) => full.reduce((n, c) => n + get(c, a).opened.length, 0)).join(' | ')} | | |`);
  out.push(`| Total cost of all sessions, Claude + Jev | ${ARMS.map((a) => `$${full.reduce((n, c) => n + get(c, a).usd + (get(c, a).jev.inputTokens * PRICE.today) / 1e6, 0).toFixed(2)}`).join(' | ')} | | |`, '');
  out.push('| Session | Prompts | Listed | Injected | Pointed to | Opened: native | Opened: loadout | Searches | Cost none / native / loadout | Wall none / native / loadout |', '|---|---:|---:|---:|---:|---|---|---:|---|---|');
  for (const c of full) {
    const l = get(c, 'loadout'), n = (k: string) => l.turns.map((t: any) => t[k].length).join('+');
    out.push(`| ${c} | ${l.prompts.length} | ${n('listed')} | ${n('injected')} | ${n('pointed')} | ${get(c, 'native').opened.join(', ') || '-'} | ${l.opened.join(', ') || '-'} | ${l.calls['mcp__plugin_loadout_loadout__find_tools'] ?? 0} | ${ARMS.map((a) => `$${get(c, a).usd.toFixed(2)}`).join(' / ')} | ${ARMS.map((a) => `${Math.round(get(c, a).wallMs / 1000)} s`).join(' / ')} |`);
  }
  out.push('');
}
writeFileSync(join(HERE, 'analyse.md'), out.join('\n'));
console.log(out.join('\n'));
