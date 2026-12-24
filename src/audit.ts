import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, posix, relative, resolve, win32 } from 'node:path';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { DEFAULT_CONFIG, loadConfig, paths } from './config.js';
import { addSkills, findSkillDirs, manualOnly, parseFrontmatter, parseSkill, readConfined, scanLibrary } from './library.js';
import { createServer } from './mcp.js';
import { isLinked, isPresent, leadsToNetwork } from './safefs.js';
import type { Capability } from './types.js';

const MAX_CONFIG_BYTES = 4 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_DESCRIPTION_ENTRIES = 20_000;
const MAX_DESCRIPTION_DEPTH = 8;
const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '');
// Serializers escape C0 controls; escape the remaining terminal controls while
// preserving the original configuration values (TOML uses \U for astral code points).
const escapeControls = (text: string, toml = false) => text.replace(/[\p{Cf}\p{Zl}\p{Zp}\u007f-\u009f]/gu, (c) => toml && c.length === 2
  ? `\\U${c.codePointAt(0)!.toString(16).padStart(8, '0')}`
  : c.split('').map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join(''));
const tokens = (text: string) => Math.ceil(text.length / 4);
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Anthropic list prices in USD per million input tokens. Update them together with the date.
 * `write5m` and `write1h` are multiples of the input price: 5 minutes with an API key, 1 hour on a subscription.
 * `long` applies to a request whose whole prompt, cached tokens included, is over that size.
 */
export const CLAUDE_PRICES = {
  date: '2026-12-24',
  source: 'https://platform.claude.com/docs/en/about-claude/pricing',
  write5m: 1.25,
  write1h: 2,
  models: [
    { model: 'Haiku 5.5', input: 0.1, read: 0.01, long: { over: 100_000, input: 0.5, read: 0.05 } },
    { model: 'Sonnet 5.6', input: 2, read: 0.1 },
    { model: 'Opus 5.6', input: 4, read: 0.2 },
  ],
};
/** Both Jev requests of one routed prompt, measured with 1,262 skills (bench/RESULTS.md, E25 A). */
const JEV_TOKENS_PER_PROMPT = 28_000;
const EVIDENCE = 'https://github.com/erik-hedstrom/loadout/blob/main/bench/RESULTS.md#e25-b-six-cached-turns-on-claude-code-f1';

interface InputCost { first5m: number; first1h: number; later: number }

/**
 * Input cost of a skill listing against loadout's tokens plus Jev, taking one model request per prompt.
 * `cheaperPrompts` is the longest session, at the 5-minute price, in which loadout costs less; null is any length.
 * `alwaysCheaperOver` is the listing size from which it costs less on later requests too, so at any length.
 */
export function claudeListingCost(listingTokens: number, loadoutTokens: number, jevUsdPerPrompt: number) {
  return CLAUDE_PRICES.models.map(({ model, long, ...short }) => {
    // The listing alone is the least the prompt holds, so only a listing over the step is sure to pay the higher price.
    const cost = (tokens: number, jev: number): InputCost => {
      const { input, read } = long && tokens > long.over ? long : short;
      return {
        first5m: tokens * input * CLAUDE_PRICES.write5m / 1e6 + jev,
        first1h: tokens * input * CLAUDE_PRICES.write1h / 1e6 + jev,
        later: tokens * read / 1e6 + jev,
      };
    };
    const listing = cost(listingTokens, 0);
    const loadout = cost(loadoutTokens, jevUsdPerPrompt);
    const saved = listing.first5m - loadout.first5m;
    const lost = loadout.later - listing.later;
    const shortPrice = loadout.later * 1e6 / short.read;
    return {
      model,
      listing,
      loadout,
      cheaperPrompts: saved <= 0 ? 0 : lost <= 0 ? null : Math.ceil(saved / lost),
      alwaysCheaperOver: Math.ceil(long ? Math.min(shortPrice, Math.max(long.over, loadout.later * 1e6 / long.read)) : shortPrice),
    };
  });
}

interface Listing {
  name: string;
  description: string;
  characters: number;
  tokens: number;
}
interface FoundSkill {
  capability: Capability;
  listings: Map<string, Listing>;
  settingsFiles: Set<string>;
  restricted?: boolean;
}
interface HostAudit {
  host: string;
  skills: Listing[];
  listings: Listing[];
  servers: { name: string }[];
  descriptionCharacters: number;
  estimatedTokens: number;
  warnings: string[];
}
export interface AuditReport {
  method: string;
  hosts: HostAudit[];
  loadout: { toolTokens: number; pickedSkills: number; skillTokens: number; estimatedTokens: number };
  /** Claude Code only: no other host's cached sessions have been priced. */
  cost: {
    pricesDate: string;
    pricesSource: string;
    evidence: string;
    jevUsdPerPrompt: number;
    claude: ReturnType<typeof claudeListingCost>;
    notShown: string[];
  };
  summary: string;
  caveats: string[];
  adopted?: { added: number; updated: number; skipped: number };
  disable?: {
    notice: string;
    claude: { sessionDirectory: string; settings: { file: string; skillOverrides: Record<string, 'user-invocable-only'> }[]; plugins: string[] };
    codex: { file: string; skills: { path: string; enabled: false }[] };
    guidance: string[];
  };
}

