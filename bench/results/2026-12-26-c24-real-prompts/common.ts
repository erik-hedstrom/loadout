/** C24: the private manifest and the checkouts both parts use. The private folder is always an argument; nothing here prints a prompt or deletes a file. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Event } from '../../stream.js';

export const HERE = import.meta.dirname;
export const REPO = resolve(HERE, '..', '..', '..');
export const ROOT = join(tmpdir(), 'loadout-c24');

export interface Prompt { id: string; ts: string; stratum: 'erik' | 'agent'; drop: string | null; use: boolean; text: string }
export interface Manifest { prompts: Prompt[]; qualify: string[]; sequences: string[][] }
export const manifest = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const byHash = (a: string, b: string) => sha(a).localeCompare(sha(b));

/** Skills whose instructions the agent opened. Not ab.ts's openedSkills(): that also counts a SKILL.md path inside text the agent wrote. */
export const opened = (events: Event[]): string[] => [...new Set(events.filter((e) => e.ok).flatMap((e) => {
  let input: any = {};
  try { input = JSON.parse(e.detail); } catch { return []; }
  if (e.tool === 'Skill' || e.tool.endsWith('__load_skill')) return [String(input.skill ?? input.key)];
  const read = e.tool === 'Read' ? /skills[\\/]([\w.-]+)[\\/]SKILL\.md$/.exec(String(input.file_path)) : null;
  return read ? [read[1]!] : [];
}))];

export interface Tokens { uncached: number; write5m: number; write1h: number; read: number; output: number; thinking: number }
/** Tokens of one turn, from its result event: with partial messages on, an assistant event's output count is only what had been written by then. */
export function turnTokens(result: any): Tokens {
  const t: Tokens = { uncached: 0, write5m: 0, write1h: 0, read: 0, output: 0, thinking: 0 };
  for (const u of Object.values<any>(result.model_usage_since_last_result ?? {})) {
    t.uncached += u.inputTokens; t.write5m += u.cacheCreationEphemeral5mInputTokens; t.write1h += u.cacheCreationEphemeral1hInputTokens;
    t.read += u.cacheReadInputTokens; t.output += u.outputTokens; t.thinking += u.thinkingTokens ?? 0;
  }
  return t;
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** The last commit of main before the prompt, or main's first one for a prompt older than the repository. */
export const commitBefore = (ts: string) =>
  git('-C', REPO, 'rev-list', '-1', '--first-parent', `--before=${ts}`, 'main') || git('-C', REPO, 'rev-list', '--max-parents=0', 'main').split('\n')[0]!;

/** A repository named `loadout` that holds this commit, its history and nothing newer, without a remote. Made once per commit. */
export function checkout(commit: string): string {
  const parent = join(ROOT, 'base', commit.slice(0, 12)), dir = join(parent, 'loadout');
  if (existsSync(dir)) return dir;
  mkdirSync(parent, { recursive: true });
  // Built under another name, so an interrupted run never leaves half a checkout as the real one.
  const building = mkdtempSync(join(parent, 'building-'));
  git('init', '-q', '-b', 'main', building);
  git('-C', building, 'fetch', '-q', '--no-tags', REPO, commit);
  git('-C', building, 'reset', '-q', '--hard', commit);
  // It names the folder the commit came from.
  writeFileSync(join(building, '.git', 'FETCH_HEAD'), '');
  if (git('-C', building, 'remote')) throw new Error('the checkout has a remote');
  renameSync(building, dir);
  return dir;
}
