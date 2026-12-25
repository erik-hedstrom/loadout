import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import type { RepoSignals } from './types.js';
import { withoutKey } from './config.js';
import { leadsToNetwork } from './safefs.js';

const MAX_FILES = 40;
const MAX_DEPS = 60;

function gitFiles(cwd: string): string[] {
  try {
    // Windows looks for git in the child's cwd before PATH, and a cloned project can hold a git.exe. Start it in
    // Node's own folder, which already supplies the program running now; -C points git at the project.
    // The folder's own .git/config can name programs that git would run here: core.fsmonitor, and core.sshCommand
    // when a partial clone lacks an object. No fetch and no protocol, in case an older git ignores the first.
    return execFileSync('git', ['-C', resolve(cwd), '-c', 'core.fsmonitor=false', 'ls-files'], { cwd: dirname(process.execPath), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024, env: { ...withoutKey(), GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' } })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

function dependencies(cwd: string): string[] {
  const deps: string[] = [];
  try {
    // The session's own folder may be a link to a share: the user opened it. Only links inside it are the project's.
    cwd = realpathSync(cwd);
  } catch {
    // Gone or not resolvable: route without these signals rather than fail the hook.
    return deps;
  }
  const present = (path: string) => !leadsToNetwork(path) && existsSync(path);
  const pkg = join(cwd, 'package.json');
  if (present(pkg)) {
    try {
      const json = JSON.parse(readFileSync(pkg, 'utf8')) as Record<string, Record<string, string> | undefined>;
      deps.push(...Object.keys({ ...json.dependencies, ...json.devDependencies }));
    } catch {
      // Unparseable package.json: skip.
    }
  }
  for (const file of ['requirements.txt', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Gemfile']) {
    if (present(join(cwd, file))) deps.push(file);
  }
  return deps.slice(0, MAX_DEPS);
}

/** Cheap, local signals about the repo so the router can favour repo-specific capabilities. */
export function repoSignals(cwd: string): RepoSignals {
  const tracked = gitFiles(cwd);
  const languages: Record<string, number> = {};
  for (const file of tracked) {
    const ext = extname(file).slice(1).toLowerCase();
    if (ext) languages[ext] = (languages[ext] ?? 0) + 1;
  }
  const topLanguages = Object.fromEntries(
    Object.entries(languages)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8),
  );
  let files: string[];
  try {
    files = readdirSync(cwd).filter((f) => !f.startsWith('.git') && f !== 'node_modules');
  } catch {
    files = [];
  }
  return { name: basename(cwd), files: files.slice(0, MAX_FILES), dependencies: dependencies(cwd), languages: topLanguages };
}

export function repoQueryText(repo: RepoSignals): string {
  return [repo.name, ...repo.files, ...repo.dependencies, ...Object.keys(repo.languages)].join(' ');
}
