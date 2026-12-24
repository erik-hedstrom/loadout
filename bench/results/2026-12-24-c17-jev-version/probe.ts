/**
 * What the Jev API answers per model name, including names it does not have. One small call each.
 * The error for an unknown model is not in TypeSafe's docs (read 2026-12-24).
 * Run from the repository root: npx tsx bench/results/2026-12-24-c17-jev-version/probe.ts
 */
import { DEFAULT_CONFIG, jevBaseUrl, loadConfig, resolveApiKey } from '../../../src/config.js';
import { policyFrom } from '../../../src/route.js';
import { benchmarkFailure, heldSecrets, redact } from '../../redact.js';

try {
  const config = loadConfig();
  const apiKey = resolveApiKey(config);
  if (!apiKey) throw new Error('needs a TypeSafe key (loadout init)');
  const secrets = heldSecrets(apiKey);
  // The sweeps read this config: a local override would make them measure something else.
  console.log('routing policy is the default:', JSON.stringify(policyFrom(config)) === JSON.stringify(policyFrom(DEFAULT_CONFIG)),
    '| retrieval is the default:', config.maxCandidates === DEFAULT_CONFIG.maxCandidates && config.shortlist === DEFAULT_CONFIG.shortlist && config.embeddings === DEFAULT_CONFIG.embeddings,
    '| model in effect:', config.jev.model, '| price in effect:', config.jev.inputPricePerMTok);
  for (const model of ['jev-1.13.0', 'jev-1.14.0', 'jev-1.16.0', 'jev-latest', 'jev-0.0.0', 'not-a-model', '']) {
    const res = await fetch(`${jevBaseUrl(config)}/v1/systemone`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, state: { request: 'loadout doctor' }, questions: { ok: { type: 'noul', instructions: 'Is this a connectivity check?' } } }),
      signal: AbortSignal.timeout(12_000),
    });
    console.log(JSON.stringify(model), res.status, redact((await res.text()).slice(0, 500), secrets));
  }
} catch (error) { benchmarkFailure(error); }
