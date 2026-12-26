/**
 * F7, paid part (METHOD.md): C1 dev through smaller Jev requests. Rows of one version go to <version>-<arm>/decisions.jsonl
 * in sweep.ts's format, and a rerun skips the rows already there. From the repository root:
 *   npx tsx bench/results/2026-12-26-f7-jev-tokens/run.ts jev-1.13.0 control A B [--limit n]
 *   npx tsx bench/results/2026-12-26-f7-jev-tokens/run.ts jev-1.16.0 A B
 */
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, paths, resolveApiKey, type Config } from '../../../src/config.js';
import { EmbeddingStore } from '../../../src/embed.js';
import { jevClient, type Question, type SystemOneClient } from '../../../src/jev.js';
import { capabilityKey, scanLibrary, skillExcerpt } from '../../../src/library.js';
import { NONE, route } from '../../../src/route.js';
import type { ScoredCapability } from '../../../src/types.js';
import { DATA, pool, readJsonl, splitOf } from '../../lib.js';
import { assertNoSecrets, benchmarkFailure, heldSecrets, persistJson } from '../../redact.js';
import type { SweepRequest, SweepRow } from '../../sweep.js';

export const ARMS: Record<string, { maxCandidates: number; shortlist: number; wideChars: number }> = {
  control: { maxCandidates: 200, shortlist: 8, wideChars: 300 },
  A: { maxCandidates: 80, shortlist: 4, wideChars: 300 },
  B: { maxCandidates: 100, shortlist: 4, wideChars: 150 },
};
/** Published USD per million input tokens on 2026-12-26, and the most both versions together may cost. */
const PRICE: Record<string, number> = { 'jev-1.13.0': 0.042, 'jev-1.16.0': 0.021 };
const CAP = 0.38;
const DIR = import.meta.dirname;
const SPEND = join(DIR, 'spend.jsonl');

/** B only: shortens the descriptions of the wide request, as a lower WIDE_DESCRIPTION_CHARS in route.ts would. */
const clipped = (client: SystemOneClient, chars: number): SystemOneClient => ({
  ask: (state, questions, signal) => {
    const pick = questions.pick;
    if (pick?.type !== 'choice' || !questions.model_tier) return client.ask(state, questions, signal); // the close request
    const criteria = Object.fromEntries(Object.entries(pick.criteria).map(([key, text]) => {
      const { does } = text as { does?: string };
      return [key, does && does.length > chars ? { ...(text as object), does: `${does.slice(0, chars - 1)}…` } : text];
    }));
    return client.ask(state, { ...questions, pick: { ...pick, criteria } as Question }, signal);
  },
});

const pick = (s: ScoredCapability) => ({
  key: capabilityKey(s.capability), fit: +s.p.toFixed(3),
  ...(s.exact !== undefined ? { exact: +s.exact.toFixed(3) } : {}), ...(s.share !== undefined ? { share: +s.share.toFixed(3) } : {}), ...(s.inject ? { inject: s.inject } : {}),
});

try {
  const args = process.argv.slice(2), at = args.indexOf('--limit'), limit = at < 0 ? undefined : Number(args.splice(at, 2)[1]);
  const [model, ...arms] = args;
  if (!model || !PRICE[model] || !arms.length || arms.some((a) => !ARMS[a])) throw new Error('usage: run.ts <version> <arm> ...');
  const user = loadConfig(), apiKey = resolveApiKey(user), secrets = heldSecrets(apiKey);
  if (!apiKey) throw new Error('needs a TypeSafe key');
  const library = scanLibrary(paths.library()).filter((c) => c.kind === 'skill');
  const embeddings = new EmbeddingStore(paths.embeddings());
  if (library.some((c) => !embeddings.vector(c))) throw new Error('some skills have no cached embedding');

  let spent = existsSync(SPEND) ? readJsonl<{ usd: number }>(SPEND).reduce((t, r) => t + r.usd, 0) : 0;
  const client = jevClient({
    apiKey, baseUrl: jevBaseUrl(user), model,
    onUsage: (e) => {
      if (e.type === 'start' && spent >= CAP) throw new Error('F7 spending cap reached');
      if (e.type !== 'finish') return;
      // An attempt without a usage report is logged as unknown and counted at a control request's size.
      const usd = ((e.inputTokens ?? 20_000) / 1e6) * PRICE[model]!;
      spent += usd;
      appendFileSync(SPEND, JSON.stringify({ at: new Date().toISOString(), model, inputTokens: e.inputTokens, outputTokens: e.outputTokens, usd }) + '\n');
    },
  });

  const requests = readJsonl<SweepRequest>(join(DATA, 'requests-c1.jsonl')).filter((r) => splitOf(r.id) === 'dev').slice(0, limit);
  const file = (arm: string) => join(DIR, `${model}-${arm}`, 'decisions.jsonl');
  const done = new Map(arms.map((arm) => {
    mkdirSync(join(DIR, `${model}-${arm}`), { recursive: true });
    return [arm, new Set(existsSync(file(arm)) ? readJsonl<SweepRow>(file(arm)).map((r) => r.id) : [])];
  }));
  let n = 0;
  // The arms of one request run one after the other in a rotating order, so none of them gets the quiet minutes.
  await pool(requests, 2, async (r, i) => {
    for (let k = 0; k < arms.length; k++) {
      const arm = arms[(i + k) % arms.length]!;
      if (done.get(arm)!.has(r.id)) continue;
      const { wideChars, ...limits } = ARMS[arm]!;
      const config: Config = { ...DEFAULT_CONFIG, ...limits, needThreshold: model === 'jev-1.16.0' ? 0.3 : 0.5, jev: { ...DEFAULT_CONFIG.jev, model, inputPricePerMTok: PRICE[model]! } };
      const d = await route({
        surface: 'hook', task: r.request, repo: { name: 'project', files: [], dependencies: [], languages: {} }, library, config,
        client: wideChars < 300 ? clipped(client, wideChars) : client, excerpt: skillExcerpt, embeddings,
      });
      if (spent >= CAP) throw new Error('F7 spending cap reached');
      const { candidates, ...raw } = d.raw ?? {};
      const row: SweepRow & { candidates?: number } = {
        id: r.id, category: r.category, request: r.request, ...(d.need !== undefined ? { need: +d.need.toFixed(3) } : {}), tier: d.tier,
        loaded: d.selected.map(pick), offered: d.suggested.map(pick), shortlist: d.scored.map(pick), ...(d.warning ? { warning: d.warning } : {}),
        costUsd: d.stats.costUsd ?? 0, ms: d.stats.ms, candidates: candidates?.length,
        ...(d.raw ? { raw: { ...raw, wide: { ...d.raw.wide, pick: Object.fromEntries([...d.raw.shortlist, NONE].map((key) => [key, d.raw!.wide.pick[key] ?? 0])) } } as SweepRow['raw'] } : {}),
      };
      appendFileSync(file(arm), persistJson(row, secrets) + '\n');
      if (++n % 50 === 0) console.log(`${n} decisions, $${spent.toFixed(4)} spent in all`);
    }
  });
  assertNoSecrets(DIR, secrets);
  console.log(`done: ${n} decisions, $${spent.toFixed(4)} spent in all`);
} catch (error) { benchmarkFailure(error); }
