'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { ListStore, StoreError } = require('./lib/store');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'list.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 10 * 1024;

const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new StoreError(413, 'Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new StoreError(400, 'Request body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, pathname) {
  const [file, type] = STATIC_FILES[pathname];
  fs.readFile(path.join(PUBLIC_DIR, file), (err, data) => {
    if (err) return sendJson(res, 500, { error: 'Server error' });
    send(res, 200, data, { 'Content-Type': type });
  });
}

function createServer(store) {
  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');

      if (req.method === 'GET' && pathname === '/api/state') {
        return sendJson(res, 200, store.getView());
      }

      if (req.method === 'POST' && pathname === '/api/items') {
        const body = await readJson(req);
        const { item, view } = await store.addItem(body.actor, body.text);
        return sendJson(res, 201, { item, state: view });
      }

      const toggle = pathname.match(/^\/api\/items\/([\w-]+)\/toggle$/);
      if (req.method === 'POST' && toggle) {
        const body = await readJson(req);
        const { item, view } = await store.toggleItem(body.actor, toggle[1], body.expectedVersion);
        return sendJson(res, 200, { item, state: view });
      }

      if (req.method === 'GET' && Object.hasOwn(STATIC_FILES, pathname)) {
        return serveStatic(res, pathname);
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof StoreError) {
        return sendJson(res, err.status, { error: err.message, ...err.extra });
      }
      console.error(err);
      return sendJson(res, 500, { error: 'Something went wrong on the server.' });
    }
  });
}

async function main() {
  const store = await new ListStore(DATA_FILE).load();
  const server = createServer(store);
  server.listen(PORT, HOST, () => {
    console.log(`Grocery list running on port ${PORT} (data: ${DATA_FILE})`);
    console.log(`On this PC: http://localhost:${PORT}`);
    console.log('On phones (same Wi-Fi): use this PC\'s IPv4 address, e.g. http://192.168.1.20:' + PORT);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { createServer };
