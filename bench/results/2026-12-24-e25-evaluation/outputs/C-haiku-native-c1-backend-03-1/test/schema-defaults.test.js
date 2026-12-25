import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PREFERENCES, PREFERENCE_FIELDS } from '../src/preferences/defaults.js';

const sql = readFileSync(
  new URL('../migrations/001_create_user_preferences.sql', import.meta.url),
  'utf8',
);

// SQL literal for each default, as written in the migration.
const SQL_LITERALS = {
  theme: "'system'",
  locale: "'en-US'",
  timezone: "'UTC'",
  email_notifications: 'true',
};

test('every application preference field has a column in the migration', () => {
  for (const field of PREFERENCE_FIELDS) {
    assert.match(sql, new RegExp(`\\b${field}\\s+\\w+\\s+NOT NULL\\s+DEFAULT`), `missing column ${field}`);
  }
});

test('the migration has no preference column that the application does not know about', () => {
  const columnNames = [...sql.matchAll(/^\s{2}(\w+)\s+(?:text|boolean)\s+NOT NULL/gm)].map((m) => m[1]);
  assert.deepEqual(columnNames.sort(), [...PREFERENCE_FIELDS].sort());
});

for (const field of PREFERENCE_FIELDS) {
  test(`SQL default for ${field} matches DEFAULT_PREFERENCES`, () => {
    const literal = SQL_LITERALS[field];
    assert.ok(literal !== undefined, `add an SQL literal for ${field} to this test`);
    assert.match(
      sql,
      new RegExp(`\\b${field}\\s+\\w+\\s+NOT NULL\\s+DEFAULT\\s+${literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    );
    const jsLiteral = typeof DEFAULT_PREFERENCES[field] === 'string'
      ? `'${DEFAULT_PREFERENCES[field]}'`
      : String(DEFAULT_PREFERENCES[field]);
    assert.equal(literal, jsLiteral);
  });
}
