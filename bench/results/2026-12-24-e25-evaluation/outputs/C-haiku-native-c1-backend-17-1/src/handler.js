'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DOWNLOAD_ROUTE = /^\/documents\/([^/]+)\/download$/;

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

// Used both when the document does not exist and when it belongs to another
// user. Identical responses mean the endpoint cannot be used to discover which
// document IDs exist.
function sendNotFound(res) {
  sendJson(res, 404, { error: 'Not found' });
}

function sendUnauthorized(res) {
  sendJson(res, 401, { error: 'Unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
}

function sendServerError(res) {
  sendJson(res, 500, { error: 'Internal server error' });
}

function readBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

// Keeps the Content-Disposition header free of quotes, CR/LF and other
// characters that could break or inject into the header.
function safeFilename(name) {
  const cleaned = String(name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 200);
  return cleaned || 'download';
}

function isInside(parentDir, candidate) {
  const rel = path.relative(parentDir, candidate);
  return rel !== '' && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
}

/**
 * @param {object} deps
 * @param {{ findByToken(token: string): ({ id: string } | undefined) }} deps.users
 * @param {{ findById(id: string): ({ id: string, ownerId: string, filename: string,
 *   storageName: string, contentType?: string } | undefined) }} deps.documents
 * @param {string} deps.storageDir  Directory that holds the stored files.
 */
function createHandler({ users, documents, storageDir }) {
  const root = path.resolve(storageDir);

  return async function handleRequest(req, res) {
    try {
      if (req.method !== 'GET') {
        return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
      }

      const { pathname } = new URL(req.url, 'http://localhost');
      const route = DOWNLOAD_ROUTE.exec(pathname);
      if (!route) return sendNotFound(res);

      // 1. Authenticate. Unauthenticated requests never reach the lookup.
      const token = readBearerToken(req);
      const user = token ? users.findByToken(token) : undefined;
      if (!user) return sendUnauthorized(res);

      // 2. Authorize. The record's owner must match the authenticated user.
      //    This happens before any filesystem access.
      const record = documents.findById(route[1]);
      if (!record || record.ownerId !== user.id) return sendNotFound(res);

      // 3. Resolve the storage path from the server-side record only, and
      //    confirm it stays inside the storage directory.
      const filePath = path.resolve(root, record.storageName);
      if (!isInside(root, filePath)) return sendNotFound(res);

      const stat = await fs.promises.stat(filePath).catch(() => null);
      if (!stat || !stat.isFile()) return sendServerError(res);

      // 4. Serve the file only after steps 1-3 have passed.
      res.writeHead(200, {
        'Content-Type': record.contentType || 'application/octet-stream',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${safeFilename(record.filename)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch {
      if (!res.headersSent) sendServerError(res);
      else res.destroy();
    }
  };
}

module.exports = { createHandler, safeFilename, isInside };
