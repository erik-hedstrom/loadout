'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, HttpError } = require('./store');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 16 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

function sendError(res, err) {
  if (err instanceof HttpError) {
    send(res, err.status, { error: err.message, ...err.extra });
    return;
  }
  console.error(err);
  send(res, 500, { error: 'Something went wrong on the server.' });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(new HttpError(413, 'Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      let body;
      try {
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      } catch (_) {
        reject(new HttpError(400, 'Request body must be valid JSON.'));
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        reject(new HttpError(400, 'Request body must be a JSON object.'));
        return;
      }
      resolve(body);
    });
    req.on('error', reject);
  });
}

function serveStatic(pathname, res) {
  let rel;
  try {
    rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  } catch (_) {
    throw new HttpError(404, 'Not found.');
  }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) throw new HttpError(404, 'Not found.');

  fs.readFile(file, (err, data) => {
    if (err) return sendError(res, new HttpError(404, 'Not found.'));
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

async function route(req, res, store) {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && pathname === '/api/state') {
    return send(res, 200, store.getState());
  }

  if (req.method === 'POST' && pathname === '/api/items') {
    const body = await readJson(req);
    const { item, created } = store.addItem({ name: body.name, by: body.by, id: body.id });
    return send(res, created ? 201 : 200, { item, created });
  }

  const match = pathname.match(/^\/api\/items\/([^/]+)\/bought$/);
  if (req.method === 'POST' && match) {
    const body = await readJson(req);
    const itemId = decodeURIComponent(match[1]);
    const result = store.setBought({
      itemId,
      bought: body.bought,
      by: body.by,
      expectedVersion: body.expectedVersion,
    });
    return send(res, 200, result);
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return serveStatic(pathname, res);
  }

  throw new HttpError(404, 'Not found.');
}

function createApp({ dataFile }) {
  const store = createStore(dataFile);
  const server = http.createServer((req, res) => {
    route(req, res, store).catch((err) => sendError(res, err));
  });
  return { server, store };
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const addr of list || []) {
      const isIPv4 = addr.family === 'IPv4' || addr.family === 4;
      if (isIPv4 && !addr.internal) out.push(addr.address);
    }
  }
  return out;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const dataFile = process.env.DATA_FILE || path.join(__dirname, 'data', 'list.json');
  const { server } = createApp({ dataFile });

  server.listen(port, host, () => {
    console.log(`Grocery list running on port ${port}`);
    console.log(`  this computer: http://localhost:${port}`);
    for (const ip of lanAddresses()) {
      console.log(`  phones on the same Wi-Fi: http://${ip}:${port}`);
    }
    console.log(`  data file: ${dataFile}`);
  });
}

module.exports = { createApp };