/** Hosts with a settings file that could not be read or parsed, or be shown to be absent, go into `unread`. */
function readText(file: string, host: HostAudit, label: string, unread?: Set<HostAudit>): string | undefined {
  const network = leadsToNetwork(file);
  try {
    if (!network) return readConfined(dirname(file), basename(file), MAX_CONFIG_BYTES).toString('utf8');
  } catch {
    try {
      if (!isPresent(file)) return undefined;
    } catch {
      // Reported below.
    }
  }
  unread?.add(host);
  host.warnings.push(`Could not read ${label} (inaccessible, linked or oversized).`);
  return undefined;
}

function readJson(file: string, host: HostAudit, label: string, unread?: Set<HostAudit>): Record<string, unknown> {
  const text = readText(file, host, label, unread);
  if (text === undefined) return {};
  try {
    // JSONC comments and trailing commas occur in OpenCode configs; quoted strings stay intact.
    const uncommented = text.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (s) => s.startsWith('"') ? s : ' ');
    return object(JSON.parse(uncommented.replace(/"(?:\\.|[^"\\])*"|,\s*(?=[}\]])/g, (s) => s.startsWith('"') ? s : '')));
  } catch {
    unread?.add(host);
    // Parser errors can include credential-bearing source text.
    host.warnings.push(`Could not parse ${label}; its entries are not counted.`);
    return {};
  }
}

function listing(name: string, description?: string): Listing {
  const characters = description === undefined ? name.length : `${name}: ${description}`.length;
  return { name: clean(name), description: clean(description ?? ''), characters, tokens: Math.ceil(characters / 4) };
}

function projectDirs(cwd: string): { dirs: string[]; gitRoot?: string; unmodeledCheckout: boolean } {
  const dirs: string[] = [];
  for (let dir = resolve(cwd);; dir = dirname(dir)) {
    dirs.unshift(dir);
    let gitDirectory: boolean | undefined;
    try {
      gitDirectory = process.platform === 'win32'
        ? leadsToNetwork(join(dir, '.git')) || existsSync(join(dir, '.git')) ? true : undefined
        : lstatSync(join(dir, '.git'), { throwIfNoEntry: false })?.isDirectory();
    } catch {
      // An unreadable marker cannot establish a safe local-settings destination.
      gitDirectory = false;
    }
    if (gitDirectory !== undefined) return { dirs, gitRoot: dir, unmodeledCheckout: !gitDirectory };
    if (dir === resolve(homedir()) || dirname(dir) === dir) return { dirs, unmodeledCheckout: false };
  }
}

/** Absolute inputs for sessions with modeled local-settings locations. */
export function claudeSettingsScopes({ cwd, gitRoot, home, claudeHome, platform }: {
  cwd: string; gitRoot?: string; home: string; claudeHome: string; platform: string;
}): string[] {
  const path = platform === 'win32' ? win32 : posix;
  const localDir = platform !== 'win32' && gitRoot && path.relative(home, gitRoot) !== '' ? gitRoot : cwd;
  const files = [
    path.resolve(claudeHome, 'settings.json'),
    path.resolve(cwd, '.claude', 'settings.json'),
    path.resolve(cwd, '.claude', 'settings.local.json'),
    path.resolve(localDir, '.claude', 'settings.local.json'),
  ];
  // A legacy cwd-local file is read before root-local. The same file can also
  // be both user and shared settings when the session starts in home.
  return files.filter((file, index) => files.findIndex((other) => path.relative(other, file) === '') === index);
}

// Windows realpath can preserve the casing recorded in a junction target.
const skillPathKey = (resolved: string) => process.platform === 'win32' ? resolved.toLowerCase() : resolved;

const NETWORK_WARNING = 'A link that leads to a network path, or cannot be resolved, was not followed; its contents are not counted.';

/** Adds the skills under `root` and returns the folders whose manifest was refused. */
function addSkillRoot(root: string, host: HostAudit, found: Map<string, FoundSkill>, prefix = '', settingsFile?: string): string[] {
  const refused: string[] = [];
  const skipped: string[] = [];
  try {
    for (const dir of findSkillDirs(root, MAX_DESCRIPTION_DEPTH, host.host === 'Codex', skipped)) {
      const skill = parseSkill(dir);
      if (!skill) {
        host.warnings.push('A skill manifest was skipped (linked, unreadable or oversized).');
        refused.push(dir);
        continue;
      }
      const key = skillPathKey(realpathSync(dir));
      const discovered = found.get(key) ?? { capability: skill, listings: new Map<string, Listing>(), settingsFiles: new Set<string>() };
      found.set(key, discovered);
      if (host.host === 'Claude Code' && skill.disableModelInvocation) continue;
      if (settingsFile) discovered.settingsFiles.add(settingsFile);
      const identity = `${host.host}:${prefix}`;
      if (discovered.listings.has(identity)) continue;
      const entry = listing(prefix + skill.name, skill.description);
      discovered.listings.set(identity, entry);
      host.skills.push(entry);
    }
  } catch {
    host.warnings.push('A skill directory could not be fully scanned; counts may be incomplete.');
  }
  if (skipped.length) host.warnings.push(NETWORK_WARNING);
  return refused;
}

