import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../src/config.js';
import { audit } from '../src/audit.js';
import { materialize } from '../src/launch.js';
import { addSkills, canAutoInvoke, librarySources, LIMITS, parseSkill, scanLibrary, skillExcerpt } from '../src/library.js';
import { findTools, loadSkill } from '../src/mcp.js';
import type { RouteDecision } from '../src/types.js';

/** C25: what is read from a skill folder stays inside the folder that was scanned, also when something replaces it. */

const SECRET = 'OUTSIDE-SECRET';
const config = { ...DEFAULT_CONFIG, router: 'lexical' as const, embeddings: false };
let home: string;
let library: string;
let outside: string;

const skill = (dir: string, extra = '') => {
  mkdirSync(join(dir, 'refs'), { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${basename(dir)}\ndescription: Close the ledger\n---\nBODY ${extra}`);
  writeFileSync(join(dir, 'notes.md'), `notes ${extra}`);
  writeFileSync(join(dir, 'refs', 'deep.md'), `deep ${extra}`);
  return dir;
};
/** Put a link where a folder was. */
const replace = (dir: string, target: string) => {
  renameSync(dir, `${dir}.old`);
  symlinkSync(target, dir, 'junction');
};
/** Run `swap` once, between the check of `file` and the read: after its first lstat, or before it is opened where nothing looks at it first. */
const beforeRead = (file: string, swap: () => void) => {
  const { lstatSync, openSync } = fs;
  let done = false;
  const once = (path: unknown) => {
    if (done || path !== file) return;
    done = true;
    swap();
  };
  vi.spyOn(fs, 'lstatSync').mockImplementation(((path: string, ...rest: []) => {
    const st = lstatSync(path, ...rest);
    once(path);
    return st;
  }) as never);
  vi.spyOn(fs, 'openSync').mockImplementation(((path: string, ...rest: [string]) => {
    once(path);
    return openSync(path, ...rest);
  }) as never);
  syncBuiltinESMExports();
};

beforeEach(() => {
  // The real path: macOS keeps its temporary folder behind a link.
  home = realpathSync(mkdtempSync(join(tmpdir(), 'loadout-reads-')));
  vi.stubEnv('LOADOUT_HOME', home);
  library = join(home, 'library');
  skill(join(library, 'skills', 'ledger'));
  outside = skill(join(home, 'outside', 'ledger'), SECRET);
  writeFileSync(join(outside, `${SECRET}.md`), '');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe('a skill folder replaced after the scan', () => {
  const attempt = (run: () => string) => {
    try {
      return run();
    } catch (err) {
      return (err as Error).message;
    }
  };

  it.each(['the skill folder', 'the folder above it'])('is not read when %s became a link', async (what) => {
    const deps = { library: scanLibrary(library), config };
    expect(loadSkill(deps, 'ledger')).toContain('- notes.md');
    expect(loadSkill(deps, 'ledger', 'refs/deep.md')).toContain('deep');
    if (what === 'the skill folder') replace(join(library, 'skills', 'ledger'), outside);
    else replace(join(library, 'skills'), dirname(outside));
    for (const file of [undefined, 'SKILL.md', 'notes.md', 'refs/deep.md']) {
      const text = attempt(() => loadSkill(deps, 'ledger', file));
      expect(text).toMatch(/^could not read (ledger\/SKILL\.md|skill file)$/);
    }
    expect(canAutoInvoke(deps.library[0]!)).toBe(false);
    expect(skillExcerpt(deps.library[0]!)).toBeUndefined();
    expect(await findTools(deps, 'close the ledger')).toMatch(/^No skill/);
  });

  it.each(['the skill folder', 'the folder above it'])('is not copied into a session when %s became a link', (what) => {
    const capability = scanLibrary(library)[0]!;
    if (what === 'the skill folder') replace(join(library, 'skills', 'ledger'), outside);
    else replace(join(library, 'skills'), dirname(outside));
    const decision: RouteDecision = { tier: 'medium', selected: [{ capability, p: 1 }], suggested: [], scored: [], router: 'jev', stats: { librarySize: 1, candidates: 1, ms: 0 } };
    expect(() => materialize(decision, 'codex', { ...config, search: false }, join(home, 'sessions'))).toThrow(/link/);
    expect(readdirSync(join(home, 'sessions'), { recursive: true }).join()).not.toMatch(/SKILL\.md|notes/);
  });

  it('does not list the files of a folder that replaced it once its manifest was read', () => {
    const deps = { library: scanLibrary(library), config };
    const dir = join(library, 'skills', 'ledger');
    const close = fs.closeSync;
    let swapped = false;
    // The manifest's descriptor is closed right before the files are listed.
    vi.spyOn(fs, 'closeSync').mockImplementation((fd) => {
      close(fd);
      if (!swapped) replace(dir, outside);
      swapped = true;
    });
    syncBuiltinESMExports();
    expect(attempt(() => loadSkill(deps, 'ledger'))).toBe('could not list skill files');
    expect(swapped).toBe(true);
  });

  it.each(['notes.md', 'refs/deep.md'])('is not read when the swap comes between the check of %s and its read', (file) => {
    const deps = { library: scanLibrary(library), config };
    const dir = join(library, 'skills', 'ledger');
    beforeRead(join(dir, file), () => replace(dir, outside));
    expect(attempt(() => loadSkill(deps, 'ledger', file))).toBe('path leaves the skill folder');
    expect(existsSync(`${dir}.old`)).toBe(true);
  });

  it('keeps working when a new real folder took its place, as an update does', () => {
    const deps = { library: scanLibrary(library), config };
    const source = skill(join(home, 'source', 'ledger'), 'UPDATED');
    renameSync(join(library, 'skills', 'ledger'), join(home, 'previous'));
    renameSync(source, join(library, 'skills', 'ledger'));
    expect(loadSkill(deps, 'ledger')).toContain('BODY UPDATED');
    expect(loadSkill(deps, 'ledger', 'notes.md')).toContain('notes UPDATED');
  });

  it.each(['library', 'skills'])('keeps working when the %s folder was a link at the scan, but not when that link then moves', (linked) => {
    const link = linked === 'library' ? library : join(library, 'skills');
    renameSync(link, join(home, 'real'));
    symlinkSync(join(home, 'real'), link, 'junction');
    const deps = { library: scanLibrary(library), config };
    expect(loadSkill(deps, 'ledger')).toContain('- refs/deep.md');
    expect(loadSkill(deps, 'ledger', 'refs/deep.md')).toContain('deep');
    rmSync(link);
    symlinkSync(linked === 'library' ? dirname(dirname(outside)) : dirname(outside), link, 'junction');
    // The folder that was scanned is still there, and still the one that is read, also by an agent that opens files itself.
    expect(loadSkill(deps, 'ledger', 'notes.md')).not.toContain(SECRET);
    const direct = { ...deps, config: { ...config, skillFolders: true } };
    expect(loadSkill(direct, 'ledger')).toContain(`or directly from ${realpathSync(join(home, 'real', ...(linked === 'library' ? ['skills'] : []), 'ledger'))})`);
    expect(loadSkill(direct, 'ledger')).not.toContain(link);
  });

  it('keeps working for a skill parsed through a link', () => {
    const link = join(home, 'link');
    symlinkSync(join(library, 'skills', 'ledger'), link, 'junction');
    const deps = { library: [parseSkill(link)!], config };
    expect(loadSkill(deps, 'link')).toContain('- notes.md');
    expect(loadSkill(deps, 'link', 'notes.md')).toContain('notes');
    rmSync(link);
    symlinkSync(outside, link, 'junction');
    expect(attempt(() => loadSkill(deps, 'link', 'notes.md'))).not.toContain(SECRET);
  });

  it.runIf(process.platform === 'win32').each(['the skill folder', 'the folder above it'])('does not contact the share that a link in place of %s points to', (what) => {
    // A reserved name that never resolves; the calls that would follow a link are intercepted as well.
    const share = '\\\\server.invalid\\share\\ledger';
    // Cached stamps are used only for files that were not just written.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    scanLibrary(library, { cache: true });
    const deps = { library: scanLibrary(library, { cache: true }), config };
    const dir = what === 'the skill folder' ? join(library, 'skills', 'ledger') : join(library, 'skills');
    renameSync(dir, `${dir}.old`);
    symlinkSync(share, dir, 'dir');
    const contacts: string[] = [];
    const guard = (name: 'openSync' | 'statSync' | 'readdirSync' | 'realpathSync' | 'lstatSync', follows = true) => {
      const original = fs[name] as (...args: unknown[]) => unknown;
      vi.spyOn(fs, name as 'openSync').mockImplementation(((...args: unknown[]) => {
        const path = String(args[0]);
        if (path.startsWith('\\\\') || path.startsWith(`${dir}\\`) || (follows && path === dir)) {
          contacts.push(`${name} ${path}`);
          throw new Error('ENOENT');
        }
        return original(...args);
      }) as never);
    };
    for (const name of ['openSync', 'statSync', 'readdirSync', 'realpathSync'] as const) guard(name);
    guard('lstatSync', false);
    syncBuiltinESMExports();
    for (const file of [undefined, 'SKILL.md', 'notes.md', 'refs\\deep.md']) expect(() => loadSkill(deps, 'ledger', file)).toThrow(/^could not read/);
    expect(canAutoInvoke(deps.library[0]!)).toBe(false);
    expect(contacts).toEqual([]);
  });
});

describe('provenance', () => {
  const file = () => join(library, 'skills', 'ledger', '.loadout-source.json');
  const provenance = (origin: string) => JSON.stringify({ origin, path: '.', addedAt: '' });

  it('is not read from a link that replaces the file after the link check', () => {
    writeFileSync(file(), provenance('github.com/owner/repo'));
    expect(scanLibrary(library)[0]!.origin).toBe('github.com/owner/repo');
    writeFileSync(join(home, 'elsewhere.json'), provenance(SECRET));
    beforeRead(file(), () => {
      rmSync(file());
      symlinkSync(join(home, 'elsewhere.json'), file(), 'file');
    });
    expect(scanLibrary(library)[0]!.origin).toBeUndefined();
    expect(readFileSync(file(), 'utf8')).toContain(SECRET);
  });

  it('is not read through a skill folder that is replaced meanwhile', () => {
    writeFileSync(file(), provenance('github.com/owner/repo'));
    writeFileSync(join(outside, '.loadout-source.json'), provenance(SECRET));
    beforeRead(file(), () => replace(dirname(file()), outside));
    expect(scanLibrary(library)[0]!.origin).toBeUndefined();
    expect(existsSync(`${dirname(file())}.old`)).toBe(true);
  });

  it('is ignored when it is not text', () => {
    writeFileSync(file(), JSON.stringify({ origin: { toString: SECRET } }));
    expect(scanLibrary(library)[0]).not.toHaveProperty('origin');
  });

  it('is not read past the size limit', () => {
    writeFileSync(file(), provenance('x'.repeat(LIMITS.manifestBytes)));
    expect(scanLibrary(library)[0]!.origin).toBeUndefined();
    expect(librarySources(library)).toEqual([{ origin: '(unknown)', skills: 1, revisions: [] }]);
  });
});

describe('adding a skill', () => {
  let source: string;
  const installed = (name = 'fresh') => join(library, 'skills', name);
  const files = (dir: string) => readdirSync(dir, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).sort();
  beforeEach(() => (source = skill(join(home, 'source', 'fresh'))));

  it('leaves out links and tooling folders at any depth, and keeps everything else', () => {
    symlinkSync(outside, join(source, 'linked'), 'junction');
    symlinkSync(outside, join(source, 'refs', 'linked'), 'junction');
    for (const dir of ['.git', 'node_modules', 'refs/dist', 'refs/kept']) mkdirSync(join(source, dir), { recursive: true });
    writeFileSync(join(source, 'node_modules', 'x.js'), '');
    writeFileSync(join(source, 'refs', 'dist', 'x.js'), '');
    writeFileSync(join(source, 'refs', 'kept', 'data.bin'), Buffer.from([0, 255]));
    expect(addSkills(source, library, { adopt: 'visible' }).added).toEqual(['fresh']);
    expect(files(installed())).toEqual(['.loadout-source.json', 'SKILL.md', 'notes.md', 'refs', 'refs/deep.md', 'refs/kept', 'refs/kept/data.bin']);
    expect(readFileSync(join(installed(), 'refs', 'kept', 'data.bin'))).toEqual(Buffer.from([0, 255]));
  });

  it('is not adopted from a project folder that a link replaced after the audit found it', async () => {
    const project = join(home, 'project');
    const found = skill(join(project, '.agents', 'skills', 'found'));
    mkdirSync(join(project, '.git'));
    skill(join(home, 'planted', 'found'), SECRET);
    for (const name of ['HOME', 'USERPROFILE']) vi.stubEnv(name, home);
    for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) vi.stubEnv(name, join(home, name));
    vi.stubEnv('LOADOUT_HOME', join(home, '.loadout'));
    // Adoption starts by making the library's folder; by then the audit has found everything.
    const mkdir = fs.mkdirSync;
    let done = false;
    vi.spyOn(fs, 'mkdirSync').mockImplementation((...args) => {
      if (!done && String(args[0]).endsWith(join('library', 'skills'))) {
        done = true;
        replace(dirname(found), join(home, 'planted'));
      }
      return mkdir(...args);
    });
    syncBuiltinESMExports();
    expect((await audit(project, true)).adopted).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect(done).toBe(true);
    expect(readdirSync(join(home, '.loadout', 'library', 'skills'))).toEqual([]);
  });

  it('does not report a rename for a skill that could not be copied', () => {
    writeFileSync(join(source, 'SKILL.md'), '---\nname: ledger\n---\nBODY');
    beforeRead(join(source, 'refs', 'deep.md'), () => replace(join(source, 'refs'), join(outside, 'refs')));
    expect(addSkills(source, library)).toMatchObject({ added: [], renamed: [], skipped: [{ path: '.' }] });
    rmSync(join(source, 'refs'), { recursive: true });
    expect(addSkills(source, library).renamed).toEqual([{ name: 'ledger', folder: expect.stringMatching(/^ledger--/) }]);
  });

  it('adds a manual-only skill when asked for by path', () => {
    writeFileSync(join(source, 'SKILL.md'), '---\nname: fresh\ndisable-model-invocation: true\n---\nBODY');
    expect(addSkills(source, library).added).toEqual(['fresh']);
  });

  it.each([
    ['the skill folder', () => source, () => outside],
    ['a folder inside it', () => join(source, 'refs'), () => join(outside, 'refs')],
    ['the folder above it', () => dirname(source), () => join(home, 'planted')],
  ])('copies nothing from outside when %s is replaced during the copy', (_, dir, target) => {
    // Under the names the copy expects, so only confinement can stop it.
    skill(join(home, 'planted', 'fresh'), SECRET);
    const replaced = dir();
    beforeRead(join(source, 'refs', 'deep.md'), () => replace(replaced, target()));
    const result = addSkills(source, library, { adopt: 'visible' });
    expect(existsSync(`${replaced}.old`)).toBe(true);
    expect(result.added).toEqual([]);
    expect(result.skipped).toEqual([{ path: '.', reason: 'could not be copied: path leaves the skill folder' }]);
    expect(readdirSync(join(library, 'skills'))).toEqual(['ledger']);
  });
});
