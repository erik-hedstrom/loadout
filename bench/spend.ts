/** What a run's Jev calls cost. Each call is written down as it starts and as it ends, so failed decisions, retries and stopped runs count too. */
import { appendFileSync, existsSync } from 'node:fs';
import type { JevUsageEvent } from '../src/jev-usage.js';
import { readJsonl } from './lib.js';

/** For a call whose token count never came: a timeout, an HTTP error, a process that was stopped. The largest stored call has 21,902. */
const UNKNOWN_TOKENS = 25_000;
/** The list price of jev-1.13.0 and jev-1.16.0 (docs.typesafe.ai/models, read 2026-12-27). A temporary discount is not counted. */
const USD_PER_TOKEN = 0.042 / 1e6;

export function jevSpending(file: string): { onUsage: (event: JevUsageEvent) => void; usd: () => number } {
  const events = existsSync(file) ? readJsonl<{ start?: true; tokens?: number }>(file) : [];
  let started = 0, counted = 0, tokens = 0;
  const add = (e: { start?: true; tokens?: number }) => { if (e.start) started++; else (counted++, (tokens += e.tokens!)); };
  events.forEach(add);
  const write = (e: { start?: true; tokens?: number }) => { appendFileSync(file, JSON.stringify(e) + '\n'); add(e); };
  return {
    onUsage: (e) => { if (e.type === 'start') write({ start: true }); else if (e.type === 'finish' && e.inputTokens !== null) write({ tokens: e.inputTokens }); },
    usd: () => (tokens + (started - counted) * UNKNOWN_TOKENS) * USD_PER_TOKEN,
  };
}
