// Minimal Node server (no dependencies). Serves the upload page and the
// submission endpoint. Server-side validation is authoritative.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COLUMNS, LIMITS, validateRow } from './shared/schema.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Larger than the 2 MB CSV limit because JSON encodes each row with keys.
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

// In-memory store. Replace with real persistence before production use.
export function createServer({ store = [] } = {}) {
  let nextId = 1;

  function send(res, status, body) {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
    });
    res.end(payload);
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0;
      let tooLarge = false;
      const chunks = [];
      req.on('data', (chunk) => {
        if (tooLarge) return;
        size += chunk.length;
        if (size > limit) {
          tooLarge = true;
          reject(Object.assign(new Error('Body too large'), { code: 'TOO_LARGE' }));
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
      });
      req.on('error', reject);
    });
  }

  function validateSubmission(rows) {
    const errors = [];
    rows.forEach((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        errors.push({ index, field: null, message: 'Row must be an object.' });
        return;
      }
      const known = new Set(COLUMNS.map((c) => c.name));
      for (const key of Object.keys(row)) {
        if (!known.has(key)) errors.push({ index, field: key, message: 'Unknown field.' });
      }
      const values = {};
      for (const col of COLUMNS) {
        const raw = row[col.name];
        if (raw !== undefined && typeof raw !== 'string') {
          errors.push({ index, field: col.name, message: 'Must be text.' });
          values[col.name] = '';
        } else {
          values[col.name] = raw ?? '';
        }
      }
      for (const [field, message] of Object.entries(validateRow(values))) {
        errors.push({ index, field, message });
      }
    });
    return errors;
  }

  async function handleSubmission(req, res) {
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') {
      return send(res, 415, { error: 'unsupported_media_type', message: 'Send application/json.' });
    }

    let raw;
    try {
      raw = await readBody(req, MAX_BODY_BYTES);
    } catch (err) {
      if (err.code === 'TOO_LARGE') {
        res.setHeader('Connection', 'close');
        return send(res, 413, { error: 'payload_too_large', message: 'The submission is too large.' });
      }
      throw err;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: 'invalid_json', message: 'The body is not valid JSON.' });
    }

    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.rows)) {
      return send(res, 400, { error: 'invalid_payload', message: 'Expected {"rows": [...]}.' });
    }

    if (parsed.rows.length === 0) {
      return send(res, 422, {
        error: 'validation_failed',
        errors: [{ index: null, field: null, message: 'No rows were submitted.' }],
      });
    }
    if (parsed.rows.length > LIMITS.maxRows) {
      return send(res, 422, {
        error: 'validation_failed',
        errors: [{ index: null, field: null, message: `At most ${LIMITS.maxRows} rows can be submitted.` }],
      });
    }

    const errors = validateSubmission(parsed.rows);
    if (errors.length) {
      return send(res, 422, { error: 'validation_failed', errors });
    }

    const id = `sub_${String(nextId).padStart(6, '0')}`;
    nextId += 1;
    store.push({ id, receivedAt: new Date().toISOString(), rows: parsed.rows });
    return send(res, 201, { id, rowCount: parsed.rows.length });
  }

  async function serveStatic(req, res) {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return send(res, 400, { error: 'bad_request' });
    }
    const rel = pathname === '/' ? '/index.html' : pathname;
    let filePath;
    if (rel.startsWith('/shared/')) {
      filePath = path.resolve(ROOT, '.' + rel);
      if (!filePath.startsWith(path.join(ROOT, 'shared') + path.sep)) return send(res, 404, { error: 'not_found' });
    } else {
      filePath = path.resolve(ROOT, 'public', '.' + rel);
      if (!filePath.startsWith(path.join(ROOT, 'public') + path.sep)) return send(res, 404, { error: 'not_found' });
    }
    try {
      const data = await readFile(filePath);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
        'Content-Length': data.length,
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      send(res, 404, { error: 'not_found' });
    }
  }

  return http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (pathname === '/api/submissions') {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return send(res, 405, { error: 'method_not_allowed' });
        }
        return await handleSubmission(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return send(res, 405, { error: 'method_not_allowed' });
      }
      return await serveStatic(req, res);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) send(res, 500, { error: 'internal_error', message: 'Something went wrong.' });
    }
  });
}

// Start only when run directly: `node server.js`
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 3000);
  createServer().listen(port, () => {
    console.log(`Upload page: http://localhost:${port}/`);
  });
}
