/**
 * Minimal client for TypeSafe's System One API (POST /v1/systemone).
 * Uses fetch directly so the router has no SDK dependency.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { redactJson } from './redact.js';
import { JevUsageError, type JevAttemptUsage, type JevUsageEvent } from './jev-usage.js';

/** Instructions and criteria accept plain text or JSON structure (labelled fields, lists). */
export type Text = string | string[] | Record<string, unknown>;

export type Question =
  | { type: 'noul'; instructions: Text }
  | { type: 'choice'; instructions: Text; criteria: Record<string, Text> }
  | { type: 'score'; instructions: Text; criteria: Text[] };

export type Answer =
  | { type: 'noul'; noul: number }
  | { type: 'choice'; choice: string; confidence: number; probabilities: Record<string, number> }
  | { type: 'score'; score: number; confidence: number; probabilities: Record<string, number> };

export interface SystemOneResponse {
  model: string;
  answers: Record<string, Answer>;
  usage: { input_tokens: number; output_tokens: number };
  /** Local count of replaced key shapes, once per logical request (not per retry). */
  redactions?: number;
}

export interface SystemOneClient {
  /** `signal`: the caller gave up (e.g. an HTTP client disconnected); the request stops and is not retried. */
  ask(state: unknown, questions: Record<string, Question>, signal?: AbortSignal): Promise<SystemOneResponse>;
}

export class JevError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Worth retrying: rate limits, server errors. Malformed answers and auth errors are not. */
    readonly retryable = status === 429 || (status !== undefined && status >= 500),
  ) {
    super(message);
  }
}

/** The API has no model by the configured name: a typo or, presumably (its docs do not say), a retired version. */
export class UnknownModelError extends JevError {
  constructor() {
    super('Jev rejected the configured model', 400);
  }
}

/** Probabilities over a distribution may be rounded by the API; anything further off is malformed. */
const SUM_TOLERANCE = 0.05;

/**
 * Check that every question came back with an answer of the right shape: a
 * probability for a Noul, and for a Choice or Score a non-empty distribution
 * over the options or levels that were asked, summing to ~1.
 */
export function validateResponse(body: unknown, questions: Record<string, Question>): SystemOneResponse {
  const fail = (id?: string): never => {
    throw new JevError(`Jev response did not match the schema${id === undefined ? '' : ` (answer ${id})`}`, undefined, false);
  };
  if (!body || typeof body !== 'object') fail();
  const { answers, usage, model } = body as Partial<SystemOneResponse>;
  if (!answers || typeof answers !== 'object') fail();
  const isProb = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;
  for (const [id, q] of Object.entries(questions)) {
    const a = (answers as Record<string, Answer | undefined>)[id];
    if (!a || a.type !== q.type) fail(id);
    if (a!.type === 'noul') {
      if (!isProb(a!.noul)) fail(id);
      continue;
    }
    const dist = a!.probabilities;
    if (!dist || typeof dist !== 'object' || Array.isArray(dist)) fail(id);
    const allowed = new Set(q.type === 'choice' ? Object.keys(q.criteria) : (q as { criteria: unknown[] }).criteria.map((_, i) => String(i)));
    const entries = Object.entries(dist);
    if (!entries.length) fail(id);
    for (const [k, v] of entries) {
      if (!allowed.has(k)) fail(id);
      if (!isProb(v)) fail(id);
    }
    const sum = entries.reduce((t, [, v]) => t + v, 0);
    if (Math.abs(sum - 1) > SUM_TOLERANCE) fail(id);
  }
  const finite = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  return {
    model: typeof model === 'string' ? model : 'unknown',
    answers: answers!,
    usage: { input_tokens: finite(usage?.input_tokens), output_tokens: finite(usage?.output_tokens) },
  };
}

export function jevClient(opts: { apiKey: string; baseUrl: string; model: string; timeoutMs?: number; retries?: number; onUsage?: (event: JevUsageEvent) => void }): SystemOneClient {
  const once = async (body: string, questions: Record<string, Question>, signal?: AbortSignal) => {
    opts.onUsage?.({ type: 'start' });
    let usage: JevAttemptUsage = { inputTokens: null, outputTokens: null };
    try {
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? 12_000);
      const res = await fetch(`${opts.baseUrl.replace(/\/$/, '')}/v1/systemone`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body,
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      });
      const response = await res.json().catch(() => ({}));
      const token = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : null;
      usage = { inputTokens: token(response?.usage?.input_tokens), outputTokens: token(response?.usage?.output_tokens) };
      // 400 also covers bad requests, so only the message tells them apart. It is undocumented: recorded from the
      // live API on 2026-12-24 by bench/results/2026-12-24-c17-jev-version/probe.ts.
      if (res.status === 400 && String(response?.detail?.message).startsWith('Unknown model:')) throw new UnknownModelError();
      if (!res.ok) throw new JevError(`Jev request failed: HTTP ${res.status}`, res.status);
      return validateResponse(response, questions);
    } finally { opts.onUsage?.({ type: 'finish', ...usage }); }
  };
  return {
    async ask(state, questions, signal) {
      opts.onUsage?.({ type: 'call' });
      // Every real Jev caller reaches this boundary, including callers outside route().
      // Sanitize once so retries reuse the same body and do not inflate the count.
      let request: ReturnType<typeof redactJson>;
      try {
        request = redactJson(JSON.stringify({ model: opts.model, state, questions }));
      } catch {
        // JSON.stringify errors can quote property names or a throwing toJSON's input.
        throw new JevError('Jev request could not be serialized', undefined, false);
      }
      const { json, count } = request;
      const safeQuestions = (JSON.parse(json) as { questions: Record<string, Question> }).questions;
      if (count) console.error(`loadout: redacted ${count} key-shaped strings before Jev`);
      for (let attempt = 0; ; attempt++) {
        try {
          return { ...await once(json, safeQuestions, signal), redactions: count };
        } catch (err) {
          if (err instanceof JevUsageError) throw err;
          if (signal?.aborted) throw new Error('Jev request cancelled');
          if (!(err instanceof JevError)) err = new Error(err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'Jev request timed out' : 'Jev request failed: network error');
          // Network errors and timeouts are not JevErrors and are worth one more try.
          const retryable = err instanceof JevError ? err.retryable : true;
          if (!retryable || attempt >= (opts.retries ?? 1)) throw err;
          try {
            await sleep(500 * 2 ** attempt, undefined, { signal });
          } catch {
            throw new Error('Jev request cancelled');
          }
        }
      }
    },
  };
}
