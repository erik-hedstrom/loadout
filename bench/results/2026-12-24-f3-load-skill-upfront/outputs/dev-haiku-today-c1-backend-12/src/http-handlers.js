// Thin Node http adapter. Mount these two handlers on your router, or port the same logic
// to your framework. The reset page that reads ?token= and POSTs it is not included.
// If the app sits behind a reverse proxy, client IPs come from the socket and the abuse limits
// will see the proxy address. Configure trusted proxy handling before relying on per-IP limits.

const MAX_BODY_BYTES = 8 * 1024;

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const err = new Error('Request body too large.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error('Request body must be JSON.');
    err.status = 400;
    throw err;
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(body));
}

export function createResetHttpHandlers({ service, logger }) {
  const clientIp = (req) => req.socket.remoteAddress ?? 'unknown';

  async function handle(req, res, run) {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });

    let body;
    try {
      body = await readJson(req);
    } catch (err) {
      return send(res, err.status ?? 400, { error: err.message });
    }

    try {
      const result = await run(body ?? {}, clientIp(req));
      return send(res, result.status, result.body);
    } catch (err) {
      logger.error('password_reset_unhandled_error', { errorName: err?.name ?? 'Error' });
      return send(res, 500, { error: 'Something went wrong. Please try again.' });
    }
  }

  return {
    requestReset: (req, res) =>
      handle(req, res, (body, ip) => service.requestReset({ email: body.email, ip })),
    completeReset: (req, res) =>
      handle(req, res, (body, ip) =>
        service.completeReset({ token: body.token, newPassword: body.password, ip }),
      ),
  };
}
