'use strict';

const { notFound } = require('./errors');

// The single rule for who may read a document.
function canReadDocument(user, doc) {
  return (
    doc.ownerId === user.id ||
    doc.sharedWith.includes(user.id) ||
    user.role === 'admin'
  );
}

// Every authenticated route that takes a document ID must load it through here.
function findReadableDocument(db, user, id) {
  const doc = db.documents.get(id);
  if (!doc || !canReadDocument(user, doc)) throw notFound();
  return doc;
}

module.exports = { canReadDocument, findReadableDocument };
