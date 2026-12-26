/**
 * C23: does another checkout send Jev the same text, from the same library, and decide the same from the same answers? $0: route() runs with
 * the stored 1.13.0 answers in place of the network, so the bodies below are the ones the real client would send.
 *   npx tsx same-routing.ts write <out.json>          # in each checkout, on the machine with the real library
 *   npx tsx same-routing.ts compare <old.json> <new.json>   # exit 1 if anything differs
 * Only hashes are written. Skill names are the exception: they are the keys that already appear in the stored rows.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, paths } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { jevClient } from '../../../src/jev.js';
import { canAutoInvoke, capabilityKey, scanLibrary, skillExcerpt } from '../../../src/library.js';
import { NONE, policyFrom, route } from '../../../src/route.js';
import { readJsonl } from '../../lib.js';
import type { SweepRow } from '../../sweep.js';

const sha = (x: unknown) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16);
interface Print { policy: string; library: Record<string, string>; requests: Record<string, { wide: string; close: string; decision: string; stored: boolean }> }
const [command, a, b] = process.argv.slice(2);

if (command === 'write') {
  const config = loadConfig(), library = scanLibrary(paths.library()), print: Print = { policy: sha([policyFrom(config), config.maxCandidates, config.shortlist, config.embeddings]), library: {}, requests: {} };
  for (const c of library) {
    const key = capabilityKey(c);
    if (print.library[key]) throw new Error(`two capabilities with the key ${key}`);
    print.library[key] = sha([c.kind, c.name, c.description, c.tools ?? null, canAutoInvoke(c), skillExcerpt(c) ?? null]);
  }
  const embeddings = config.embeddings ? await libraryEmbeddings(library, paths.embeddings()) : undefined;
  if (config.embeddings && !embeddings) throw new Error('no embeddings: the sweeps had them');
  const client = jevClient({ apiKey: 'dummy-not-a-key', baseUrl: 'http://127.0.0.1:9', model: 'jev-1.13.0', retries: 0 });
  for (const form of ['short', 'full']) for (const row of readJsonl<SweepRow>(join(import.meta.dirname, `${form}-1.13.0`, 'decisions.jsonl'))) {
    const raw = row.raw!, bodies: string[] = [];
    globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
      bodies.push(init.body);
      const { questions } = JSON.parse(init.body) as { questions: Record<string, unknown> }, answers: Record<string, unknown> = {};
      const close = 'fit_0' in questions;
      for (const id of Object.keys(questions)) {
        const i = Number(id.split('_')[1]), key = raw.shortlist[i]!;
        // The stored wide pick was cut to the shortlist; the rest of its mass goes to "no skill", which no decision reads.
        const pick = { ...raw.wide.pick }, rest = 1 - Object.values(pick).reduce((s, x) => s + x, 0);
        answers[id] = id === 'pick' ? { type: 'choice', probabilities: close ? raw.close.pick : { ...pick, [NONE]: Math.min(1, Math.max(0, (pick[NONE] ?? 0) + rest)) } }
          : id === 'model_tier' ? { type: 'choice', probabilities: raw.wide.tier }
          : id.startsWith('fit_') ? { type: 'score', probabilities: raw.close.fit[key] }
          : { type: 'noul', noul: id.startsWith('specific_') ? raw.close.specific![key] : raw.wide.need[id] };
      }
      return new Response(JSON.stringify({ model: raw.model, answers, usage: { input_tokens: 0, output_tokens: 0 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const d = await route({ task: row.request, repo: { name: 'project', files: [], dependencies: [], languages: {} }, library, config, client, excerpt: skillExcerpt, embeddings });
    const loaded = d.selected.map((s) => capabilityKey(s.capability)), offered = d.suggested.map((s) => capabilityKey(s.capability));
    const stored = !d.warning && d.raw?.shortlist.join() === raw.shortlist.join() && loaded.join() === row.loaded.map((p) => p.key).join() && offered.join() === row.offered.map((p) => p.key).join();
    print.requests[`${form} ${row.id}`] = { wide: sha(bodies[0] ?? ''), close: sha(bodies[1] ?? ''), decision: sha([loaded, offered, d.selected.map((s) => s.inject ?? null)]), stored };
  }
  writeFileSync(a!, JSON.stringify(print, null, 1) + '\n');
  const all = Object.values(print.requests);
  console.log(`${library.length} capabilities, ${all.length} requests, ${all.filter((r) => r.stored).length} with the stored shortlist, loads and offers -> ${a}`);
} else if (command === 'compare') {
  const [old, now] = [a!, b!].map((f) => JSON.parse(readFileSync(f, 'utf8')) as Print) as [Print, Print];
  const differ = (x: Record<string, unknown>, y: Record<string, unknown>) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
  const library = differ(old.library, now.library), ids = [...new Set([...Object.keys(old.requests), ...Object.keys(now.requests)])];
  const by = (part: 'wide' | 'close' | 'decision') => ids.filter((id) => old.requests[id]?.[part] !== now.requests[id]?.[part]);
  console.log(`policy and limits: ${old.policy === now.policy ? 'same' : 'DIFFERENT'}\nlibrary: ${Object.keys(old.library).length} and ${Object.keys(now.library).length} capabilities, ${library.length} differ${library.length ? `: ${library.slice(0, 20).join(', ')}` : ''}`);
  for (const part of ['wide', 'close', 'decision'] as const) { const d = by(part); console.log(`${part}: ${d.length} of ${ids.length} requests differ${d.length ? `: ${d.slice(0, 5).join(', ')}` : ''}`); }
  const same = old.policy === now.policy && !library.length && (['wide', 'close', 'decision'] as const).every((p) => !by(p).length);
  console.log(same ? 'SAME: the stored rows remain valid.' : 'DIFFERENT: the stored rows are not a control for this checkout.');
  process.exitCode = same ? 0 : 1;
} else throw new Error('usage: same-routing.ts write <out.json> | compare <old.json> <new.json>');
