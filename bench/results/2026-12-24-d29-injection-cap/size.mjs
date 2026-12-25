/** D29: how many automatic skills do not fit the hook's 10,000 bytes, alone and next to a list. No model calls. node size.mjs <library> (after npm run build) */
import { writeFileSync } from 'node:fs';
import { injectionBlock } from '../../../dist/launch.js';
import { capabilityKey, scanLibrary } from '../../../dist/library.js';

const sizes = scanLibrary(process.argv[2]).filter((c) => c.kind === 'skill' && !c.disableModelInvocation)
  .map((c) => Buffer.byteLength(injectionBlock(c, 'clear', c.source, capabilityKey(c)) ?? ''));
const tooLong = Object.fromEntries([0, 1000, 2000].map((list) => [`list of ${list} bytes`, sizes.filter((n) => n + list > 10_000).length]));
const out = JSON.stringify({ skills: sizes.length, tooLong }, null, 1);
writeFileSync(new URL('./size.json', import.meta.url), out + '\n');
console.log(out);
