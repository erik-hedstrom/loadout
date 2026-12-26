/** C23: the two arms, and what each decides from the stored Jev answers. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { capabilityKey } from '../../../src/library.js';
import { decide } from '../../../src/route.js';
import { readJsonl } from '../../lib.js';
import { candidate, storedPolicy } from '../../need-audit.js';
import type { SweepRow } from '../../sweep.js';

export type Form = 'short' | 'full';
export interface Arm { name: string; model: string; gate: number }
/** The control, then the candidate. Every other policy value is the shipped one (storedPolicy). */
export const ARMS: Arm[] = [{ name: '1.13.0', model: 'jev-1.13.0', gate: 0.5 }, { name: '1.16.0', model: 'jev-1.16.0', gate: 0.3 }];
export const dirOf = (form: Form, arm: Arm) => `${form}-${arm.name}`;

export interface Outcome { loaded: string[]; offered: string[]; injected?: string }
export function outcome(row: SweepRow, gate: number): Outcome {
  const raw = row.raw!;
  const d = decide(raw, new Map(raw.shortlist.map((k) => [k, candidate(raw.sources?.[k])])), { ...storedPolicy, need: gate });
  const top = d.selected.find((s) => s.inject);
  return { loaded: d.selected.map((s) => capabilityKey(s.capability)), offered: d.suggested.map((s) => capabilityKey(s.capability)), ...(top ? { injected: capabilityKey(top.capability) } : {}) };
}

/** Ratings by `<request id> <skill key>`. The earlier passes win: a skill is rated again only if nobody had rated it. */
export function ratings(root: string, form: Form): Map<string, string> {
  const files = ['-f7', '-offers', ''].map((pass) => join(root, `judge-${form}${pass}`, 'judge-verdicts.jsonl')).filter((f) => existsSync(f));
  return new Map(files.flatMap((f) => readJsonl<{ id: string; loaded: { key: string; rating: string }[] }>(f)).flatMap((v) => v.loaded.map((l) => [`${v.id} ${l.key}`, l.rating] as const)));
}
