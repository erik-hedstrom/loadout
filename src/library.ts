import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { paths, withoutKey } from './config.js';
import { isLinked, isPlainFolder, isPresent, leadsToNetwork, writeCacheFile } from './safefs.js';
import { systemError } from './system-error.js';
import type { Capability, McpServerConfig } from './types.js';

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n-{3,}(?:[ \t]+#[^\r\n]*|[ \t]*)(?=\r?\n|$)/;
// Used only when no line closes the block properly: text straight after the dashes must not lose a manual flag.
const LOOSE_FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---/;
const matchFrontmatter = (text: string) => FRONTMATTER.exec(text) ?? LOOSE_FRONTMATTER.exec(text);
const OPENS_FRONTMATTER = /^\uFEFF?\s*---/;
/** Provenance written next to each installed skill: where it came from, so re-adding updates in place. */
const SOURCE_FILE = '.loadout-source.json';
/** Budgets against hostile or accidental giant repositories. */
export const LIMITS = {
  cloneMs: 120_000,
  manifestBytes: 256 * 1024,
  skillFiles: 2_000,
  skillBytes: 20 * 1024 * 1024,
  skillDepth: 10,
  skillsPerAdd: 3_000,
  discoveryEntries: 200_000,
};

/**
 * Open a regular file inside `root` through a single descriptor. The last path
 * component is never a symlink (O_NOFOLLOW, or a check first on Windows, which
 * lacks it), and what was actually opened is checked to lie inside `root`:
 * through /proc on Linux, elsewhere by matching
 * the descriptor's inode with the resolved path's. Swapping a path component
 * between a check and the read therefore cannot redirect it. Throws otherwise.
 * Callers that read a folder more than once pin `realRoot`, so a folder replaced in between is not trusted anew.
 */
export function openConfined(root: string, rel: string, realRoot = realpathSync(root)): { fd: number; size: number } {
  if (isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) throw new Error('give a path relative to the skill folder');
  // Opening a link on Windows would already contact the machine it names.
  if (constants.O_NOFOLLOW === undefined && ((/[\\/]/.test(rel) && leadsToNetwork(join(realRoot, rel), realRoot)) || isLinked(join(root, rel)))) {
    throw new Error('no such file in the skill');
  }
  let fd: number;
  try {
    // Reject FIFOs through fstat without waiting for a writer to open them.
    fd = openSync(join(root, rel), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch {
    throw new Error('no such file in the skill');
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw new Error('no such file in the skill');
    let opened: string;
    if (process.platform === 'linux') {
      opened = readlinkSync(`/proc/self/fd/${fd}`);
    } else {
      opened = realpathSync(join(root, rel));
      const now = statSync(opened);
      if (now.ino !== st.ino || now.dev !== st.dev) throw new Error('the file changed while it was opened');
    }
    if (!isInside(realRoot, opened)) throw new Error('path leaves the skill folder');
    return { fd, size: st.size };
  } catch (err) {
    closeSync(fd);
    throw err;
  }
}

/** Read a whole file that `openConfined` accepts, up to `maxBytes`. */
export function readConfined(root: string, rel: string, maxBytes: number, realRoot = realpathSync(root)): Buffer {
  const { fd, size } = openConfined(root, rel, realRoot);
  try {
    if (size > maxBytes) throw new Error(`the file is larger than ${Math.round(maxBytes / 1024)} KB`);
    const buf = Buffer.alloc(size);
    return buf.subarray(0, readSync(fd, buf, 0, size, 0));
  } finally {
    closeSync(fd);
  }
}

/**
 * Copy the skill at `root`, its real path from the scan, which is not resolved again: a link that took its place or
 * that of a folder above it is refused. `forLibrary` leaves out links and tooling folders inside it; otherwise a link is refused.
 */
export function copySkillConfined(root: string, destination: string, allowManual = false, forLibrary = false): void {
  let files = 0;
  let bytes = 0;
  let manifest = 'SKILL.md';
  const walk = (rel: string, depth: number): void => {
    const path = join(root, rel);
    if (forLibrary && rel && SKIP_DIRS.has(basename(rel))) return;
    const st = lstatSync(path);
    if (st.isSymbolicLink()) {
      if (forLibrary && rel) return;
      throw new Error('skill contains a link');
    }
    if (st.isDirectory()) {
      if (depth > LIMITS.skillDepth) throw new Error(`skill nested deeper than ${LIMITS.skillDepth} folders`);
      mkdirSync(join(destination, rel), { recursive: true });
      const entries = readdirSync(path);
      // On a case-sensitive volume a separate skill.md can be an ordinary supporting file.
      if (!rel && !entries.includes(manifest)) manifest = entries.find(e => e.toLowerCase() === 'skill.md') ?? manifest;
      for (const entry of entries) walk(join(rel, entry), depth + 1);
    } else if (st.isFile()) {
      if (++files > LIMITS.skillFiles) throw new Error(`skill has more than ${LIMITS.skillFiles} files`);
      const maxBytes = Math.min(LIMITS.skillBytes - bytes, rel === manifest ? LIMITS.manifestBytes : LIMITS.skillBytes);
      const body = readConfined(root, rel, maxBytes, root);
      // Check the bytes about to enter the session, even if the decision predates an update.
      if (rel === manifest && !allowManual && manualOnly(parseFrontmatter(body.toString('utf8')))) {
        throw new Error('skill became manual-only during launch, retry with the updated library');
      }
      bytes += body.length;
      writeFileSync(join(destination, rel), body, { mode: st.mode });
    } else throw new Error('not a regular skill file');
  };
  walk('', 0);
}

/** A skill's SKILL.md text, or undefined if it is missing, a link, outside the folder or oversized. */
export function readManifest(dir: string, realRoot?: string): string | undefined {
  try {
    return readConfined(dir, 'SKILL.md', LIMITS.manifestBytes, realRoot).toString('utf8');
  } catch {
    return undefined;
  }
}

/** Folders never searched for skills or copied with them. */
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'target', '.venv', 'venv', '__pycache__']);

interface SkillSource {
  /** e.g. `github.com/obra/superpowers` or an absolute local path. */
  origin: string;
  /** Skill folder relative to the origin root. */
  path: string;
  revision?: string;
  addedAt: string;
}

/** `root` is the skill folder's real path. */
function readSource(root: string): SkillSource | undefined {
  try {
    return JSON.parse(readConfined(root, SOURCE_FILE, LIMITS.manifestBytes, root).toString('utf8')) as SkillSource;
  } catch {
    return undefined;
  }
}

export function parseFrontmatter(text: string): Record<string, unknown> {
  const closed = FRONTMATTER.exec(text)?.[1];
  let meta: Record<string, unknown> | undefined;
  try {
    const parsed: unknown = parseYaml(matchFrontmatter(text)?.[1] ?? '', { logLevel: 'error' });
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed as Record<string, unknown>;
  } catch {
    // Searched below, like a header without a proper end.
  }
  if (closed !== undefined && meta) return meta;
  // A malformed description, duplicate key or closing line must not erase a visible opt-out. Without a proper closing
  // line nobody can tell where the header ends, so a line anywhere in the file counts.
  for (const [, value] of (closed ?? (OPENS_FRONTMATTER.test(text) ? text : '')).matchAll(/^[ \t]*["']?disable-model-invocation["']?[ \t]*:(.*)$/gm)) {
    if (!/^\s*(["']?)(?:false|no|off|0)\1\s*(?:#.*)?$/i.test(value!)) return { ...meta, 'disable-model-invocation': true };
  }
  return meta ?? {};
}

// Claude Code accepts these boolean spellings even when the YAML parser returns a string.
export function manualOnly(meta: Record<string, unknown>): boolean {
  const flag = meta['disable-model-invocation'];
  // YAML folds an indented closing line into the value ("true ---"), so what follows the word does not count.
  return flag === true || flag === 1 || (typeof flag === 'string' && /^(?:true|yes|on|1)(?=\s|$)/i.test(flag.trim()));
}

/** `root` is the folder's real path, for a caller that knows it; `dir` may lead there through links. */
export function parseSkill(dir: string, root?: string): Capability | undefined {
  try {
    root ??= realpathSync(dir);
  } catch {
    return undefined;
  }
  // Never follow a symlinked manifest, and never read an outsized one whole.
  const text = readManifest(root, root);
  if (text === undefined) return undefined;
  const meta = parseFrontmatter(text);
  const name = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : basename(dir);
  const description = typeof meta.description === 'string' ? meta.description.trim() : '';
  return skillCapability(dir, root, name, description, manualOnly(meta), readSource(root)?.origin);
}

function skillCapability(dir: string, root: string, name: string, description: string, manual: boolean, origin: unknown): Capability {
  // The id is the library folder, which is unique; the name is what the skill calls itself.
  const skill: Capability = {
    id: `skill:${basename(dir)}`, kind: 'skill', name, description, ...(manual ? { disableModelInvocation: true } : {}), source: dir,
    ...(origin && typeof origin === 'string' ? { origin } : {}),
  };
  scanned.set(skill, { root });
  return skill;
}

function subdirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => join(dir, e.name));
}

interface McpFile {
  /** Standard MCP config plus loadout-only fields, which are stripped before launch. */
  mcpServers?: Record<string, McpServerConfig & { description?: string; autoApprove?: boolean; gateway?: boolean }>;
}

export function readMcpServers(libraryDir: string): NonNullable<McpFile['mcpServers']> {
  const file = join(libraryDir, 'mcp.json');
  if (!existsSync(file)) return {};
  const text = readFileSync(file, 'utf8');
  let config: McpFile;
  try {
    config = JSON.parse(text) as McpFile;
  } catch {
    throw new Error('library mcp.json is not valid JSON');
  }
  return config.mcpServers ?? {};
}

const SCAN_CACHE_FILE = 'library-scan.json';
const SCAN_CACHE_BYTES = 32 * 1024 * 1024;
const RACY_WINDOW_MS = 2_000;
// Bump when parsing or cacheability changes: file fingerprints cannot detect changes to the code.
const SCAN_CACHE_VERSION = 7;
type CachedSkill = [folder: string, stamp: string, name: string, description: string, origin: string, disableModelInvocation: boolean];
interface ScanCache {
  version: typeof SCAN_CACHE_VERSION;
  root: string;
  skills: CachedSkill[];
}

function fileStamp(file: string, cutoffNs: bigint, absent?: string): string | undefined {
  try {
    const st = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    if (!st) return absent;
    // Coarse timestamp ticks can hide same-size edits during a scan; recent files must be parsed again.
    if (st.mtimeNs >= cutoffNs || st.ctimeNs >= cutoffNs) return undefined;
    // ctime catches edits with restored mtimes; inode and mode catch replacements and permission changes.
    return st.isFile() && st.size <= LIMITS.manifestBytes ? `${st.dev}:${st.ino}:${st.mode}:${st.size}:${st.mtimeNs}:${st.ctimeNs}` : undefined;
  } catch {
    return undefined;
  }
}

const manifestStamp = (dir: string, cutoffNs: bigint) => fileStamp(join(dir, 'SKILL.md'), cutoffNs);

/** What a cached entry was read from: the manifest, and the provenance file if there is one. */
function entryStamp(dir: string, cutoffNs: bigint): string | undefined {
  const manifest = manifestStamp(dir, cutoffNs);
  const source = manifest && fileStamp(join(dir, SOURCE_FILE), cutoffNs, 'none');
  return source && `${manifest} ${source}`;
}

function readScanCache(dir: string, root: string): ScanCache | undefined {
  try {
    if (!isPlainFolder(dir)) return undefined;
    const cache: unknown = JSON.parse(readConfined(dir, SCAN_CACHE_FILE, SCAN_CACHE_BYTES).toString('utf8'));
    if (!cache || typeof cache !== 'object') return undefined;
    const c = cache as Partial<ScanCache>;
    if (c.version !== SCAN_CACHE_VERSION || c.root !== root || !Array.isArray(c.skills)) return undefined;
    for (const entry of c.skills) {
      if (!Array.isArray(entry) || entry.length !== 6 || !entry.slice(0, 5).every(v => typeof v === 'string') || typeof entry[5] !== 'boolean') return undefined;
    }
    return c as ScanCache;
  } catch {
    return undefined;
  }
}

// File-backed skills can change between Jev requests or during a long-lived MCP session.
// In-memory benchmark candidates have no manifest to check.
const scanned = new WeakMap<Capability, { root: string; stamp?: string }>();

/**
 * The real path a skill was scanned from, to read its files against. Throws when a link has taken the place of the
 * folder or of one above it, without following it: on Windows that alone can contact the machine it names.
 */
export function skillRoot(skill: Capability): string {
  const root = scanned.get(skill)?.root;
  if (root === undefined) return realpathSync(skill.source);
  if (leadsToNetwork(root) || realpathSync(root) !== root) throw new Error('the skill folder was replaced by a link');
  return root;
}

function currentManifest(skill: Capability): string | undefined {
  try {
    const root = skillRoot(skill);
    return readManifest(root, root);
  } catch {
    return undefined;
  }
}

const checkedParents = new Map<string, boolean>();

/** Whether a link now leads to a library's skills folder. Asked for each skill in turn, so one pass over them shares the answer. */
function isMoved(parent: string): boolean {
  let moved = checkedParents.get(parent);
  if (moved === undefined) {
    if (!checkedParents.size) queueMicrotask(() => checkedParents.clear());
    try {
      moved = leadsToNetwork(parent) || realpathSync(parent) !== parent;
    } catch {
      moved = true;
    }
    checkedParents.set(parent, moved);
  }
  return moved;
}

export function canAutoInvoke(skill: Capability): boolean {
  if (skill.disableModelInvocation) return false;
  const seen = scanned.get(skill);
  if (!seen) return true;
  // Even looking at a file behind a new link could contact the machine it names.
  if (isMoved(dirname(seen.root))) return false;
  if (seen.stamp && !isLinked(seen.root) && seen.stamp === manifestStamp(seen.root, BigInt(Date.now() - RACY_WINDOW_MS) * 1_000_000n)) return true;
  const text = currentManifest(skill);
  return text !== undefined && !manualOnly(parseFrontmatter(text));
}

export function scanLibrary(libraryDir: string, options: { cache?: boolean; skipped?: string[] } = {}): Capability[] {
  const folder = join(libraryDir, 'skills');
  const root = existsSync(folder) ? realpathSync(folder) : '';
  const dirs = subdirs(folder);
  // Routing opts in; audit, doctor and other read-only callers must neither create nor refresh the cache.
  const cacheDir = options.cache ? paths.index() : undefined;
  const cache = cacheDir ? readScanCache(cacheDir, root) : undefined;
  const cutoffNs = BigInt(Date.now() - RACY_WINDOW_MS) * 1_000_000n;
  const byFolder = new Map(cache?.skills.map(entry => [entry[0], entry]));
  const skills: CachedSkill[] = [];
  let changed = cache === undefined;
  const capabilities: Capability[] = [];
  for (const dir of dirs) {
    // A skill folder named "mcp:x" would share the key of the server x.
    if (basename(dir).startsWith('mcp:') || unofferable(basename(dir))) {
      options.skipped?.push(basename(dir));
      continue;
    }
    const real = join(root, basename(dir));
    const stamp = cacheDir ? entryStamp(dir, cutoffNs) : undefined;
    const cached = byFolder.get(basename(dir));
    const hit = stamp !== undefined && cached?.[1] === stamp;
    const skill = hit ? skillCapability(dir, real, cached[2], cached[3], cached[5], cached[4]) : parseSkill(dir, real);
    if (skill) capabilities.push(skill);
    // A provenance file that gave no origin may only have been busy, and routing tells same-named skills apart by origin.
    const complete = skill?.origin !== undefined || stamp?.endsWith(' none');
    const cacheable = cacheDir && skill && complete && stamp !== undefined && (hit || entryStamp(dir, cutoffNs) === stamp);
    if (cacheable) {
      scanned.set(skill, { root: real, stamp: stamp.split(' ')[0] });
      skills.push([basename(dir), stamp, skill.name, skill.description, skill.origin ?? '', skill.disableModelInvocation === true]);
    }
    if (!hit && (cached || cacheable)) changed = true;
  }

  const mcpFile = join(libraryDir, 'mcp.json');
  for (const [name, { description = '', autoApprove, gateway, ...server }] of Object.entries(readMcpServers(libraryDir))) {
    // A server named "mcp:x" would share the key of a server named "x"; an empty name cannot be sent back.
    if (name === '' || name.startsWith('mcp:') || unofferable(`mcp:${name}`)) {
      options.skipped?.push(`mcp:${name}`);
      continue;
    }
    capabilities.push({ id: `mcp:${name}`, kind: 'mcp', name, description, source: mcpFile, server, autoApprove: autoApprove === true, gateway: gateway === true });
  }

  if (cacheDir && (changed || skills.length !== cache?.skills.length)) writeCacheFile(cacheDir, SCAN_CACHE_FILE, JSON.stringify({ version: SCAN_CACHE_VERSION, root, skills }), 'library metadata');
  return capabilities;
}

/** Where the library's skills came from: one entry per origin, with the revisions seen and a skill count. */
export function librarySources(libraryDir: string): { origin: string; skills: number; revisions: string[] }[] {
  const byOrigin = new Map<string, { skills: number; revisions: Set<string> }>();
  const skills = join(libraryDir, 'skills');
  for (const dir of existsSync(skills) ? subdirs(realpathSync(skills)) : []) {
    const s = readSource(dir);
    const key = s?.origin ?? '(unknown)';
    const e = byOrigin.get(key) ?? { skills: 0, revisions: new Set<string>() };
    e.skills++;
    if (s?.revision) e.revisions.add(s.revision);
    byOrigin.set(key, e);
  }
  return [...byOrigin]
    .map(([origin, e]) => ({ origin, skills: e.skills, revisions: [...e.revisions] }))
    .sort((a, b) => b.skills - a.skills || a.origin.localeCompare(b.origin));
}

/**
 * Whether `escapeSkillTags` (launch.ts, which imports this module) would change the text. Skill folders, server
 * names and tool names the agent must name back exactly cannot hold tag text, so such ones are never offered.
 */
export const hasTagText = (text: string) => /<\/?skill/i.test(text);

/** The longest key the MCP tools take back; their input schemas cap it. */
export const KEY_CHARS = 200;
/** A key the agent could not send back exactly: escaping would change it, or the tools would refuse it. */
const unofferable = (key: string) => hasTagText(key) || key.length > KEY_CHARS;

/** Unique key of a capability: the skill's folder (names repeat across sources) or `mcp:<server>`. */
export const capabilityKey = (c: Capability) => (c.kind === 'skill' ? basename(c.source) : `mcp:${c.name}`);

/** The skill that load_skill opens for a name. Exact keys permit direct reads. An agent-supplied alias cannot opt into a manual skill. */
export function resolveSkill(library: Capability[], skill: string): Capability | undefined {
  const skills = library.filter((c) => c.kind === 'skill');
  return skills.find((c) => capabilityKey(c) === skill)
    ?? skills.find((c) => c.name === skill && canAutoInvoke(c))
    ?? skills.find((c) => `loadout:${c.name}` === skill && canAutoInvoke(c));
}

/** A folder name made only of lowercase letters, digits and hyphens. */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'skill'
  );
}

const isInside = (parent: string, child: string) => {
  const rel = relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

/**
 * Skill folders under `root` at any depth. A skill's own subfolders are its resources, not more skills.
 * With `skipped`, links that lead `root` or a folder to a network path are listed there and not followed, and so
 * are folders below `root` that cannot be reached. Without it, or if `root` itself cannot be reached, throws.
 */
export function findSkillDirs(root: string, maxDepth = 8, followLinks = false, skipped?: string[]): string[] {
  const found: string[] = [];
  if (skipped && leadsToNetwork(root)) {
    skipped.push(root);
    return found;
  }
  if (!isPresent(root) || (!followLinks && lstatSync(root).isSymbolicLink())) return found;
  const visited = new Set<string>();
  // Links can reach one folder at several depths. Going breadth first visits it at the shallowest,
  // so the depth limit on a longer route cannot hide what a shorter one still reaches.
  const queue: [dir: string, depth: number][] = [];
  let entries = 0;
  const walk = (dir: string, depth: number) => {
    const name = basename(dir);
    let isSkill: boolean;
    try {
      if (!isPresent(dir)) return;
      if (followLinks) {
        dir = realpathSync(dir);
        if (!lstatSync(dir).isDirectory()) return;
      }
      const manifest = join(dir, 'SKILL.md');
      // Reading refuses a linked manifest, so one that leads to a network path is reported like any other.
      isSkill = (isLinked(manifest) && leadsToNetwork(manifest)) || isPresent(manifest);
    } catch (err) {
      if (!skipped) throw err;
      skipped.push(dir);
      return;
    }
    if (followLinks) {
      // Windows keeps a junction's own casing in realpath; the native call returns the one on disk.
      const folder = realpathSync.native(dir);
      // A link named `build` can lead to skills, but one to another node_modules is still tooling. It does not
      // count as visited, so a link with another name still searches the folder.
      const target = process.platform === 'win32' ? basename(folder).toLowerCase() : basename(folder);
      if (!isSkill && depth && name === 'node_modules' && target === name) return;
      if (visited.has(folder)) return;
      visited.add(folder);
    }
    if (isSkill) {
      found.push(dir);
      return;
    }
    if (depth >= maxDepth) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (++entries > LIMITS.discoveryEntries) throw new Error(`more than ${LIMITS.discoveryEntries} entries to search; point at a subfolder`);
      if (SKIP_DIRS.has(entry.name) && !(followLinks && entry.isSymbolicLink())) continue;
      if (skipped && followLinks && entry.isSymbolicLink() && leadsToNetwork(join(dir, entry.name))) skipped.push(join(dir, entry.name));
      else if (followLinks && (entry.isDirectory() || entry.isSymbolicLink())) queue.push([join(dir, entry.name), depth + 1]);
      else if (entry.isDirectory()) walk(join(dir, entry.name), depth + 1);
    }
  };
  walk(root, 0);
  for (const [dir, depth] of queue) walk(dir, depth);
  return found;
}

/** Why a skill folder is too big to install, or undefined if it fits the budget. */
function overBudget(dir: string): string | undefined {
  let files = 0;
  let bytes = 0;
  const walk = (d: string, depth: number): string | undefined => {
    if (depth > LIMITS.skillDepth) return `nested deeper than ${LIMITS.skillDepth} folders`;
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue;
      const p = join(d, entry.name);
      if (entry.isDirectory()) {
        const why = walk(p, depth + 1);
        if (why) return why;
      } else if (entry.isFile()) {
        files++;
        bytes += statSync(p).size;
        if (files > LIMITS.skillFiles) return `more than ${LIMITS.skillFiles} files`;
        if (bytes > LIMITS.skillBytes) return `larger than ${LIMITS.skillBytes / 1024 / 1024} MB`;
      }
    }
    return undefined;
  };
  return walk(dir, 0);
}

export interface AddResult {
  added: string[];
  updated: string[];
  /** Name taken by a skill from another source: installed under a different folder. */
  renamed: { name: string; folder: string }[];
  skipped: { path: string; reason: string }[];
}

/** One `add` at a time per library: folder allocation and replacement are not safe to interleave. */
function withLock<T>(target: string, fn: () => T): T {
  const lock = join(target, '.lock');
  let fd: number;
  try {
    fd = openSync(lock, 'wx');
  } catch (err) {
    const stale = existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 30 * 60_000;
    if (!stale) throw new Error(`another \`loadout add\` is running (remove ${lock} if it is not)`);
    rmSync(lock, { force: true });
    fd = openSync(lock, 'wx');
  }
  try {
    return fn();
  } finally {
    closeSync(fd);
    rmSync(lock, { force: true });
  }
}

/**
 * Copy every skill found under `from` into the library. A skill already
 * installed from the same origin and path is replaced (no stale files); a
 * name already taken by another source gets a disambiguated folder rather
 * than overwriting it. Symlinks and VCS/dependency folders are not copied,
 * and skills over the size budget are skipped with a reason.
 */
export function addSkills(
  from: string,
  libraryDir: string,
  opts: { origin?: string; base?: string; revision?: string; adopt?: 'visible' | 'restricted'; realRoot?: string } = {},
): AddResult {
  const root = resolve(from);
  mkdirSync(resolve(libraryDir, 'skills'), { recursive: true });
  // Containment is checked against the real location, so a symlinked library folder cannot redirect writes.
  const target = realpathSync(resolve(libraryDir, 'skills'));

  return withLock(target, () => {
    const installed = new Map<string, string>();
    const adopting = opts.adopt && realpathSync(root);
    const prior: SkillSource[] = [];
    for (const dir of subdirs(target)) {
      const s = readSource(dir);
      if (!s || typeof s.origin !== 'string' || typeof s.path !== 'string') continue;
      installed.set(JSON.stringify([s.origin, s.path]), basename(dir));
      // An explicit add of the parent records the same folder as origin + relative path.
      if (!adopting || !isAbsolute(s.origin) || isAbsolute(s.path)) continue;
      const recorded = resolve(s.origin, s.path);
      // Only a parent can be linked on a local add. Avoid probing unrelated paths or UNC shares.
      if (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(recorded)) continue;
      if (basename(recorded).toLowerCase() !== basename(adopting).toLowerCase()) continue;
      // The recorded folder can since have been replaced by a link.
      if (leadsToNetwork(recorded)) continue;
      if (existsSync(recorded) && !lstatSync(recorded).isSymbolicLink() && relative(realpathSync(recorded), adopting) === '') prior.push(s);
    }

    const base = resolve(opts.base ?? root);
    const origin = opts.origin ?? base;
    const result: AddResult = { added: [], updated: [], renamed: [], skipped: [] };
    const owner = slug(origin.replace(/^github\.com\//, '').split('/')[0] ?? 'local');
    const dirs = findSkillDirs(root, opts.adopt ? 0 : undefined);
    if (dirs.length > LIMITS.skillsPerAdd) throw new Error(`${dirs.length} skills found (limit ${LIMITS.skillsPerAdd}); point at a subfolder`);
    // The folder's own name stays unresolved, so from here on a link in its place, or in a skill's, is refused.
    const realRoot = opts.realRoot ?? (dirs.length ? join(realpathSync(dirname(root)), basename(root)) : root);
    const sources = prior.length && dirs.length
      ? prior.map(({ origin, path }) => ({ dir: root, origin, path }))
      : dirs.map(dir => ({ dir, origin, path: relative(base, dir).split('\\').join('/') || '.' }));
    for (const { dir, origin, path } of sources) {
      const real = join(realRoot, relative(root, dir));
      const skill = parseSkill(dir, real);
      if (!skill) {
        result.skipped.push({ path, reason: `SKILL.md is a symlink or larger than ${LIMITS.manifestBytes / 1024} KB` });
        continue;
      }
      const identity = JSON.stringify([origin, path]);
      let folder = installed.get(identity);
      if (!folder && opts.adopt && (opts.adopt === 'restricted' || skill.disableModelInvocation)) {
        result.skipped.push({ path, reason: 'restricted' });
        continue;
      }
      const tooBig = overBudget(real);
      if (tooBig) {
        result.skipped.push({ path, reason: tooBig });
        continue;
      }
      const update = folder !== undefined;
      if (!folder) {
        folder = slug(skill.name);
        if (existsSync(join(target, folder))) {
          const stem = `${folder}--${owner}`;
          folder = stem;
          for (let i = 2; existsSync(join(target, folder)); i++) folder = `${stem}-${i}`;
        }
        installed.set(identity, folder);
      }
      const dest = join(target, folder);
      if (!isInside(target, dest)) {
        result.skipped.push({ path, reason: 'destination outside the library' });
        continue;
      }

      const staging = join(target, `.staging-${folder}-${process.pid}`);
      rmSync(staging, { recursive: true, force: true });
      try {
        copySkillConfined(real, staging, true, true);
      } catch (err) {
        rmSync(staging, { recursive: true, force: true });
        result.skipped.push({ path, reason: `could not be copied: ${err instanceof Error && !('code' in err) ? err.message : systemError(err)}` });
        continue;
      }
      // Check the bytes about to be installed: the source can have changed since it was parsed.
      if (!update && opts.adopt) {
        const staged = parseSkill(staging);
        if (!staged || staged.disableModelInvocation) {
          rmSync(staging, { recursive: true, force: true });
          result.skipped.push({ path, reason: staged ? 'restricted' : 'the copied SKILL.md could not be read' });
          continue;
        }
      }
      const source: SkillSource = { origin, path, ...(opts.revision ? { revision: opts.revision } : {}), addedAt: new Date().toISOString() };
      writeFileSync(join(staging, SOURCE_FILE), JSON.stringify(source, null, 2) + '\n');
      // Keep the previous version until the new one is in place.
      const previous = join(target, `.previous-${folder}-${process.pid}`);
      const hadPrevious = existsSync(dest);
      if (hadPrevious) renameSync(dest, previous);
      try {
        renameSync(staging, dest);
      } catch (err) {
        if (hadPrevious) renameSync(previous, dest);
        throw err;
      }
      if (hadPrevious) rmSync(previous, { recursive: true, force: true });
      (update ? result.updated : result.added).push(folder);
      if (!update && folder !== slug(skill.name)) result.renamed.push({ name: skill.name, folder });
    }
    return result;
  });
}

const GITHUB = /^(?:https:\/\/github\.com\/|github:)([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/]+)(?:\/(.+?))?)?\/?$/;

/** `https://github.com/owner/repo[/tree/ref/sub/path]` or `github:owner/repo`, else undefined. */
export function parseGitHub(spec: string): { owner: string; repo: string; ref?: string; subpath?: string } | undefined {
  const m = GITHUB.exec(spec.trim());
  if (!m) return undefined;
  return { owner: m[1]!, repo: m[2]!, ref: m[3], subpath: m[4] };
}

/**
 * Shallow-clone a GitHub repo and add its skills. Only `git` runs; nothing
 * from the repo is executed. Symlinks are checked out as plain files
 * (`core.symlinks=false`), so a repo cannot point outside itself.
 */
export function addFromGitHub(spec: string, libraryDir: string): AddResult {
  const gh = parseGitHub(spec);
  if (!gh) throw new Error(`not a GitHub URL: ${spec}`);
  const tmp = mkdtempSync(join(tmpdir(), 'loadout-src-'));
  const env = { ...withoutKey(), GIT_TERMINAL_PROMPT: '0' };
  try {
    const repoDir = join(tmp, 'repo');
    const args = ['-c', 'core.symlinks=false', 'clone', '--depth', '1', '--quiet', ...(gh.ref ? ['--branch', gh.ref] : []), `https://github.com/${gh.owner}/${gh.repo}.git`, repoDir];
    // In our own new folder: Windows looks for git in the cwd before PATH, and `loadout add` may run in a cloned project.
    execFileSync('git', args, { cwd: tmp, stdio: ['ignore', 'ignore', 'pipe'], timeout: LIMITS.cloneMs, env });
    const revision = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { cwd: tmp, encoding: 'utf8', env }).trim();
    const scanDir = gh.subpath ? resolve(repoDir, gh.subpath) : repoDir;
    if (gh.subpath && (!existsSync(scanDir) || !isInside(realpathSync(repoDir), realpathSync(scanDir)))) {
      throw new Error(`path not inside the repository: ${gh.subpath}`);
    }
    return addSkills(scanDir, libraryDir, { origin: `github.com/${gh.owner}/${gh.repo}`, base: repoDir, revision });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The opening of a skill's instructions (SKILL.md body after the frontmatter), for the close reread. */
export function skillExcerpt(c: Capability, chars = 700): string | undefined {
  // The manifest may have changed while the wide question was in flight.
  const body = skillBody(c, false);
  return body ? body.replace(/\s+/g, ' ').trim().slice(0, chars) : undefined;
}

/** The full SKILL.md body after the frontmatter. */
export function skillBody(c: Capability, allowManual: boolean): string | undefined {
  if (c.kind !== 'skill') return undefined;
  const text = currentManifest(c);
  if (!text || (!allowManual && manualOnly(parseFrontmatter(text)))) return undefined;
  return text.slice(matchFrontmatter(text)?.[0].length ?? 0).trim() || undefined;
}
