// Static files plus the submission endpoint. Node 18+, no dependencies.
// The server re-runs the full contract (shared/schema.js) and never trusts the browser.
// Storage is an in-memory array as a stand-in: replace `store` with the real persistence layer.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS, PayloadError, validateSubmission } from './shared/schema.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STATIC_ROOTS = [
  { prefix: '/shared/', dir: path.join(ROOT, 'shared') },
  { prefix: '/', dir: path.join(ROOT, 'public') },
];
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};
const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function send(res, status, body, headers) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    ...headers,
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendJson(res, status, body) {
  send(res, status, JSON.stringify(body), { 'Content-Type': 'application/json; charset=utf-8' });
}

async function readJsonBody(req) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw new HttpError(415, 'unsupported_media_type', 'Send the submission as application/json.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMITS.maxBodyBytes) {
      throw new HttpError(413, 'payload_too_large', 'The submission is too large.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json', 'The request body is not valid JSON.');
  }
}

async function handleSubmission(req, res, store) {
  const body = await readJsonBody(req);
  let result;
  try {
    result = validateSubmission(body);
  } catch (error) {
    if (error instanceof PayloadError) throw new HttpError(400, 'invalid_payload', error.message);
    throw error;
  }
  if (result.errors.length > 0) {
    // All-or-nothing: nothing is stored when any row is invalid.
    sendJson(res, 422, { error: 'validation_failed', errors: result.errors });
    return;
  }
  const record = { id: randomUUID(), receivedAt: new Date().toISOString(), rows: result.rows };
  store.push(record);
  sendJson(res, 201, { id: record.id, rowCount: record.rows.length });
}

async function serveStatic(pathname, res) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, 'bad_path', 'Invalid path.');
  }
  const requested = decoded === '/' ? '/index.html' : decoded;
  for (const root of STATIC_ROOTS) {
    if (!requested.startsWith(root.prefix)) continue;
    const file = path.resolve(root.dir, '.' + requested.slice(root.prefix.length - 1));
    const type = CONTENT_TYPES[path.extname(file)];
    if (!file.startsWith(root.dir + path.sep) || !type) break;
    try {
      const data = await readFile(file);
      send(res, 200, data, { 'Content-Type': type });
      return;
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
      break;
    }
  }
  throw new HttpError(404, 'not_found', 'Not found.');
}

export function createApp({ store = [] } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'POST' && url.pathname === '/api/submissions') {
        await handleSubmission(req, res, store);
      } else if (req.method === 'GET') {
        await serveStatic(url.pathname, res);
      } else {
        throw new HttpError(405, 'method_not_allowed', 'Method not allowed.');
      }
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.code, message: error.message });
        return;
      }
      console.error(error);
      sendJson(res, 500, { error: 'internal_error', message: 'Something went wrong. Try again.' });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => {
    console.log(`Listening on http://localhost:${port}`);
  });
}
