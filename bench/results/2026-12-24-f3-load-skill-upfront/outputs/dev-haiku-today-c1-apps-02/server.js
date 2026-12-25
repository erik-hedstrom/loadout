'use strict';

// Household grocery list server. No dependencies: needs Node.js 18 or newer.
//
// Concurrency model: every change is a read-modify-write on a single in-memory
// copy, run synchronously in one Node process, so two requests can never
// interleave inside a change. Each item carries a `version`; a toggle must say
// which version it was based on, and is rejected with 409 if someone else has
// changed the item since. Nothing is overwritten silently.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const MAX_BODY_BYTES = 4096;
const HISTORY_LIMIT = 200;
const NAME_MAX = 100;
const BY_MAX = 30;

const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const s = value.replace(/\s+/g, ' ').trim();
  return s.length >= 1 && s.length <= max ? s : null;
}

function sortItems(a, b) {
  if (a.bought !== b.bought) return a.bought ? 1 : -1;
  return a.bought
    ? b.boughtAt.localeCompare(a.boughtAt) // most recently bought first
    : a.addedAt.localeCompare(b.addedAt); // oldest open item first
}

function makeEvent(by, action, item, at) {
  return { id: randomUUID(), at, by, action, itemId: item.id, itemName: item.name };
}

function createStore(file) {
  function readFile(f) {
    if (!fs.existsSync(f)) return { items: [], events: [] };
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    return {
      items: Array.isArray(raw.items) ? raw.items : [],
      events: Array.isArray(raw.events) ? raw.events : [],
    };
  }

  function persist(next) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, file); // atomic replace: readers never see a half-written file
  }

  let data = readFile(file);

  // Apply fn to a copy. Only if fn asks for a save is the copy written to disk
  // and promoted to the live state, so a failed write leaves memory unchanged.
  function commit(fn) {
    const next = structuredClone(data);
    const out = fn(next);
    if (out.save) {
      persist(next);
      data = next;
    }
    return out;
  }

  return {
    snapshot() {
      return {
        items: data.items.slice().sort(sortItems),
        history: data.events.slice(-HISTORY_LIMIT).reverse(), // newest first
      };
    },

    addItem(name, by) {
      return commit((d) => {
        const key = name.toLowerCase();
        const dup = d.items.find((i) => !i.bought && i.name.toLowerCase() === key);
        if (dup) {
          return {
            status: 409,
            body: { error: 'duplicate', message: `"${dup.name}" is already on the list.`, item: dup },
          };
        }
        const now = new Date().toISOString();
        const item = {
          id: randomUUID(),
          name,
          bought: false,
          version: 1,
          addedBy: by,
          addedAt: now,
          boughtBy: null,
          boughtAt: null,
        };
        d.items.push(item);
        d.events.push(makeEvent(by, 'added', item, now));
        return { status: 201, body: item, save: true };
      });
    },

    toggleItem(id, by, baseVersion) {
      return commit((d) => {
        const item = d.items.find((i) => i.id === id);
        if (!item) {
          return { status: 404, body: { error: 'not_found', message: 'That item no longer exists.' } };
        }
        if (item.version !== baseVersion) {
          return {
            status: 409,
            body: {
              error: 'conflict',
              message: `"${item.name}" was just changed by someone else. The list has been updated; check it and try again.`,
              item,
            },
          };
        }
        const now = new Date().toISOString();
        item.bought = !item.bought;
        item.version += 1;
        item.boughtBy = item.bought ? by : null;
        item.boughtAt = item.bought ? now : null;
        d.events.push(makeEvent(by, item.bought ? 'bought' : 'unbought', item, now));
        return { status: 200, body: item, save: true };
      });
    },
  };
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(new HttpError(413, 'Request is too large.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = text ? JSON.parse(text) : {};
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new HttpError(400, 'Request body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function createServer({ dataFile, publicDir }) {
  const store = createStore(dataFile);

  async function handleApi(req, res, pathname) {
    if (req.method === 'GET' && pathname === '/api/list') {
      return sendJson(res, 200, store.snapshot());
    }

    if (req.method === 'POST' && pathname === '/api/items') {
      const body = await readJson(req);
      const name = cleanText(body.name, NAME_MAX);
      const by = cleanText(body.by, BY_MAX);
      if (!name) return sendJson(res, 400, { error: 'invalid', message: `Item name is required (max ${NAME_MAX} characters).` });
      if (!by) return sendJson(res, 400, { error: 'invalid', message: `Your name is required (max ${BY_MAX} characters).` });
      const result = store.addItem(name, by);
      return sendJson(res, result.status, result.body);
    }

    const match = pathname.match(/^\/api\/items\/([^/]+)\/toggle$/);
    if (req.method === 'POST' && match) {
      const body = await readJson(req);
      const by = cleanText(body.by, BY_MAX);
      if (!by) return sendJson(res, 400, { error: 'invalid', message: 'Your name is required.' });
      if (!Number.isInteger(body.baseVersion)) {
        return sendJson(res, 400, { error: 'invalid', message: 'baseVersion must be an integer.' });
      }
      const result = store.toggleItem(decodeURIComponent(match[1]), by, body.baseVersion);
      return sendJson(res, result.status, result.body);
    }

    return sendJson(res, 404, { error: 'not_found', message: 'No such endpoint.' });
  }

  function handleStatic(req, res, pathname) {
    const entry = STATIC_FILES[pathname]; // allowlist only: no path traversal possible
    if (req.method !== 'GET' || !entry) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const [file, type] = entry;
    fs.readFile(path.join(publicDir, file), (err, buf) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Could not read file');
      }
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  }

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname);
      } else {
        handleStatic(req, res, pathname);
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) {
        sendJson(res, status, {
          error: status === 500 ? 'server_error' : 'invalid',
          message: status === 500 ? 'The server could not save that change. Please try again.' : err.message,
        });
      }
    }
  });
}

module.exports = { createServer, createStore };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0'; // 0.0.0.0 lets phones on the same Wi-Fi connect
  const dataFile = process.env.DATA_FILE || path.join(__dirname, 'data', 'list.json');
  const server = createServer({ dataFile, publicDir: path.join(__dirname, 'public') });
  server.listen(port, host, () => {
    console.log(`Grocery list running on http://localhost:${port}`);
    console.log(`Data file: ${dataFile}`);
    console.log('Phones on the same Wi-Fi: use this computer\'s IPv4 address (run "ipconfig").');
  });
}
