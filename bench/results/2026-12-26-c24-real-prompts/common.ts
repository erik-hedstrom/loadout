/** C24: the private manifest and the checkouts both parts use. The private folder is always an argument; nothing here prints a prompt or deletes a file. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const HERE = import.meta.dirname;
export const REPO = resolve(HERE, '..', '..', '..');
export const ROOT = join(tmpdir(), 'loadout-c24');

export interface Prompt { id: string; ts: string; stratum: 'erik' | 'agent'; drop: string | null; use: boolean; text: string }
export interface Manifest { prompts: Prompt[]; qualify: string[]; sequences: string[][] }
export const manifest = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const byHash = (a: string, b: string) => sha(a).localeCompare(sha(b));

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
