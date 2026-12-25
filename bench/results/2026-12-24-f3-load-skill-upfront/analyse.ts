/** F3 from the stored rows; no model calls. Rules: METHOD.md. npx tsx bench/results/2026-12-24-f3-load-skill-upfront/analyse.ts */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { exactSignTest, readJsonl, rng } from '../../lib.js';

const HERE = import.meta.dirname;
const JEV = 0.042 / 1e6;
const LOAD = 'mcp__loadout__load_skill', FIND = 'mcp__loadout__find_tools';
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0), mean = (xs: number[]) => sum(xs) / xs.length;
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * p; return s[Math.floor(i)]! + (s[Math.ceil(i)]! - s[Math.floor(i)]!) * (i % 1); };
const med = (xs: number[]) => q(xs, 0.5);
/** Median paired difference with a percentile bootstrap over prompts. */
function paired(d: number[], digits = 0): string {
  if (!d.length) return 'no pairs';
  const r = rng(25), draws = Array.from({ length: 4000 }, () => med(d.map(() => d[Math.floor(r() * d.length)]!)));
  return `${med(d).toFixed(digits)} (${q(draws, 0.025).toFixed(digits)} to ${q(draws, 0.975).toFixed(digits)}), n = ${d.length}`;
}
const total = (x: any) => x.uncached + x.write + x.read;
const count = (r: any, tool: string) => r.calls.filter((c: any) => c.tool === tool).length;
const useful = (r: any) => r.usefulOpened.length + r.usefulInjected.length > 0, any = (r: any) => r.opened.length + r.injected.length > 0;
/** Sensitivity, added after review: Claude Code shows the model only a preview of hook context over 10,000 characters (#108). */
const HOOK_CAP = 10_000, whole = (r: any) => r.usefulOpened.length > 0 || (r.contextChars <= HOOK_CAP && r.usefulInjected.length > 0);
/** Cached tokens lost between requests: what a request read short of everything its predecessor had read or written. */
const lost = (r: any) => sum(r.requests.slice(1).map((x: any, i: number) => Math.max(0, r.requests[i].read + r.requests[i].write - x.read)));