/**
 * Withholds new copies of the sources whose own SKILL.md is what a restricted folder's SKILL.md resolves to,
 * whether the folder or only the manifest is a link. Nothing is read through the link. The native call returns
 * the spelling on disk on Windows, so names differing only by case need no guess about the volume.
 * Returns false if a manifest could not be resolved; matches between the others still count.
 */
function restrictSources(sources: Iterable<FoundSkill>, restrictedDirs: string[]): boolean {
  let complete = true;
  const manifest = (dir: string): string | undefined => {
    const file = join(dir, 'SKILL.md');
    try {
      if (!leadsToNetwork(file)) return realpathSync.native(file);
    } catch {
      // Reported by the caller, like a link that is not followed.
    }
    complete = false;
    return undefined;
  };
  const restricted = new Set(restrictedDirs.map(manifest));
  for (const skill of sources) {
    const own = manifest(skill.capability.source);
    if (own !== undefined && restricted.has(own)) skill.restricted = true;
  }
  return complete;
}

function addMarkdown(root: string, host: HostAudit, seen: Set<string>, kind: 'commands' | 'agents', prefix = '', overrides: Record<string, unknown> = {}) {
  if (leadsToNetwork(root)) {
    host.warnings.push(NETWORK_WARNING);
    return;
  }
  if (!existsSync(root) || lstatSync(root).isSymbolicLink()) return;
  const confinement = lstatSync(root).isFile() ? dirname(root) : root;
  let entries = 0;
  const walk = (path: string, depth: number) => {
    const st = lstatSync(path);
    if (st.isSymbolicLink()) return;
    if (++entries > MAX_DESCRIPTION_ENTRIES || depth > MAX_DESCRIPTION_DEPTH) throw new Error('description scan budget exceeded');
    if (st.isDirectory()) {
      for (const entry of readdirSync(path)) walk(join(path, entry), depth + 1);
    } else if (st.isFile() && path.endsWith('.md')) {
      try {
        const meta = parseFrontmatter(readConfined(confinement, relative(confinement, path), MAX_MANIFEST_BYTES).toString('utf8'));
        const identity = JSON.stringify([host.host, kind, prefix, realpathSync(path)]);
        if (seen.has(identity)) return;
        seen.add(identity);
        if (kind === 'commands' && manualOnly(meta)) return;
        const name = prefix + (typeof meta.name === 'string' ? meta.name : basename(path, '.md'));
        const description = typeof meta.description === 'string' ? meta.description : '';
        const override = kind === 'commands' && !prefix ? overrides[name] : undefined;
        if (override === 'off' || override === 'user-invocable-only') return;
        if (description || override === 'name-only') host.listings.push(listing(name, override === 'name-only' ? undefined : description));
        else host.warnings.push(`A plugin ${kind} description is missing; its listing is not counted.`);
      } catch {
        host.warnings.push(`A ${kind} file could not be counted.`);
      }
    }
  };
  try { walk(root, 0); } catch { host.warnings.push(`A ${kind} directory could not be fully scanned.`); }
}

function addServers(config: unknown, servers: Map<string, unknown>, prefix = '') {
  for (const [name, value] of Object.entries(object(config))) servers.set(prefix + name, { ...object(servers.get(prefix + name)), ...object(value) });
}

