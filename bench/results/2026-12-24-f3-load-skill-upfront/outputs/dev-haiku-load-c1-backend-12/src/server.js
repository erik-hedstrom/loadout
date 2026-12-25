// Minimal HTTP layer on node:http. Adapt to your framework; the status codes and bodies are the contract.
import { REQUEST_ACCEPTED_MESSAGE, RESET_SUCCESS_MESSAGE } from './resetService.js';

const MAX_BODY_BYTES = 8 * 1024;

export function createResetHttpHandler({ service, logger }) {
  return async function handle(req, res) {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (url.pathname !== '/password-reset/request' && url.pathname !== '/password-reset/complete') {
        return send(res, 404, { error: 'not_found' });
      }
      if (req.method !== 'POST') {
        return send(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' });
      }

      const body = await readJson(req);

      if (url.pathname === '/password-reset/request') {
        const result = await service.requestPasswordReset({ email: body.email, ip: clientIp(req) });
        if (!result.accepted) {
          return send(res, 429, { error: 'rate_limited' }, { 'Retry-After': '900' });
        }
        // Identical response for known, unknown, malformed, and throttled-by-account requests.
        return send(res, 202, { message: REQUEST_ACCEPTED_MESSAGE });
      }

      const result = await service.completePasswordReset({
        token: body.token,
        newPassword: body.password,
        ip: clientIp(req),
      });
      if (result.ok) {
        return send(res, 200, { message: RESET_SUCCESS_MESSAGE });
      }
      if (result.reason === 'rate_limited') {
        return send(res, 429, { error: 'rate_limited' }, { 'Retry-After': '900' });
      }
      if (result.reason === 'weak_password') {
        return send(res, 422, { error: 'weak_password', details: result.errors });
      }
      // invalid, expired, reused, and superseded all get one public response.
      return send(res, 400, {
        error: 'invalid_or_expired_token',
        message: 'This reset link is invalid or has expired. Request a new one.',
      });
    } catch (err) {
      if (err.code === 'BAD_BODY') return send(res, 400, { error: 'bad_request' });
      if (err.code === 'BODY_TOO_LARGE') {
        return send(res, 413, { error: 'payload_too_large' }, { Connection: 'close' });
      }
      logger.error('http.unhandled', { errorName: err.name });
      return send(res, 500, { error: 'internal_error' });
    }
  };
}

// Uses the socket address only. If you run behind a trusted proxy, derive the IP from its
// forwarding header in one place, and only when the proxy is trusted. Do not trust that header by default.
function clientIp(req) {
  return req.socket.remoteAddress ?? 'unknown';
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('body too large'), { code: 'BODY_TOO_LARGE' });
    }
    chunks.push(chunk);
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid json'), { code: 'BAD_BODY' });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Object.assign(new Error('expected object'), { code: 'BAD_BODY' });
  }
  return parsed;
}

function send(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(payload);
}
