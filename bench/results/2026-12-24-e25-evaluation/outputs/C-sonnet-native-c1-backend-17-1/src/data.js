'use strict';

// Sample data standing in for a database. All people and tokens are made up.
function createSampleDb(now = Date.now()) {
  const hour = 60 * 60 * 1000;
  return {
    users: new Map([
      ['u1', { id: 'u1', role: 'user' }], // owner
      ['u2', { id: 'u2', role: 'user' }], // unrelated user
      ['u3', { id: 'u3', role: 'user' }], // document 1 is shared with them
      ['u9', { id: 'u9', role: 'admin' }],
    ]),
    sessions: new Map([
      ['owner-token', { userId: 'u1', expiresAt: now + hour }],
      ['other-token', { userId: 'u2', expiresAt: now + hour }],
      ['shared-token', { userId: 'u3', expiresAt: now + hour }],
      ['admin-token', { userId: 'u9', expiresAt: now + hour }],
      ['expired-token', { userId: 'u1', expiresAt: now - hour }],
    ]),
    documents: new Map([
      ['1', {
        id: '1',
        ownerId: 'u1',
        sharedWith: ['u3'],
        filename: 'report.txt',
        storageName: 'a1.bin',
        contentType: 'text/plain; charset=utf-8',
      }],
    ]),
    shareLinks: new Map([
      ['link-live', { documentId: '1', expiresAt: now + hour, revoked: false }],
      ['link-expired', { documentId: '1', expiresAt: now - hour, revoked: false }],
      ['link-revoked', { documentId: '1', expiresAt: now + hour, revoked: true }],
    ]),
  };
}

module.exports = { createSampleDb };