function claudePlugins(home: string, dirs: string[], host: HostAudit, found: Map<string, FoundSkill>, seen: Set<string>, servers: Map<string, unknown>, settings: Record<string, unknown>) {
  const installed = object(readJson(join(home, 'plugins', 'installed_plugins.json'), host, 'plugin registry').plugins);
  const disabled = new Set(Object.entries(settings).filter(([, enabled]) => enabled === false).map(([id]) => id));
  const plugins = new Map<string, string>();
  for (const [id, enabled] of Object.entries(settings)) {
    const name = id.split('@')[0]!;
    if (enabled !== true || disabled.has(id) || disabled.has(name)) continue;
    const installs = installed[id];
    if (!Array.isArray(installs)) continue;
    const applicable = installs.map(object).reverse();
    const install = applicable.find((p) => typeof p.projectPath === 'string' && dirs.includes(resolve(p.projectPath))) ?? applicable.find((p) => p.scope === 'user');
    if (typeof install?.installPath === 'string' && !leadsToNetwork(install.installPath, home) && existsSync(install.installPath)) plugins.set(name, install.installPath);
  }
  const synced = join(home, 'plugins', 'synced');
  if (existsSync(synced)) try {
    for (const bucket of readdirSync(synced, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const dir = join(synced, bucket.name);
      const manifest = readJson(join(dir, 'manifest.json'), host, 'synced plugin manifest');
      if (!Array.isArray(manifest.plugins)) continue;
      for (const plugin of manifest.plugins.map(object)) {
        const name = plugin.name;
        if (typeof name !== 'string' || !name || /[\\/]|^\.{1,2}$/.test(name)) continue;
        if ((plugin.installationPreference ?? manifest.installationPreference) !== 'available' || disabled.has(name) || plugins.has(name)) continue;
        const folder = [join(dir, name), join(dir, `${name}~g2`)].find(existsSync);
        if (folder) plugins.set(name, folder);
        else host.warnings.push('An available synced plugin has no readable folder; its entries are not counted.');
      }
    }
  } catch { host.warnings.push('Synced plugins could not be fully scanned.'); }
  for (const [id, enabled] of Object.entries(settings)) {
    const name = id.split('@')[0]!;
    if (enabled === true && !disabled.has(id) && !disabled.has(name) && !plugins.has(name)) host.warnings.push('An enabled plugin has no readable installation; its entries are not counted.');
  }
  for (const [name, dir] of plugins) {
    addSkillRoot(join(dir, 'skills'), host, found, `${name}:`);
    addMarkdown(join(dir, 'commands'), host, seen, 'commands', `${name}:`);
    addMarkdown(join(dir, 'agents'), host, seen, 'agents', `${name}:`);
    addServers(readJson(join(dir, '.mcp.json'), host, 'plugin MCP config').mcpServers, servers, `plugin:${name}:`);
    const manifest = readJson(join(dir, '.claude-plugin', 'plugin.json'), host, 'plugin manifest');
    // Custom plugin component locations are relative to the plugin root, never executable hooks.
    for (const kind of ['skills', 'commands', 'agents'] as const) {
      const value = manifest[kind];
      const locations = typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
      for (const location of locations) {
        if (typeof location !== 'string') continue;
        const target = resolve(dir, location);
        if (isAbsolute(relative(dir, target)) || relative(dir, target).startsWith('..')) {
          host.warnings.push('An outside plugin component path was skipped.');
          continue;
        }
        if (target === join(dir, kind)) continue;
        if (kind === 'skills') addSkillRoot(target, host, found, `${name}:`);
        else addMarkdown(target, host, seen, kind, `${name}:`);
      }
    }
    const mcp = manifest.mcpServers;
    if (typeof mcp === 'string' || Array.isArray(mcp)) {
      for (const location of typeof mcp === 'string' ? [mcp] : mcp) {
        if (typeof location !== 'string') continue;
        const target = resolve(dir, location);
        if (!relative(dir, target).startsWith('..') && !isAbsolute(relative(dir, target))) addServers(readJson(target, host, 'plugin MCP config').mcpServers, servers, `plugin:${name}:`);
        else host.warnings.push('An outside plugin MCP path was skipped.');
      }
    } else addServers(mcp, servers, `plugin:${name}:`);
  }
}

function skillFolder(path: string, base = path): string {
  const folder = basename(path).toUpperCase() === 'SKILL.MD' ? dirname(path) : path;
  return !leadsToNetwork(folder, base) && existsSync(folder) ? realpathSync(folder) : resolve(folder);
}

/** `disabled` maps each configured skill to false if it is enabled, else to its folder, or to true if that is on a network path. */
function codexConfig(file: string, host: HostAudit, servers: Map<string, unknown>, disabled: Map<string, string | boolean>, unread: Set<HostAudit>) {
  const text = readText(file, host, 'config.toml', unread);
  if (text === undefined) return;
  try {
    const config = parseToml(text);
    for (const [name, value] of Object.entries(object(config.mcp_servers))) {
      const enabled = object(value).enabled;
      servers.set(name, { ...object(servers.get(name)), ...(typeof enabled === 'boolean' ? { enabled } : {}) });
    }
    const skills = object(config.skills).config;
    if (Array.isArray(skills)) for (const entry of skills) {
      const { path, enabled } = object(entry);
      if (typeof path !== 'string' || typeof enabled !== 'boolean') continue;
      const target = resolve(dirname(file), path);
      const network = leadsToNetwork(target, file);
      if (network) host.warnings.push('A skill path in config.toml leads to a network path or could not be resolved, so loadout did not open it.');
      const folder = skillFolder(target, file);
      disabled.set(skillPathKey(folder), !enabled && (network || folder));
    }
  } catch {
    unread.add(host);
    host.warnings.push('config.toml: not parsed');
  }
}

function checkAdoptTarget(library: string) {
  const allowed = resolve(homedir(), '.loadout');
  const rel = relative(allowed, resolve(library));
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('audit adoption must stay under ~/.loadout; unset the outside LOADOUT_HOME override');
  for (let dir = resolve(library, 'skills');; dir = dirname(dir)) {
    if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) throw new Error('audit adoption refuses a symlink in the loadout destination');
    if (relative(allowed, dir) === '' || dirname(dir) === dir) break;
  }
}

