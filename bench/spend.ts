/** What a run's paid calls cost. Each is written down as it starts and as it ends, so failed answers, retries and stopped runs count too. */
import { appendFileSync, existsSync } from 'node:fs';
import type { JevUsageEvent } from '../src/jev-usage.js';
import { readJsonl } from './lib.js';

/** The list price of jev-1.13.0 and jev-1.16.0 (docs.typesafe.ai/models, read 2026-12-27). A temporary discount is not counted. */
const JEV_USD_PER_TOKEN = 0.042 / 1e6;
/** An estimate for a call that never said what it cost: a timeout, an HTTP error, a process that was stopped. The largest stored Jev call has 21,902 tokens. */
const UNKNOWN_USD = { jev: 25_000 * JEV_USD_PER_TOKEN, claude: 1 };

interface Spending { start: () => void; end: (usd: number) => void; usd: () => number }
export function spending(file: string, of: keyof typeof UNKNOWN_USD): Spending {
  let open = 0, usd = 0;
  const add = (call: { start?: true; usd?: number }) => { if (call.start) open++; else (open--, (usd += call.usd!)); };
  if (existsSync(file)) readJsonl<{ start?: true; usd?: number }>(file).forEach(add);
  const write = (call: { start?: true; usd?: number }) => { appendFileSync(file, JSON.stringify(call) + '\n'); add(call); };
  return { start: () => write({ start: true }), end: (cost) => write({ usd: cost }), usd: () => usd + open * UNKNOWN_USD[of] };
}

/** For jevClient(): a call that ends without a token count stays open. */
export const jevUsage = (spent: Spending) => (e: JevUsageEvent): void => {
  if (e.type === 'start') spent.start();
  else if (e.type === 'finish' && e.inputTokens !== null) spent.end(e.inputTokens * JEV_USD_PER_TOKEN);
};
