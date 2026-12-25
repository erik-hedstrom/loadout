'use strict';

// The single place that decides whether a user may read a document.
// Every route that serves file content must call this before touching the file.
// If sharing or admin access is added later, add the rule here so all routes inherit it.
function canReadDocument(user, doc) {
  return Boolean(user && doc && doc.ownerId === user.id);
}

module.exports = { canReadDocument };
