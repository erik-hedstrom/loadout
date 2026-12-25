/** E25 parts B, C and D from the stored rows; no model calls. npx tsx bench/results/2026-12-24-e25-evaluation/analyse.ts */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exactSignTest, readJsonl, rng, wilson } from '../../lib.js';

const HERE = import.meta.dirname;
/** USD per million tokens: input, 1-hour write, read, output (platform.claude.com pricing, read 2026-12-24; prompts under 100K). */
const PRICES = { 'Haiku 5.5': [0.1, 0.2, 0.01, 0.5], 'Sonnet 5.6': [2, 4, 0.1, 10], 'Opus 5.6': [4, 8, 0.2, 20] } as const;
const JEV = 0.042 / 1e6;
/** Price of a cache read relative to uncached input, from PRICES. */
const READ: Record<string, number> = { haiku: 0.1, sonnet: 0.05 };
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * p; return s[Math.floor(i)]! + (s[Math.ceil(i)]! - s[Math.floor(i)]!) * (i % 1); };
const med = (xs: number[]) => q(xs, 0.5);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const read = (f: string): any[] => (existsSync(join(HERE, f)) ? readJsonl<any>(join(HERE, f)) : []);
/** Median paired difference with a percentile bootstrap over prompts. */
function paired(d: number[], digits = 0): string {
  const r = rng(25), draws = Array.from({ length: 4000 }, () => med(d.map(() => d[Math.floor(r() * d.length)]!)));
  return `${med(d).toFixed(digits)} (${q(draws, 0.025).toFixed(digits)} to ${q(draws, 0.975).toFixed(digits)})`;
}
const input = (r: any) => r.requests.map((x: any) => x.uncached + x.write5m + x.write1h + x.read);
const buckets = (r: any) => ({ uncached: sum(r.requests.map((x: any) => x.uncached)), write: sum(r.requests.map((x: any) => x.write5m + x.write1h)), read: sum(r.requests.map((x: any) => x.read)), output: sum(r.turns.map((t: any) => t.output)) });
const price = (b: ReturnType<typeof buckets>, p: readonly number[]) => (b.uncached * p[0]! + b.write * p[1]! + b.read * p[2]! + b.output * p[3]!) / 1e6;

console.log('## B. Six-turn sessions on Claude Code (Haiku 5.5)\n');
const b = read('rows-b-haiku.jsonl').filter((r) => r.repeat > 0 && !r.problem);
console.log('| Per session, median of 3 | none | native, 1,204 skills | loadout, same skills |\n|---|---:|---:|---:|');
const arms = ['none', 'native', 'loadout'], of = (arm: string) => b.filter((r) => r.arm === arm);
const line = (name: string, f: (r: any) => number, digits = 0) => console.log(`| ${name} | ${arms.map((a) => med(of(a).map(f)).toLocaleString('en', { maximumFractionDigits: digits, minimumFractionDigits: digits })).join(' | ')} |`);
line('First request, input tokens', (r) => input(r)[0]);
line('Input tokens, all 6 requests', (r) => sum(input(r)));
line('of which cache reads', (r) => buckets(r).read);
line('of which cache writes', (r) => buckets(r).write);
line('Largest cache shortfall between turns, tokens', (r) => Math.max(...r.requests.slice(1).map((x: any, i: number) => r.requests[i].read + r.requests[i].write1h + r.requests[i].write5m - x.read)));
line('Hook context added, characters', (r) => sum(r.turns.map((t: any) => t.contextChars)));
line('Time to first token per turn, ms', (r) => med(r.turns.map((t: any) => t.ttftMs)));
line('of which the hook, ms', (r) => med(r.turns.map((t: any) => t.hookMs ?? 0)));
line('Jev cost, $', (r) => r.jev.inputTokens * JEV, 4);
for (const [name, p] of Object.entries(PRICES)) {
  // Output varies between runs for reasons other than the arm, and the prefix is priced as if no earlier session had cached it.
  line(`Input cost at ${name} prices, cold prefix, $`, (r) => { const x = buckets(r), first = r.requests[0]; return price({ ...x, read: x.read - first.read, write: x.write + first.read, output: 0 }, p); }, 4);
  line(`The same plus Jev, $`, (r) => { const x = buckets(r), first = r.requests[0]; return price({ ...x, read: x.read - first.read, write: x.write + first.read, output: 0 }, p) + r.jev.inputTokens * JEV; }, 4);
}

