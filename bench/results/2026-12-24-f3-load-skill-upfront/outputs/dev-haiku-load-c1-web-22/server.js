// server.js
// Serves the upload page and accepts submissions. The server re-parses and
// re-validates every submission; it never trusts the browser's checks.
// No dependencies: Node 20+ built-ins only.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseCsv } from './shared/csv.js';
import { COLUMNS, LIMITS, validateRecords, rowsToCsv } from './shared/schema.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const SHARED_DIR = path.join(ROOT, 'shared');
const DEFAULT_DATA_DIR = path.join(ROOT, 'data', 'submissions');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function tooLarge() {
  const error = new Error('Request body exceeds the file size limit.');
  error.code = 'TOO_LARGE';
  return error;
}

/** Reads the whole body, aborting once it exceeds `limit` bytes. */
async function readLimited(req, limit) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function handleSubmission(req, res, dataDir) {
  const mediaType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (mediaType !== 'text/csv') {
    return sendJson(res, 415, { ok: false, message: 'Send the file as text/csv.' });
  }

  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > LIMITS.maxFileBytes) {
    res.setHeader('Connection', 'close');
    return sendJson(res, 413, { ok: false, message: 'The file is larger than the 5 MB limit.' });
  }

  let bytes;
  try {
    bytes = await readLimited(req, LIMITS.maxFileBytes);
  } catch (error) {
    if (error.code !== 'TOO_LARGE') throw error;
    res.setHeader('Connection', 'close');
    return sendJson(res, 413, { ok: false, message: 'The file is larger than the 5 MB limit.' });
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return sendJson(res, 400, { ok: false, message: 'The file must be UTF-8 text.' });
  }

  const { records, errors } = parseCsv(text);
  const result = validateRecords(records, errors);

  const rowErrors = [];
  for (const row of result.rows) {
    row.errors.forEach((message, index) => {
      if (message) rowErrors.push({ row: row.number, column: COLUMNS[index].key, message });
    });
  }
  if (result.fatal.length > 0 || rowErrors.length > 0) {
    return sendJson(res, 422, {
      ok: false,
      errors: { fatal: result.fatal, rows: rowErrors },
    });
  }

  const id = randomUUID();
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, `${id}.csv`), rowsToCsv(result.rows), { flag: 'wx' });
  return sendJson(res, 201, { ok: true, id, rowCount: result.rows.length });
}

function resolveInside(base, relative) {
  let decoded;
  try {
    decoded = decodeURIComponent(relative);
  } catch {
    return null;
  }
  const full = path.resolve(base, decoded);
  return full.startsWith(base + path.sep) ? full : null;
}

async function serveStatic(res, pathname) {
  let file;
  if (pathname === '/') {
    file = path.join(PUBLIC_DIR, 'index.html');
  } else if (pathname.startsWith('/shared/')) {
    file = resolveInside(SHARED_DIR, pathname.slice('/shared/'.length));
  } else {
    file = resolveInside(PUBLIC_DIR, pathname.slice(1));
  }

  const type = file ? CONTENT_TYPES[path.extname(file)] : undefined;
  if (!type) return sendJson(res, 404, { ok: false, message: 'Not found.' });

  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch {
    sendJson(res, 404, { ok: false, message: 'Not found.' });
  }
}

export function createServer({ dataDir = DEFAULT_DATA_DIR } = {}) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');

      if (url.pathname === '/api/submissions') {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
        }
        return await handleSubmission(req, res, dataDir);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
      }
      return await serveStatic(res, url.pathname);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, message: 'The server could not save your submission. Try again.' });
      } else {
        res.end();
      }
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 3000);
  createServer().listen(port, () => {
    console.log(`Upload page: http://localhost:${port}`);
  });
}
