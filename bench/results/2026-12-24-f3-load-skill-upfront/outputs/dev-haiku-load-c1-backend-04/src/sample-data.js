'use strict';

// Sample accounts used by the repro script and the tests.
// Column names match a typical users table (snake_case).
const { hashPassword } = require('./password');

const SAMPLE_PASSWORD = 'correct horse battery staple';

function sampleRows() {
  const hash = hashPassword(SAMPLE_PASSWORD);
  return [
    { id: 1, email: 'alice@example.test', password_hash: hash, email_verified: true },
    { id: 2, email: 'bob@example.test', password_hash: hash, email_verified: false },
  ];
}

module.exports = { sampleRows, SAMPLE_PASSWORD };
