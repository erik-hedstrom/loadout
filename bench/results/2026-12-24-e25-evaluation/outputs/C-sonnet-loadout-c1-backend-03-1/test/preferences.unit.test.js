// No database needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPreferencesOrDefaults, parsePatch, resolvePreferences } from '../src/preferences.js';

const defaults = { theme: 'system', locale: 'en', emailNotifications: true };

test('a user with no row gets the defaults', () => {
  assert.deepEqual(resolvePreferences(undefined), defaults);
});

test('NULL columns use defaults and false is preserved', () => {
  const row = { theme: null, locale: 'sv', email_notifications: false };
  assert.deepEqual(resolvePreferences(row), { theme: 'system', locale: 'sv', emailNotifications: false });
});

test('only preference fields are returned', () => {
  assert.deepEqual(resolvePreferences({ user_id: '7', password_hash: 'x' }), defaults);
});

test('valid patches and resets are accepted', () => {
  assert.deepEqual(parsePatch({ theme: 'dark' }).patch, { theme: 'dark' });
  assert.deepEqual(parsePatch({ theme: null }).patch, { theme: null });
});

test('bad input is rejected', () => {
  const bad = [
    null, [], 'dark', {},
    { userId: 2 }, { user_id: 2 }, { theme: 'dark', userId: 2 },
    { theme: 'neon' }, { emailNotifications: 'false' },
    JSON.parse('{"__proto__": 1}'), { constructor: 1 },
  ];
  for (const body of bad) assert.ok(parsePatch(body).error, JSON.stringify(body));
});

test('a database failure falls back to defaults', async (t) => {
  t.mock.method(console, 'error', () => {});
  const pool = { connect: async () => { throw new Error('down'); } };
  assert.deepEqual(await loadPreferencesOrDefaults(pool, '1'), defaults);
});
