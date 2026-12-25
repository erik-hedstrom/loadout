/** E25: how many skills, and how many injections stored in three 1.13.0 sweeps, exceed Claude Code's 10,000-character hook cap. No model calls. npx tsx injection-size.ts <library>
 * The block names the skill's folder, so counts near the cap shift with the library's path. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { injectionBlock } from '../../../src/launch.js';
import { capabilityKey, scanLibrary } from '../../../src/library.js';
import { RESULTS } from '../../lib.js';

const CAP = 10_000;
const skills = scanLibrary(process.argv[2]!).filter((c) => c.kind === 'skill' && !c.disableModelInvocation);
const size = new Map(skills.map((c) => [capabilityKey(c), (injectionBlock(c, 'clear', c.source, capabilityKey(c)) ?? '').length]));
const xs = [...size.values()].sort((a, b) => a - b);
console.log(`skills ${xs.length}; block over ${CAP}: ${xs.filter((x) => x > CAP).length}; median block ${xs[xs.length >> 1]}`);
for (const d of ['2026-12-24T11-57-32-sweep', '2026-12-24T17-43-10-sweep-seeds', '2026-12-24T17-40-24-sweep']) {
  const rows = readFileSync(join(RESULTS, d, 'decisions.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { loaded: { key: string; inject?: string }[] });
  const keys = rows.flatMap((r) => r.loaded.filter((p) => p.inject).map((p) => p.key));
  console.log(`${d}: requests ${rows.length}; injections ${keys.length}; over the cap ${keys.filter((k) => (size.get(k) ?? 0) > CAP).length}; not in the library ${keys.filter((k) => !size.has(k)).length}`);
}
console.log(`\nBlock size per skill, characters:\n${[...size].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${n} ${k}`).join('\n')}`);
