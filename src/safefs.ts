import { randomUUID } from 'node:crypto';
import { closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readlinkSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { loadoutHome } from './config.js';

// Cache and state files under the loadout home. They refuse links planted before loadout runs; scope in DESIGN.md, "Cache and state files".

/**
 * False when a link, or anything but a folder, stands where a folder of the loadout home should be. The home
 * itself may be a link: where loadout keeps its data is the user's own choice (a dotfiles repo, another
 * disk), while a link below it is not something loadout created. Folders outside the home are not checked.
 */
export function isPlainFolder(dir: string): boolean {
  const rel = relative(loadoutHome(), dir);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return true;
  let current = loadoutHome();
  for (const part of rel.split(sep)) {
    current = join(current, part);
    try {
      if (!lstatSync(current).isDirectory()) return false;
    } catch (err) {
      // Not created yet: creating it makes a real folder.
      return (err as NodeJS.ErrnoException).code === 'ENOENT';
    }
  }
  return true;
}

/**
 * Whether anything is at a path, following links; a chain that dangles or loops leads to nothing. Throws when that
 * cannot be told, for example because a parent folder cannot be searched; existsSync says false then, which reads
 * as proof that nothing is there.
 */
export function isPresent(path: string): boolean {
  try {
    statSync(path);
    return true;
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'ELOOP') return false;
    throw err;
  }
}

/** Whether a path is itself a link. One that cannot be inspected counts as a link, so callers refuse it. */
export function isLinked(path: string): boolean {
  try {
    return lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  } catch {
    return true;
  }
}

/**
 * Whether opening a path would leave the local drives through a link, or because the path itself names a server.
 * Windows can sign in to a server on contact, so a project must not be able to pick one. Decided from link
 * metadata: each step is inspected only after its parents proved to be no links. A share the user already works
 * on, the one `base` is on, is fine. Mapped drives look local. Windows only.
 */
export function leadsToNetwork(path: string, base = path): boolean {
  if (process.platform !== 'win32') return false;
  const own = parse(resolve(base)).root.toLowerCase();
  let target = resolve(path);
  try {
    // Windows gives up after 63 links.
    for (let hops = 0; hops < 64; hops++) {
      const { root } = parse(target);
      if (!/^[a-z]:\\$/i.test(root) && root.toLowerCase() !== own) return true;
      let step = root;
      const link = target.slice(root.length).split(sep).map(part => (step = join(step, part)))
        .find(p => lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink());
      if (!link) return false;
      const to = readlinkSync(link);
      // No file name holds a "?". A device path such as \\?\GLOBAL\UNC\server\share does, and can name a server.
      if (to.includes('?')) return true;
      target = resolve(dirname(link), to, relative(link, target));
    }
  } catch {
    // Handled like an endless chain: what cannot be inspected cannot be shown to be local.
  }
  return true;
}

/**
 * Append one record to an owner-only file, in one write, so hooks running side by side do not mix their lines.
 * It starts with the line break: a line cut short by a full disk then cannot swallow the next one. Throws.
 */
export function appendLine(dir: string, file: string, line: string): void {
  if (!isPlainFolder(dir)) throw new Error('folder is a link');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, file);
  // Windows has no O_NOFOLLOW, and opening a link there can already contact the machine it names.
  if (isLinked(path)) throw new Error('file is a link');
  // O_NONBLOCK: opening a FIFO must fail, not wait for a reader where no timer can fire.
  const fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0), 0o600);
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1) throw new Error('not a plain file');
    // The mode above applies only when the file is created. Windows has no such modes and reports 0666.
    if (process.platform !== 'win32' && st.mode & 0o077) fchmodSync(fd, 0o600);
    writeSync(fd, `\n${line}`);
  } finally {
    closeSync(fd);
  }
}

/** Write a cache file next to its siblings: an exclusive, owner-only temp file, then one atomic rename. Never throws. */
export function writeCacheFile(dir: string, file: string, body: string | Buffer, what: string): void {
  const tmp = join(dir, `${file}.${randomUUID()}.tmp`);
  try {
    if (!isPlainFolder(dir)) throw new Error('folder is a link');
    mkdirSync(dir, { recursive: true });
    writeFileSync(tmp, body, { flag: 'wx', mode: 0o600 });
    renameSync(tmp, join(dir, file));
  } catch (err) {
    // Cache persistence cannot prevent routing, and errors may quote untrusted paths or contents.
    const code = (err as NodeJS.ErrnoException).code;
    // Another Windows hook may still hold the destination open; a later scan can retry quietly.
    if (code !== 'EPERM' && code !== 'EBUSY') console.error(`loadout: ${what} cache could not be saved`);
    // The failure is reported once above. A cleanup error (ENOTDIR on Linux when the index
    // path is a file) adds nothing, and a leftover temp file has a unique name.
    try {
      rmSync(tmp, { force: true });
    } catch {}
  }
}
