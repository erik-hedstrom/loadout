import { createServer } from 'node:http';

const MAX_BODY_BYTES = 4096;

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/**
 * POST /password-reset           {"email": "..."}                -> 202 generic (429 on IP limit)
 * POST /password-reset/complete  {"token": "...", "password": "..."}
 *                                                                -> 200 | 400 generic | 422 policy | 429
 */
export function createAppServer({ service, trustProxy = false }) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer'); // keeps the token out of Referer headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'POST' && pathname === '/password-reset') {
        const body = await readJsonBody(req);
        return respond(res, await service.requestPasswordReset({ email: body.email, ip: clientIp(req, trustProxy) }));
      }
      if (req.method === 'POST' && pathname === '/password-reset/complete') {
        const body = await readJsonBody(req);
        return respond(
          res,
          await service.completePasswordReset({
            token: body.token,
            newPassword: body.password,
            ip: clientIp(req, trustProxy),
          }),
        );
      }
      return sendJson(res, 404, { error: 'not_found' });
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.code });
      // Internals go to server logs only. Print the error name, not its message or body.
      process.stderr.write(`unhandled error: ${err?.name ?? 'unknown'}\n`);
      return sendJson(res, 500, { error: 'internal_error' });
    }
  });
}

function respond(res, result) {
  if (result.retryAfterSeconds) res.setHeader('Retry-After', String(result.retryAfterSeconds));
  return sendJson(res, result.status, result.body);
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJsonBody(req) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'unsupported_media_type');

  // Drain the whole body before answering, so an oversized request does not
  // reset the connection before the client reads the 413.
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      tooLarge = true;
      continue;
    }
    chunks.push(chunk);
  }
  if (tooLarge) throw new HttpError(413, 'payload_too_large');

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_json');
  }
  return body;
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    // The rightmost X-Forwarded-For entry is the one your own proxy appended.
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',').at(-1).trim();
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
}