function compare(title: string, file: string): void {
  if (!existsSync(join(HERE, file))) return;
  const rows = readJsonl<any>(join(HERE, file)), valid = rows.filter((r) => !r.problem), opening = rows.some((r) => r.stop === 'opening');
  const arms = ['today', 'load', 'both'].filter((a) => valid.some((r) => r.arm === a));
  const by = new Map(arms.map((a) => [a, new Map(valid.filter((r) => r.arm === a).map((r) => [r.id, r]))]));
  const ids = [...by.get('today')!.keys()].filter((id) => arms.every((a) => by.get(a)!.has(id)));
  const needs = ids.filter((id) => by.get('today')!.get(id).useful.length), quiet = ids.filter((id) => !needs.includes(id));
  console.log(`\n## ${title}: ${ids.length} prompts (${needs.length} need a skill); invalid runs: ${rows.filter((r) => r.problem).map((r) => `${r.arm} ${r.id}: ${r.problem}`).join('; ') || 'none'}\n`);
  console.log(`| | ${arms.join(' | ')} |\n|---|${arms.map(() => '---:|').join('')}`);
  const line = (name: string, f: (rs: any[]) => string | number, on = ids) => console.log(`| ${name} | ${arms.map((a) => f(on.map((id) => by.get(a)!.get(id)))).join(' | ')} |`);
  if (!opening) {
    line('Useful skill in context, when needed', (rs) => `${rs.filter(useful).length} of ${rs.length}`, needs);
    line('...sensitivity: opened, or injected within the host cap', (rs) => `${rs.filter(whole).length} of ${rs.length}`, needs);
    line('Any skill in context, when none needed', (rs) => `${rs.filter(any).length} of ${rs.length}`, quiet);
  }
  line('Runs that opened a skill with load_skill', (rs) => rs.filter((r) => r.skillReq !== null).length);
  line('...of those, after a ToolSearch call', (rs) => rs.filter((r) => r.skillReq !== null && r.requests.slice(0, r.skillReq).some((x: any) => x.tools.includes('ToolSearch'))).length);
  // A run stopped in its opening phase leaves its last calls unanswered; those are not failures, so only whole runs count here.
  if (!opening) line('Failed load_skill calls', (rs) => sum(rs.map((r) => r.calls.filter((c: any) => c.tool === LOAD && !c.ok).length)));
  line('ToolSearch calls', (rs) => sum(rs.map((r) => count(r, 'ToolSearch'))));
  line('find_tools calls', (rs) => sum(rs.map((r) => count(r, FIND))));
  line('Cached tokens lost between requests', (rs) => sum(rs.map(lost)));
  if (!opening) {
    line('Model requests, median', (rs) => med(rs.map((r) => r.requests.length)));
    line('Wall time, median, s', (rs) => (med(rs.map((r) => r.wallMs)) / 1000).toFixed(1));
    line('Claude and Jev, mean per run, $', (rs) => mean(rs.map((r) => r.claudeUsd + r.jev.inputTokens * JEV)).toFixed(4));
  }
  for (const arm of arms.slice(1)) {
    const both = ids.map((id) => [by.get('today')!.get(id), by.get(arm)!.get(id)] as const), open = both.filter(([a, b]) => a.skillReq !== null && b.skillReq !== null);
    const gain = both.filter(([a, b]) => a.useful.length && useful(b) && !useful(a)).length, loss = both.filter(([a, b]) => a.useful.length && !useful(b) && useful(a)).length;
    console.log(`\n**${arm} minus today**, median of pairs (95% bootstrap)\n`);
    if (!opening) console.log(`- useful skill: gained ${gain}, lost ${loss}${gain + loss ? `, exact sign test p = ${exactSignTest(gain, loss).toPrecision(2)}` : ''}`);
    if (!opening) console.log(`- sensitivity, opened or injected within the host cap: gained ${both.filter(([a, b]) => a.useful.length && whole(b) && !whole(a)).length}, lost ${both.filter(([a, b]) => a.useful.length && !whole(b) && whole(a)).length}`);
    // Exploratory, added after the runs: Jev answers the same prompt a little differently each time, so the arms were not always offered the same skills.
    const offered = (r: any) => JSON.stringify([[...r.listed].sort(), [...r.injected].sort()]), same = both.filter(([a, b]) => offered(a) === offered(b));
    if (!opening) console.log(`- exploratory, the ${same.length} of ${both.length} pairs where the hook offered both arms the same skills: gained ${same.filter(([a, b]) => a.useful.length && useful(b) && !useful(a)).length}, lost ${same.filter(([a, b]) => a.useful.length && !useful(b) && useful(a)).length}`);
    const show = (name: string, on: typeof both, f: (r: any) => number, digits = 0) => console.log(`- ${name}: ${paired(on.map(([a, b]) => f(b) - f(a)), digits)}`);
    show('first request, input tokens, where the hook wrote equally much', both.filter(([a, b]) => a.contextChars === b.contextChars), (r) => total(r.requests[0]));
    show('requests to skill', open, (r) => r.skillReq);
    show('time to skill, s', open, (r) => r.skillMs / 1000, 2);
    if (opening) continue;
    show('model requests', both, (r) => r.requests.length);
    show('wall time, s', both, (r) => r.wallMs / 1000, 1);
    show('wall time without the hook, s', both, (r) => (r.wallMs - r.hookMs) / 1000, 1);
    show('cache-weighted input (write 2x, read 0.1x as on Haiku), prefix cold', both, (r) => { const w = sum(r.requests.map((x: any) => x.write)) + r.requests[0].read, rd = sum(r.requests.map((x: any) => x.read)) - r.requests[0].read; return sum(r.requests.map((x: any) => x.uncached)) + 2 * w + 0.1 * rd; });
    show('output tokens', both, (r) => r.output);
    show('Claude and Jev, $', both, (r) => r.claudeUsd + r.jev.inputTokens * JEV, 4);
  }
  if (arms.includes('both')) {
    const open = ids.map((id) => [by.get('load')!.get(id), by.get('both')!.get(id)] as const).filter(([a, b]) => a.skillReq !== null && b.skillReq !== null);
    console.log(`\n**both minus load**: time to skill, s: ${paired(open.map(([a, b]) => (b.skillMs - a.skillMs) / 1000), 2)}`);
  }
  // A stopped run reports no cost: its input is priced from the token counts (Sonnet), and its output is unknown.
  const spent = opening ? sum(rows.flatMap((r) => r.requests.map((x: any) => (x.uncached * 2 + x.write * 4 + x.read * 0.1) / 1e6))) : sum(rows.map((r) => r.claudeUsd ?? 0));
  console.log(`\nSpent: Claude $${spent.toFixed(3)}${opening ? ' for input; output not reported' : ''}, Jev $${(sum(rows.map((r) => r.jev.inputTokens)) * JEV).toFixed(3)}.`);
}