async function toolTokens(library: Capability[]): Promise<number> {
  const { server, gateway } = createServer({ library, config: DEFAULT_CONFIG });
  const client = new Client({ name: 'loadout-audit', version: '0.1.0' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    return tokens(JSON.stringify((await client.listTools()).tools));
  } finally {
    await client.close();
    await server.close();
    await gateway.close();
  }
}

export async function audit(cwd = process.cwd(), adopt = false): Promise<AuditReport> {
  const home = homedir();
  const claudeHome = process.env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const codexHome = process.env.CODEX_HOME || join(home, '.codex');
  const openHome = join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode');
  const { dirs, gitRoot, unmodeledCheckout } = projectDirs(cwd);
  const found = new Map<string, FoundSkill>();
  const seenDescriptions = new Set<string>();
  const hosts = ['Claude Code', 'Codex', 'OpenCode', 'Cursor'].map((host): HostAudit => ({ host, skills: [], listings: [], servers: [], descriptionCharacters: 0, estimatedTokens: 0, warnings: [] }));
  const disabledSkills = new Map<string, string | boolean>();
  const [claude, codex, open, cursor] = hosts as [HostAudit, HostAudit, HostAudit, HostAudit];
  const serverMaps = hosts.map(() => new Map<string, unknown>());
  const [claudeServers, codexServers, openServers, cursorServers] = serverMaps as [Map<string, unknown>, Map<string, unknown>, Map<string, unknown>, Map<string, unknown>];
  if (unmodeledCheckout) claude.warnings.push('This checkout\'s .git is not a plain directory or could not be inspected (for example a linked worktree, submodule or separate Git directory), so loadout prints no project-local destinations here. Its local settings are not read; they, or a shared "on" here, may defeat personal snippets. For a linked worktree, run `loadout audit --adopt` from the main checkout.');
  const scopes = unmodeledCheckout
    ? [...new Set([resolve(claudeHome, 'settings.json'), resolve(cwd, '.claude', 'settings.json')])]
    : claudeSettingsScopes({ cwd: resolve(cwd), gitRoot, home: resolve(home), claudeHome: resolve(claudeHome), platform: process.platform });
  const userSettingsFile = resolve(claudeHome, 'settings.json');
  const localSettingsFile = unmodeledCheckout ? undefined : scopes.at(-1)!;
  const claudeSettings: Record<string, unknown> = {};
  // Hosts whose restrictions are not fully known, so new copies of what they list are withheld.
  const unread = new Set<HostAudit>();
  const overrideScopes = scopes.map((file) => {
    const config = readJson(file, claude, 'Claude settings', unread);
    Object.assign(claudeSettings, object(config.enabledPlugins));
    return { file, overrides: object(config.skillOverrides) };
  });
  const skillOverrides = Object.fromEntries(overrideScopes.flatMap(({ overrides }) => Object.entries(overrides)));
  addSkillRoot(join(claudeHome, 'skills'), claude, found, '', userSettingsFile);
  addMarkdown(join(claudeHome, 'commands'), claude, seenDescriptions, 'commands', '', skillOverrides);
  addMarkdown(join(claudeHome, 'agents'), claude, seenDescriptions, 'agents');
  const codexRefused = [join(codexHome, 'skills'), join(home, '.agents', 'skills')].flatMap(root => addSkillRoot(root, codex, found));
  if (existsSync(join(codexHome, 'plugins'))) codex.warnings.push('Plugin cache skills are not counted: this audit cannot establish which cached plugins are enabled.');
  for (const root of [join(home, '.claude', 'skills'), join(home, '.agents', 'skills'), join(openHome, 'skill'), join(openHome, 'skills')]) addSkillRoot(root, open, found);
  for (const root of [join(home, '.cursor', 'skills'), join(home, '.claude', 'skills'), join(home, '.codex', 'skills'), join(home, '.agents', 'skills')]) addSkillRoot(root, cursor, found);
  const claudeConfig = readJson(join(process.env.CLAUDE_CONFIG_DIR || home, '.claude.json'), claude, 'user MCP config');
  addServers(claudeConfig.mcpServers, claudeServers);
  for (const dir of dirs) addServers(object(object(claudeConfig.projects)[dir]).mcpServers, claudeServers);
  codexConfig(join(codexHome, 'config.toml'), codex, codexServers, disabledSkills, unread);
  addServers(readJson(join(home, '.cursor', 'mcp.json'), cursor, 'user MCP config').mcpServers, cursorServers);
  const openConfigs = [join(openHome, 'opencode.json'), join(openHome, 'opencode.jsonc')];
  for (const dir of dirs) {
    addSkillRoot(join(dir, '.claude', 'skills'), claude, found, '', relative(resolve(claudeHome), resolve(dir, '.claude')) === '' ? undefined : localSettingsFile);
    addMarkdown(join(dir, '.claude', 'commands'), claude, seenDescriptions, 'commands', '', skillOverrides);
    addMarkdown(join(dir, '.claude', 'agents'), claude, seenDescriptions, 'agents');
    codexRefused.push(...addSkillRoot(join(dir, '.agents', 'skills'), codex, found));
    codexConfig(join(dir, '.codex', 'config.toml'), codex, codexServers, disabledSkills, unread);
    for (const root of [join(dir, '.claude', 'skills'), join(dir, '.agents', 'skills'), join(dir, '.opencode', 'skills'), join(dir, '.opencode', 'skill')]) addSkillRoot(root, open, found);
    for (const root of [join(dir, '.cursor', 'skills'), join(dir, '.claude', 'skills'), join(dir, '.codex', 'skills'), join(dir, '.agents', 'skills')]) addSkillRoot(root, cursor, found);
    addServers(readJson(join(dir, '.mcp.json'), claude, 'project MCP config').mcpServers, claudeServers);
    addServers(readJson(join(dir, '.cursor', 'mcp.json'), cursor, 'project MCP config').mcpServers, cursorServers);
    openConfigs.push(join(dir, 'opencode.json'), join(dir, 'opencode.jsonc'), join(dir, '.opencode', 'opencode.json'), join(dir, '.opencode', 'opencode.jsonc'));
  }
  claudePlugins(claudeHome, dirs, claude, found, seenDescriptions, claudeServers, claudeSettings);
  for (const configFile of [...new Set(openConfigs)]) {
    const config = readJson(configFile, open, 'MCP config');
    addServers(config.mcp, openServers);
  }
  const hiddenByClaude = (name: string) => skillOverrides[name] === 'off' || skillOverrides[name] === 'user-invocable-only';
  const hiddenElsewhere = [...found.values()].filter(s => !s.listings.has('Claude Code:') && (unread.has(claude) || hiddenByClaude(s.capability.name)));
  if (hiddenElsewhere.length) {
    // A linked group can contain links to skills outside it. Compare the final manifests
    // with independent discoveries, without adding listings or copying through Claude links.
    try {
      const skipped: string[] = [];
      const complete = restrictSources(hiddenElsewhere, [claudeHome, ...dirs.map(dir => join(dir, '.claude'))]
        .flatMap(root => findSkillDirs(join(root, 'skills'), MAX_DESCRIPTION_DEPTH, true, skipped)));
      if (skipped.some(path => !leadsToNetwork(path))) throw new Error('a folder could not be reached');
      if (!complete || skipped.length) claude.warnings.push('Could not check all Claude links. Their sources may be copied.');
    } catch {
      // The scan is incomplete, so any hidden name could belong to a source it did not reach.
      for (const skill of hiddenElsewhere) skill.restricted = true;
      claude.warnings.push('Could not check all Claude aliases. New copies matching hidden names are skipped.');
    }
  }
  // From the config rather than the inventory, which an unrelated folder can cut short.
  const disabledLinks = [...disabledSkills.values()].filter((dir): dir is string => typeof dir === 'string' && isLinked(join(dir, 'SKILL.md')));
  if (unread.has(codex)) disabledLinks.push(...codexRefused);
  if (disabledLinks.length) {
    // An entry for the source itself outranks one for a link to it.
    const complete = restrictSources([...found].filter(([source]) => !disabledSkills.has(source)).map(([, skill]) => skill), disabledLinks);
    if (!complete) codex.warnings.push('Could not check all disabled Codex manifest links. Their sources may be copied.');
  }
  for (const [source, skill] of found) {
    const { capability, listings } = skill;
    const entry = listings.get('Claude Code:');
    const name = capability.name;
    const hidden = hiddenByClaude(name);
    const disabled = disabledSkills.get(source);
    if (entry && hidden) claude.skills = claude.skills.filter((s) => s !== entry);
    else if (entry && skillOverrides[name] === 'name-only') Object.assign(entry, listing(name));
    if (disabled) codex.skills = codex.skills.filter((s) => s !== listings.get('Codex:'));
    // A compatibility listing is inventory, not permission to import a restricted source.
    // Unread settings can also hide a plugin, whose listings carry its name.
    const unknown = (unread.has(claude) && [...listings.keys()].some((k) => k.startsWith('Claude Code:'))) || (unread.has(codex) && listings.has('Codex:'));
    if (capability.disableModelInvocation || disabled || (hidden && entry) || unknown) skill.restricted = true;
  }
  const openNames = new Map<Listing, string>();
  for (const skill of found.values()) {
    const entry = skill.listings.get('OpenCode:');
    if (entry) openNames.set(entry, skill.capability.name);
  }
  open.skills = [...new Map(open.skills.map((s) => [openNames.get(s)!, s])).values()];
  const active = new Set(hosts.flatMap((h) => h.skills));
  for (let i = 0; i < hosts.length; i++) {
    const host = hosts[i]!;
    host.servers = [...serverMaps[i]!].filter(([, c]) => object(c).enabled !== false && object(c).disabled !== true).map(([name]) => ({ name: clean(name) }));
    host.descriptionCharacters = host.skills.reduce((sum, s) => sum + s.characters, 0);
    host.estimatedTokens = Math.ceil(host.descriptionCharacters / 4);
  }
  let library: Capability[];
  try { library = scanLibrary(paths.library()); } catch { throw new Error('Could not read the loadout library; the comparison is unavailable.'); }
  const descriptions = new Map([...found].filter(([, skill]) => !skill.restricted && [...skill.listings.values()].some((s) => active.has(s))).map(([path, skill]) => [path, skill.capability]));
  for (const c of library) if (c.kind === 'skill' && !c.disableModelInvocation) descriptions.set(skillPathKey(realpathSync(c.source)), c);
  const picks = [...descriptions.values()].map((s) => listing(s.name, s.description).tokens).sort((a, b) => b - a).slice(0, Math.min(3, DEFAULT_CONFIG.maxSkills));
  const toolBudget = await toolTokens(library);
  const skillBudget = picks.reduce((a, b) => a + b, 0);
  const jevUsdPerPrompt = JEV_TOKENS_PER_PROMPT * loadConfig().jev.inputPricePerMTok / 1e6;
  const report: AuditReport = {
    method: 'Inventory estimate: "name: description" (or name alone for name-only overrides) at 4 characters per token, before host listing caps or truncation.',
    hosts,
    loadout: { toolTokens: toolBudget, pickedSkills: picks.length, skillTokens: skillBudget, estimatedTokens: toolBudget + skillBudget },
    cost: {
      pricesDate: CLAUDE_PRICES.date,
      pricesSource: CLAUDE_PRICES.source,
      evidence: EVIDENCE,
      jevUsdPerPrompt,
      claude: claudeListingCost(claude.estimatedTokens, toolBudget + skillBudget, jevUsdPerPrompt),
      notShown: hosts.filter((h) => h !== claude).map((h) => h.host),
    },
    summary: '',
    caveats: [
      'Codex CLI 0.176.0 and later lists names and locations by default. This inventory counts descriptions and omits locations, so it cannot predict prompt size.',
      'Claude Code can shorten or omit descriptions to fit its listing budget. Codex can omit entire entries.',
      'MCP schemas, bundled skills and claude.ai connectors are not counted; no servers were started or contacted. Servers awaiting authentication add no tools. Codex/Cursor plugin caches are not inspected.',
      'OpenCode permission rules are not applied.',
      'loadout comparison covers real tool definitions plus up to 3 largest descriptions; bodies, suggestions and instructions are excluded.',
    ],
  };
  if (adopt) {
    checkAdoptTarget(paths.library());
    const destination = skillPathKey(skillFolder(paths.library()));
    report.adopted = { added: 0, updated: 0, skipped: 0 };
    const claudeOverrides = new Map<string, Map<string, 'user-invocable-only'>>();
    const plugins = new Set<string>();
    const codexSkills: { path: string; enabled: false }[] = [];
    let restrictedSkips = 0;
    for (const [source, { capability: skill, listings, settingsFiles, restricted }] of found) {
      if (!restricted && ![...listings.values()].some((s) => active.has(s))) continue;
      const rel = relative(destination, source);
      if (!isAbsolute(rel) && !rel.split(/[\\/]/).includes('..')) {
        report.adopted.skipped++;
        continue;
      }
      let result: ReturnType<typeof addSkills>;
      try { result = addSkills(skill.source, paths.library(), { adopt: restricted ? 'restricted' : 'visible' }); } catch {
        throw new Error('Could not adopt a discovered skill: check library locks and file access. Earlier copies were retained; host files were unchanged.');
      }
      report.adopted.added += result.added.length;
      report.adopted.updated += result.updated.length;
      report.adopted.skipped += result.skipped.length;
      restrictedSkips += result.skipped.filter(s => s.reason === 'restricted').length;
      if (!result.added.length && !result.updated.length) continue;
      for (const [identity, entry] of listings) {
        if (!active.has(entry)) continue;
        if (identity === 'Claude Code:') {
          if (Object.hasOwn(skillOverrides, skill.name) && skillOverrides[skill.name] !== 'on') continue;
          const destinations = new Set(settingsFiles);
          if (localSettingsFile && settingsFiles.has(userSettingsFile) && overrideScopes.some((scope) => scope.file !== userSettingsFile && scope.overrides[skill.name] === 'on')) destinations.add(localSettingsFile);
          for (const file of destinations) {
            const overrides = claudeOverrides.get(file) ?? new Map<string, 'user-invocable-only'>();
            overrides.set(skill.name, 'user-invocable-only');
            claudeOverrides.set(file, overrides);
          }
        } else if (identity.startsWith('Claude Code:')) plugins.add(identity.slice('Claude Code:'.length, -1));
        else if (identity === 'Codex:') codexSkills.push({ path: resolve(skill.source, 'SKILL.md'), enabled: false });
      }
    }
    if (restrictedSkips) report.caveats.push(`Skipped ${restrictedSkips} restricted sources (manual manifest, Claude visibility override, disabled Codex path, or host settings that could not be read). Only existing copies are refreshed.`);
    report.disable = {
      notice: 'Printed only; no host configs were changed.',
      claude: { sessionDirectory: resolve(cwd), settings: [...claudeOverrides].map(([file, overrides]) => ({ file, skillOverrides: Object.fromEntries(overrides) })), plugins: [...plugins] },
      codex: { file: resolve(codexHome, 'config.toml'), skills: codexSkills },
      guidance: [
        'OpenCode: deny adopted skill names under permission.skill, or move their folders out of discovery directories.',
        'Cursor: move adopted folders out of .cursor/.claude/.codex/.agents skill directories at user and project scope.',
      ],
    };
  }
  report.summary = hosts.map((h) => `${h.host}: ${h.skills.length} skills found, ~${h.estimatedTokens.toLocaleString('en-US')} inventory tokens before listing caps. ${h.servers.length} MCP servers configured. MCP schemas not counted.`).join('\n');
  return report;
}

export function formatAuditJson(value: object): string {
  return escapeControls(JSON.stringify(value, null, 2));
}

function formatCost({ cost, hosts, loadout }: AuditReport): string[] {
  const usd = (value: number) => `$${value.toPrecision(2)}`;
  const count = (value: number) => value.toLocaleString('en-US');
  const listing = count(hosts.find((h) => h.host === 'Claude Code')!.estimatedTokens);
  return [
    `\nClaude Code input cost at Anthropic list prices of ${cost.pricesDate} (${cost.pricesSource}). A subscription does not bill these amounts.`,
    `Listing: the ~${listing}-token skill inventory, as if Claude Code sent all of it. It drops descriptions from a long listing (/context shows the size it sends), and a shorter one favours loadout less.`,
    `loadout in its place: ~${count(loadout.estimatedTokens)} tokens, plus Jev at about ${usd(cost.jevUsdPerPrompt)} a prompt.`,
    ...cost.claude.flatMap(({ model, listing: native, loadout: routed, cheaperPrompts, alwaysCheaperOver }) => [
      `  ${model}: listing ${usd(native.first5m)} on the first request (1-hour cache: ${usd(native.first1h)}), ${usd(native.later)} on each later one; loadout ${usd(routed.first5m)} (${usd(routed.first1h)}) and ${usd(routed.later)}.`,
      `    At this size loadout costs ${cheaperPrompts === null ? 'less at every session length'
        : cheaperPrompts === 0 ? 'more at every session length'
          : `less in sessions of up to ${count(cheaperPrompts)} ${cheaperPrompts === 1 ? 'prompt' : 'prompts'} and more in longer ones`}. Less at every length takes a sent listing over about ${count(Number(alwaysCheaperOver.toPrecision(2)))} tokens.`,
    ]),
    'The first request writes the listing to the cache: for 5 minutes with an API key, 1 hour on a subscription. Session lengths use the 5-minute price and assume one model request per prompt, no pause that expires the cache and no cache left by an earlier session. A prompt that takes more requests pays the listing on each and Jev once.',
    'Not counted: skill text that loadout injects or the agent opens, and Haiku 5.5 charging five times as much once a whole prompt, not the listing alone, passes 100,000 tokens.',
    `Jev: ${count(JEV_TOKENS_PER_PROMPT)} tokens a prompt, measured with 1,262 skills, at your configured price. On Haiku 5.5 with 1,204 skills, Claude Code's first request was 12,933 tokens larger than with none: ${cost.evidence}`,
    `Cost for ${cost.notShown.join(', ')}: not shown.`,
  ];
}

export function formatAudit(report: AuditReport): string {
  const lines = [report.summary, `loadout comparison: ~${report.loadout.estimatedTokens} tokens (${report.loadout.toolTokens} tokens for real tool definitions + ${report.loadout.skillTokens} for up to ${report.loadout.pickedSkills} descriptions).`, report.method, ...formatCost(report)];
  for (const host of report.hosts) {
    lines.push(`\n${host.host}: ${host.skills.length} skills, ${host.descriptionCharacters} description characters, ~${host.estimatedTokens} inventory tokens; ${host.servers.length} MCP servers configured`);
    if (host.listings.length) lines.push(`  Separate command/agent inventory: ${host.listings.length} descriptions, ${host.listings.reduce((sum, s) => sum + s.characters, 0)} characters.`);
    for (const entry of [...host.skills, ...host.listings]) lines.push(`  ${entry.name}: ${entry.description} (~${entry.tokens} tokens)`);
    for (const server of host.servers) lines.push(`  MCP ${server.name}: not counted (schemas unavailable offline)`);
    for (const warning of host.warnings) lines.push(`  warning: ${warning}`);
  }
  lines.push('', ...report.caveats);
  if (report.adopted) lines.push(`\nAdopted: ${report.adopted.added} added, ${report.adopted.updated} updated, ${report.adopted.skipped} skipped.`);
  if (report.disable) {
    const { notice, claude, codex, guidance } = report.disable;
    lines.push(notice);
    if (claude.settings.some(({ file }) => basename(file) === 'settings.local.json')) lines.push(`Project entries apply to Claude sessions started in ${escapeControls(JSON.stringify(claude.sessionDirectory))}.`);
    for (const { file, skillOverrides } of claude.settings) lines.push(
      `\nClaude Code: merge into ${escapeControls(JSON.stringify(file))} (keep other settings and overrides). /name stays available:`,
      '```json', formatAuditJson({ skillOverrides }), '```',
    );
    if (claude.plugins.length) lines.push('\nClaude Code: Disable these plugins via /plugin (skillOverrides does not apply):', ...claude.plugins.map((name) => `  ${escapeControls(JSON.stringify(name))}`));
    if (codex.skills.length) lines.push(
      `\nCodex: merge these entries into ${escapeControls(JSON.stringify(codex.file))} (update any existing entry for the same path). Restart Codex afterwards:`,
      '```toml', escapeControls(stringifyToml({ skills: { config: codex.skills } }).trimEnd(), true), '```',
    );
    lines.push(...guidance);
  }
  return lines.join('\n');
}
