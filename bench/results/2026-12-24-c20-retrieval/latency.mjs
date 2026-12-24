// C20: Jev's share of the recorded decision time, from the stored 1.13.0 sweeps (all rows Jev answered). No calls.
//   node bench/results/2026-12-24-c20-retrieval/latency.mjs
import { readFileSync } from 'node:fs';

const at = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(p * values.length) - 1];
const cell = (values) => `${at(values, 0.5)} / ${at(values, 0.95)}`;
console.log('| Sweep | Rows | Whole decision, p50 / p95 ms | Jev calls | Everything local | Mean cost |\n|---|---:|---:|---:|---:|---:|');
for (const sweep of ['2026-10-08T13-13-52', '2026-10-16T17-54-45', '2026-10-16T18-15-07', '2026-10-16T18-22-14', '2026-12-24T11-57-32']) {
  const rows = readFileSync(new URL(`../${sweep}-sweep/decisions.jsonl`, import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.raw);
  const jev = rows.map((r) => r.raw.wide.ms + r.raw.close.ms);
  console.log(`| ${sweep} | ${rows.length} | ${cell(rows.map((r) => r.ms))} | ${cell(jev)} | ${cell(rows.map((r, i) => r.ms - jev[i]))} | $${(rows.reduce((sum, r) => sum + r.costUsd, 0) / rows.length).toFixed(5)} |`);
}