compare('Dev, Haiku 5.5', 'rows-dev-haiku.jsonl');
compare('Dev, Sonnet 5.6, opening phase', 'rows-dev-sonnet.jsonl');
compare('Test, Haiku 5.5', 'rows-test-haiku.jsonl');

/** USD per million tokens: input, 1-hour write, read, output (platform.claude.com pricing, read 2026-12-24; prompts under 100K). */
const PRICES = { 'Haiku 5.5': [0.1, 0.2, 0.01, 0.5], 'Sonnet 5.6': [2, 4, 0.1, 10], 'Opus 5.6': [4, 8, 0.2, 20] } as const;
/** load_skill's definition: added to the first request when upfront, returned by ToolSearch when not. */
const ADDED = 211;
{
  const rows = ['rows-dev-haiku.jsonl', 'rows-test-haiku.jsonl'].flatMap((f) => (existsSync(join(HERE, f)) ? readJsonl<any>(join(HERE, f)) : [])).filter((r) => !r.problem);
  const load = new Map(rows.filter((r) => r.arm === 'load').map((r) => [r.id, r]));
  const today = rows.filter((r) => r.arm === 'today' && load.has(r.id)), open = today.filter((r) => r.skillReq !== null && load.get(r.id).skillReq !== null);
  // The detour: the first request with ToolSearch in it. Its growth (its output, the definition and any parallel Glob) stays in the context.
  const detours = open.flatMap((r) => { const i = r.requests.findIndex((x: any) => x.tools.includes('ToolSearch')); return i >= 0 && i + 1 < r.requests.length ? [{ prompt: total(r.requests[i]), growth: total(r.requests[i + 1]) - total(r.requests[i]) }] : []; });
  const saved = mean(open.map((r) => r.skillReq - load.get(r.id).skillReq)), requests = med(today.map((r) => r.requests.length));
  // The median growth is too generous to the change: most detours also ran a Glob and thought, as the other arm does. The smallest one is the floor.
  const prompt = med(detours.map((d) => d.prompt)), high = med(detours.map((d) => d.growth)), low = Math.min(...detours.map((d) => d.growth));
  console.log(`\n## Break-even, load against today\n\nHaiku token counts from ${open.length} pairs that opened a skill: ${saved.toFixed(2)} requests saved per opening (mean), on a prompt of ${prompt} tokens that then grew by ${low} (smallest) to ${high} (median); ${requests} requests per session (median).\n`);
  console.log('| Prices, requests per session | Added, per 1,000 sessions | Saved, per 1,000 sessions that open a skill | Break-even share of sessions |\n|---|---:|---:|---:|');
  for (const [name, [, write, read, out]] of Object.entries(PRICES)) {
    for (const r of [requests, 30]) {
      const cost = ADDED * (write + read * (r - 1)) / 1e3;
      const gain = (growth: number) => saved * (prompt * read + (growth - ADDED) * out + growth * (write + read * (r - 2))) / 1e3;
      console.log(`| ${name}, ${r} | $${cost.toFixed(2)} | $${gain(low).toFixed(2)} to $${gain(high).toFixed(2)} | ${Math.round(100 * cost / gain(high))}% to ${Math.round(100 * cost / gain(low))}% |`);
    }
  }
  console.log(`\nSessions that opened a skill here: today ${today.filter((r) => r.skillReq !== null).length} of ${today.length}, load ${today.filter((r) => load.get(r.id).skillReq !== null).length} of ${today.length}.`);
}
