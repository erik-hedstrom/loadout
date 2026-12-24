/** The three builds F3 compares: this repo's dist/, with the `_meta` opt-out on neither, one or both search tools. Method: METHOD.md. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export type Arm = 'today' | 'load' | 'both';
export const UPFRONT: Record<Arm, string[]> = { today: [], load: ['load_skill'], both: ['find_tools', 'load_skill'] };
export const REPO = resolve(import.meta.dirname, '..', '..', '..');
/** Own root: other threads use E25's folder at the same time. */
export const ROOT = join(tmpdir(), 'loadout-f3');
export const HOME = join(ROOT, 'home');
// Under node_modules so that the copies resolve this repo's dependencies.
const builds = join(REPO, 'node_modules', '.f3');
export const cliOf = (arm: Arm) => join(builds, arm, 'cli.js');
export const shimOf = (arm: Arm) => join(ROOT, 'shim', arm);

export function buildArms(): void {
  for (const arm of Object.keys(UPFRONT) as Arm[]) {
    const dir = join(builds, arm), file = join(dir, 'mcp.js');
    rmSync(dir, { recursive: true, force: true });
    cpSync(join(REPO, 'dist'), dir, { recursive: true });
    // Start from no opt-out, whatever this checkout ships, so the arms stay what they were once the change is in src/.
    let code = readFileSync(file, 'utf8').replace(/^\s*_meta: \{ 'anthropic\/alwaysLoad': true \},\r?\n/gm, '');
    for (const tool of UPFRONT[arm]) {
      const next = code.replace(`registerTool('${tool}', {`, `registerTool('${tool}', {\n        _meta: { 'anthropic/alwaysLoad': true },`);
      if (next === code) throw new Error(`${tool}: registration not found in the build`);
      code = next;
    }
    writeFileSync(file, code);
    mkdirSync(shimOf(arm), { recursive: true });
    const posix = (p: string) => p.replace(/\\/g, '/');
    writeFileSync(join(shimOf(arm), 'loadout'), `#!/bin/sh\nLOADOUT_HOME='${posix(HOME)}' exec '${posix(process.execPath)}' '${posix(cliOf(arm))}' "$@"\n`, { mode: 0o755 });
    // Claude Code starts a plugin's MCP server without a shell, so Windows needs a .cmd.
    writeFileSync(join(shimOf(arm), 'loadout.cmd'), `@set "LOADOUT_HOME=${HOME}"\r\n@"${process.execPath}" "${cliOf(arm)}" %*\r\n`);
  }
}