for (const model of ['haiku', 'sonnet']) {
  const pick = (arm: string) => new Map(read(`rows-c-${model}-${arm}.jsonl`).filter((r) => !r.problem).map((r) => [r.id, r]));
  const native = pick('native'), loadout = pick('loadout'), ids = [...native.keys()].filter((id) => loadout.has(id));
  if (!ids.length) continue;
  const bad = [...read(`rows-c-${model}-native.jsonl`), ...read(`rows-c-${model}-loadout.jsonl`)].filter((r) => r.problem);
  const needs = ids.filter((id) => native.get(id).useful.length), quiet = ids.filter((id) => !native.get(id).useful.length);
  console.log(`\n## C. ${model}: ${ids.length} paired prompts (${needs.length} need a skill, ${quiet.length} do not); ${bad.length} invalid runs (${bad.map((r) => `${r.arm} ${r.id}: ${r.problem}`).join('; ') || 'none'})\n`);
  const useful = (r: any) => r.usefulOpened.length + r.usefulInjected.length > 0, any = (r: any) => r.opened.length + r.injected.length > 0;
  /** Injected only, in a context longer than the host's 10,000-character cap: the model got a 2,000-character preview. */
  const cut = (r: any) => !r.usefulOpened.length && r.usefulInjected.length > 0 && r.turns[0].contextChars > 10_000;
  const rate = (rows: any[], f: (r: any) => boolean) => `${rows.filter(f).length} of ${rows.length} (${wilson(rows.filter(f).length, rows.length)})`;
  const N = needs.map((id) => native.get(id)), L = needs.map((id) => loadout.get(id));
  console.log('| | native | loadout |\n|---|---:|---:|');
  console.log(`| Useful skill in context, when needed | ${rate(N, useful)} | ${rate(L, useful)} |`);
  console.log(`| ...not counting injections cut by the host's cap | ${rate(N, useful)} | ${rate(L, (r) => useful(r) && !cut(r))} |`);
  console.log(`| ...opened by the agent | ${rate(N, (r) => r.usefulOpened.length > 0)} | ${rate(L, (r) => r.usefulOpened.length > 0)} |`);
  console.log(`| Any skill in context, when none needed | ${rate(quiet.map((id) => native.get(id)), any)} | ${rate(quiet.map((id) => loadout.get(id)), any)} |`);
  const strict = (r: any) => useful(r) && !cut(r);
  const win = needs.filter((id) => strict(loadout.get(id)) && !strict(native.get(id))).length, lose = needs.filter((id) => !strict(loadout.get(id)) && strict(native.get(id))).length;
  console.log(`\nPaired, cut injections not counted: loadout only ${win}, native only ${lose}, exact sign test p = ${exactSignTest(win, lose).toPrecision(2)}.`);
  const inj = [...loadout.values()].filter((r) => r.injected.length);
  console.log(`Injections: ${inj.length} runs, ${inj.filter((r) => r.turns[0].contextChars > 10_000).length} over 10,000 characters; the agent opened an injected skill again in ${inj.filter((r) => r.injected.some((k: string) => r.opened.includes(k))).length}.`);
  const hops = [...loadout.values()].filter((r) => r.calls.some((c: any) => c.tool === 'mcp__loadout__load_skill')), first = (r: any, tool: string) => r.calls.findIndex((c: any) => c.tool === tool);
  const before = hops.filter((r) => { const s = first(r, 'ToolSearch'); return s !== -1 && s < first(r, 'mcp__loadout__load_skill'); }), failed = hops.filter((r) => !r.calls[first(r, 'mcp__loadout__load_skill')].ok);
  console.log(`load_skill was called in ${hops.length} runs. ToolSearch came before the first load_skill in ${before.length}; the first load_skill failed in ${failed.length}, and ToolSearch came after it in ${failed.filter((r) => first(r, 'ToolSearch') !== -1).length} of those; find_tools in ${[...loadout.values()].filter((r) => r.calls.some((c: any) => c.tool === 'mcp__loadout__find_tools')).length}. Runs that hit the turn limit: native ${[...native.values()].filter((r) => r.stop !== 'success').length}, loadout ${[...loadout.values()].filter((r) => r.stop !== 'success').length}.`);
  console.log('\n| Per run | native, median | loadout, median | loadout minus native, median of pairs (95% bootstrap) |\n|---|---:|---:|---:|');
  const row = (name: string, f: (r: any) => number, digits = 0) => console.log(`| ${name} | ${med(ids.map((id) => f(native.get(id)))).toFixed(digits)} | ${med(ids.map((id) => f(loadout.get(id)))).toFixed(digits)} | ${paired(ids.map((id) => f(loadout.get(id)) - f(native.get(id))), digits)} |`);
  row('Input tokens, all requests', (r) => sum(input(r)));
  row('cache reads', (r) => buckets(r).read);
  row('cache writes', (r) => buckets(r).write);
  row('Output tokens', (r) => buckets(r).output);
  row('Model requests', (r) => r.requests.length);
  row(`Cache-weighted input (write 2x, read ${READ[model]}x)`, (r) => { const x = buckets(r); return x.uncached + 2 * x.write + READ[model]! * x.read; });
  row('Wall time, s', (r) => r.wallMs / 1000, 1);
  row('Time to first token, s', (r) => r.turns[0].ttftMs / 1000, 2);
  row('Claude cost, $', (r) => r.claudeUsd, 4);
  row('Jev cost, $', (r) => r.jev.inputTokens * JEV, 4);
  row('Claude and Jev, $', (r) => r.claudeUsd + r.jev.inputTokens * JEV, 4);
  console.log(`\nTotals: native $${sum(ids.map((id) => native.get(id).claudeUsd)).toFixed(3)}; loadout $${sum(ids.map((id) => loadout.get(id).claudeUsd)).toFixed(3)} + Jev $${sum(ids.map((id) => loadout.get(id).jev.inputTokens * JEV)).toFixed(3)}.`);
}

