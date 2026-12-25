'use strict';

const crypto = require('crypto');
const path = require('path');

// In-memory document metadata plus a directory of stored file contents.
// Sample only: production code would use a database and object storage.
class DocumentStore {
  constructor({ storageDir }) {
    this.storageDir = path.resolve(storageDir);
    this.documents = new Map();
  }

  add({ ownerId, filename, contentType, storageKey }) {
    const record = {
      id: crypto.randomUUID(),
      ownerId,
      filename,
      contentType,
      storageKey,
    };
    this.documents.set(record.id, record);
    return record;
  }

  get(id) {
    return this.documents.get(id) || null;
  }

  // Maps a stored key to a path inside storageDir. Throws if the key escapes it.
  resolveStoragePath(doc) {
    const full = path.resolve(this.storageDir, doc.storageKey);
    if (!full.startsWith(this.storageDir + path.sep)) {
      throw new Error(`storage key escapes storage directory: ${doc.id}`);
    }
    return full;
  }
}

module.exports = { DocumentStore };
