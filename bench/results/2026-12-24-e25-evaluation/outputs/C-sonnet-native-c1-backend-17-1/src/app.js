'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { authenticate } = require('./auth');
const { findReadableDocument } = require('./policy');
const { HttpError, notFound } = require('./errors');

// Call only after access to `doc` has been established.
async function sendFile({ res, storageDir, openFile }, doc, disposition) {
  let handle;
  try {
    // storageName comes from our records, never from the request.
    handle = await openFile(path.join(storageDir, path.basename(doc.storageName)));
  } catch (err) {
    if (err.code === 'ENOENT') throw notFound();
    throw err;
  }
  res.writeHead(200, {
    'Content-Type': doc.contentType,
    'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  // The stream closes the file handle when it finishes or fails.
  await pipeline(handle.createReadStream(), res);
}

function serveToUser(disposition) {
  return async (ctx, id) => {
    const user = authenticate(ctx.req, ctx.db);
    const doc = findReadableDocument(ctx.db, user, id);
    await sendFile(ctx, doc, disposition);
  };
}

// Intentional public sharing: holding a live, unrevoked link grants read access.
async function serveShareLink(ctx, token) {
  const link = ctx.db.shareLinks.get(token);
  if (!link || link.revoked || link.expiresAt <= Date.now()) throw notFound();
  const doc = ctx.db.documents.get(link.documentId);
  if (!doc) throw notFound();
  await sendFile(ctx, doc, 'attachment');
}

// There is deliberately no route that serves the storage directory directly.
const routes = [
  [/^\/api\/documents\/([^/]+)\/download$/, serveToUser('attachment')],
  [/^\/api\/documents\/([^/]+)\/preview$/, serveToUser('inline')],
  [/^\/api\/share\/([^/]+)$/, serveShareLink],
];

function createApp({ db, storageDir, openFile = (p) => fs.open(p, 'r') }) {
  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      for (const [pattern, handler] of routes) {
        const match = req.method === 'GET' && pattern.exec(pathname);
        if (match) {
          await handler({ req, res, db, storageDir, openFile }, match[1]);
          return;
        }
      }
      throw notFound();
    } catch (err) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const known = err instanceof HttpError;
      if (!known) console.error(err);
      res.writeHead(known ? err.status : 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: {
          code: known ? err.code : 'internal_error',
          message: known ? err.message : 'Internal server error',
        },
      }));
    }
  });
}

module.exports = { createApp };