{
  // Exploratory: the native listing plus one instruction to check it, no router (METHOD.md).
  const rows = (arm: string) => new Map(read(`rows-c-haiku-${arm}.jsonl`).filter((r) => !r.problem).map((r) => [r.id, r]));
  const native = rows('native'), nudge = rows('nudge'), loadout = rows('loadout'), cols = [native, nudge, loadout];
  const ids = [...nudge.keys()].filter((id) => native.has(id) && loadout.has(id));
  if (ids.length) {
    const needs = ids.filter((id) => native.get(id).useful.length), quiet = ids.filter((id) => !native.get(id).useful.length);
    const useful = (r: any) => r.usefulOpened.length + r.usefulInjected.length > 0, any = (r: any) => r.opened.length + r.injected.length > 0;
    console.log(`\n## C, exploratory. The native listing plus one instruction, Haiku, ${ids.length} prompts\n\n| | native | native + instruction | loadout |\n|---|---:|---:|---:|`);
    const count = (name: string, on: string[], f: (r: any) => boolean) => console.log(`| ${name} | ${cols.map((m) => { const k = on.filter((id) => f(m.get(id))).length; return `${k} of ${on.length} (${wilson(k, on.length)})`; }).join(' | ')} |`);
    count('Useful skill in context, when needed', needs, useful);
    count('Any skill in context, when none needed', quiet, any);
    const size = (name: string, f: (r: any) => number, digits: number) => console.log(`| ${name}, median | ${cols.map((m) => med(ids.map((id) => f(m.get(id)))).toFixed(digits)).join(' | ')} |`);
    const cost = (r: any) => r.claudeUsd + r.jev.inputTokens * JEV;
    size('Claude and Jev, $', cost, 4);
    size('Wall time, s', (r) => r.wallMs / 1000, 1);
    size('Model requests', (r) => r.requests.length, 0);
    const win = needs.filter((id) => useful(loadout.get(id)) && !useful(nudge.get(id))).length, lose = needs.filter((id) => !useful(loadout.get(id)) && useful(nudge.get(id))).length;
    console.log(`\nUseful skill, loadout only ${win}, instruction only ${lose}, exact sign test p = ${exactSignTest(win, lose).toPrecision(2)}. Cost, loadout minus native + instruction: $${paired(ids.map((id) => cost(loadout.get(id)) - cost(nudge.get(id))), 4)}.`);
  }
}

for (const f of ['warm-hook.json', 'warm-hook-deny.json']) if (existsSync(join(HERE, f))) {
  const rows: any[] = JSON.parse(readFileSync(join(HERE, f), 'utf8'));
  console.log(`\n## D. Prompt hook inside Claude Code, ${f}\n\n| | command (new process) | mcp_tool (running server) |\n|---|---:|---:|`);
  const g = (arm: string, h: (r: any) => number[]) => rows.filter((r) => r.arm === arm).flatMap(h);
  const cells = (name: string, h: (r: any) => number[]) => console.log(`| ${name} | ${['command', 'mcp_tool'].map((a) => { const x = g(a, h); return `${Math.round(med(x))} / ${Math.round(q(x, 0.95))}`; }).join(' | ')} |`);
  cells('First prompt, hook ms p50 / p95', (r) => [r.hooks[0].ms]);
  cells('Later prompts, hook ms p50 / p95', (r) => r.hooks.slice(1).map((h: any) => h.ms));
  cells('Time to first token, later prompts, ms p50 / p95', (r) => r.ttft.slice(1));
  console.log(`| Hooks that succeeded | ${['command', 'mcp_tool'].map((a) => { const h = rows.filter((r) => r.arm === a).flatMap((r) => r.hooks); return `${h.filter((x: any) => x.outcome === 'success').length} of ${h.length}`; }).join(' | ')} |`);
}
