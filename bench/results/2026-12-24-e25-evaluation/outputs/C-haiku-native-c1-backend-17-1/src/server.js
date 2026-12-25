'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createHandler } = require('./handler');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Loads users and document records from a data directory:
//   users.json      [{ id, token }]
//   documents.json  [{ id, ownerId, filename, storageName, contentType }]
//   storage/        files referenced by storageName
function loadStores(dataDir) {
  const users = readJson(path.join(dataDir, 'users.json'));
  const documents = readJson(path.join(dataDir, 'documents.json'));

  // Maps avoid prototype-key surprises when looking up untrusted strings.
  const usersByToken = new Map(users.map((u) => [u.token, { id: u.id }]));
  const documentsById = new Map(documents.map((d) => [d.id, d]));

  return {
    users: { findByToken: (token) => usersByToken.get(token) },
    documents: { findById: (id) => documentsById.get(id) },
    storageDir: path.join(dataDir, 'storage'),
  };
}

function createAppServer(dataDir) {
  return http.createServer(createHandler(loadStores(dataDir)));
}

module.exports = { createAppServer, loadStores };

if (require.main === module) {
  const dataDir = path.resolve(__dirname, '..', 'sample-data');
  const port = Number(process.env.PORT) || 3000;
  createAppServer(dataDir).listen(port, '127.0.0.1', () => {
    console.log(`Listening on http://127.0.0.1:${port}`);
  });
}
