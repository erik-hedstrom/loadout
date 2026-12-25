import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreferenceStore } from '../src/preferences/repository.js';
import { DEFAULT_PREFERENCES } from '../src/preferences/defaults.js';
import { PreferenceValidationError, isValidTimeZone } from '../src/preferences/validate.js';

// Records every query and returns canned rows.
function fakeDb(rows = []) {
  const calls = [];
  return {
    calls,
    async query(text, params) {
      calls.push({ text, params });
      return { rows };
    },
  };
}

const STORED_ROW = {
  theme: 'dark',
  locale: 'sv-SE',
  timezone: 'Europe/Stockholm',
  email_notifications: false,
};

test('new user with no saved row gets defaults', async () => {
  const store = createPreferenceStore(fakeDb([]));
  assert.deepEqual(await store.getForUser('user-a'), DEFAULT_PREFERENCES);
});

test('returning user gets stored values, and the query is bound to their id only', async () => {
  const db = fakeDb([STORED_ROW]);
  const store = createPreferenceStore(db);

  assert.deepEqual(await store.getForUser('user-a'), STORED_ROW);
  assert.equal(db.calls.length, 1);
  assert.deepEqual(db.calls[0].params, ['user-a']);
  assert.match(db.calls[0].text, /WHERE user_id = \$1/);
});

test('returned defaults are a copy, so callers cannot mutate the shared defaults', async () => {
  const store = createPreferenceStore(fakeDb([]));
  const prefs = await store.getForUser('user-a');
  prefs.theme = 'dark';
  assert.equal(DEFAULT_PREFERENCES.theme, 'system');
});

test('getForUser and updateForUser reject a missing or empty user id without querying', async () => {
  const db = fakeDb([]);
  const store = createPreferenceStore(db);
  await assert.rejects(store.getForUser(undefined), TypeError);
  await assert.rejects(store.getForUser(''), TypeError);
  await assert.rejects(store.updateForUser(null, { theme: 'dark' }), TypeError);
  assert.equal(db.calls.length, 0);
});

test('a user_id inside the patch is rejected, so one user cannot write another user row', async () => {
  const db = fakeDb([STORED_ROW]);
  const store = createPreferenceStore(db);

  await assert.rejects(
    store.updateForUser('user-a', { user_id: 'user-b', theme: 'dark' }),
    (err) => err instanceof PreferenceValidationError && err.fields.includes('user_id'),
  );
  assert.equal(db.calls.length, 0);
});

test('update binds values as parameters and uses the authenticated id from the argument', async () => {
  const db = fakeDb([{ ...DEFAULT_PREFERENCES, theme: 'dark' }]);
  const store = createPreferenceStore(db);

  const result = await store.updateForUser('user-a', { theme: 'dark' });

  assert.equal(result.theme, 'dark');
  assert.deepEqual(db.calls[0].params, ['user-a', 'dark']);
  assert.match(db.calls[0].text, /ON CONFLICT \(user_id\) DO UPDATE SET theme = EXCLUDED\.theme, updated_at = now\(\)/);
  assert.doesNotMatch(db.calls[0].text, /dark/);
});

test('empty patch returns current preferences without writing', async () => {
  const db = fakeDb([STORED_ROW]);
  const store = createPreferenceStore(db);
  assert.deepEqual(await store.updateForUser('user-a', {}), STORED_ROW);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].text, /^SELECT/);
});

test('unknown fields are rejected and reported by name only', async () => {
  const db = fakeDb([]);
  const store = createPreferenceStore(db);

  await assert.rejects(
    store.updateForUser('user-a', { role: 'admin', theme: 'dark' }),
    (err) => err.fields.join() === 'role' && !err.message.includes('admin'),
  );
  assert.equal(db.calls.length, 0);
});

test('invalid values are rejected without echoing the value', async () => {
  const bad = [
    { theme: 'neon' },
    { locale: "en'; DROP TABLE users; --" },
    { timezone: 'Mars/Olympus' },
    { email_notifications: 'yes' },
    { theme: undefined },
    { timezone: 'x'.repeat(65) },
  ];
  for (const patch of bad) {
    const db = fakeDb([]);
    const store = createPreferenceStore(db);
    await assert.rejects(
      store.updateForUser('user-a', patch),
      (err) => err instanceof PreferenceValidationError && !err.message.includes('DROP') && err.fields.length === 1,
      `expected rejection for ${JSON.stringify(patch)}`,
    );
    assert.equal(db.calls.length, 0);
  }
});

test('non-object patches are rejected', async () => {
  const store = createPreferenceStore(fakeDb([]));
  for (const patch of [null, 'dark', ['dark'], 42]) {
    await assert.rejects(store.updateForUser('user-a', patch), PreferenceValidationError);
  }
});

test('valid values are accepted', async () => {
  const db = fakeDb([STORED_ROW]);
  const store = createPreferenceStore(db);
  await store.updateForUser('user-a', {
    theme: 'light',
    locale: 'en-GB',
    timezone: 'America/New_York',
    email_notifications: true,
  });
  assert.equal(db.calls.length, 1);
});

test('isValidTimeZone accepts IANA names and rejects others', () => {
  assert.equal(isValidTimeZone('UTC'), true);
  assert.equal(isValidTimeZone('Europe/Stockholm'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
  assert.equal(isValidTimeZone(''), false);
  assert.equal(isValidTimeZone(null), false);
});
