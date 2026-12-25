'use strict';

const fs = require('fs');
const http = require('http');
const { authenticate } = require('./auth');
const { canReadDocument } = require('./access');

// Both routes serve file content, so both go through the same checks.
const ROUTE = /^\/documents\/([^/]+)\/(download|preview)$/;

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

// Strip characters that could break out of the quoted Content-Disposition value.
function safeFilename(name) {
  return String(name).replace(/[\r\n"\\]/g, '_');
}

function createHandler({ tokens, store }) {
  return async function handle(req, res) {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      const match = ROUTE.exec(pathname);
      if (req.method !== 'GET' || !match) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      // 1. Authenticate first. An anonymous caller gets 401 whether or not the document exists,
      //    so the response does not reveal which IDs are real.
      const user = authenticate(req, tokens);
      if (!user) {
        return sendJson(res, 401, { error: 'unauthorized' });
      }

      // 2. Authorize before any file system access. A nonexistent document and a document
      //    owned by someone else get the identical response, so IDs cannot be probed.
      const doc = store.get(match[1]);
      if (!canReadDocument(user, doc)) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      // 3. Only now resolve the storage path and open the file.
      const filePath = store.resolveStoragePath(doc);
      const stat = await fs.promises.stat(filePath).catch(() => null);
      if (!stat || !stat.isFile()) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      const disposition = match[2] === 'download' ? 'attachment' : 'inline';
      res.writeHead(200, {
        'Content-Type': doc.contentType,
        'Content-Length': stat.size,
        'Content-Disposition': `${disposition}; filename="${safeFilename(doc.filename)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (err) {
      // Log server-side only; never echo details or document data to the client.
      console.error('download handler failed:', err && err.message);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'internal_error' });
      } else {
        res.destroy();
      }
    }
  };
}

function createServer(deps) {
  return http.createServer(createHandler(deps));
}

module.exports = { createHandler, createServer };
