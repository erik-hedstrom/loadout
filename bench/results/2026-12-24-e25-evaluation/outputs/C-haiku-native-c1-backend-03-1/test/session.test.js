import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessionLoader } from '../src/auth/loadSession.js';
import { DEFAULT_PREFERENCES } from '../src/preferences/defaults.js';

// Fake store keyed by user id, so tests can check that each session only gets its own data.
function storeWith(byId, { fail = false } = {}) {
  const requested = [];
  return {
    requested,
    async getForUser(id) {
      requested.push(id);
      if (fail) {
        const err = new Error('connection terminated');
        err.code = '57P01';
        throw err;
      }
      return byId[id] ?? { ...DEFAULT_PREFERENCES };
    },
  };
}

const silentLogger = { errors: [], error(...args) { this.errors.push(args); } };

test('new user (no saved row) gets defaults and a non-degraded session', async () => {
  const loadSession = createSessionLoader({ preferenceStore: storeWith({}), logger: silentLogger });
  const session = await loadSession({ id: 'user-new' });

  assert.deepEqual(session, {
    userId: 'user-new',
    preferences: DEFAULT_PREFERENCES,
    preferencesDegraded: false,
  });
});

test('returning user gets their own saved preferences', async () => {
  const saved = { theme: 'dark', locale: 'sv-SE', timezone: 'Europe/Stockholm', email_notifications: false };
  const store = storeWith({ 'user-a': saved, 'user-b': { ...DEFAULT_PREFERENCES, theme: 'light' } });
  const loadSession = createSessionLoader({ preferenceStore: store, logger: silentLogger });

  const sessionA = await loadSession({ id: 'user-a' });
  const sessionB = await loadSession({ id: 'user-b' });

  assert.deepEqual(sessionA.preferences, saved);
  assert.equal(sessionB.preferences.theme, 'light');
  assert.deepEqual(store.requested, ['user-a', 'user-b']);
});

test('session contains only the user id, preferences, and degraded flag', async () => {
  const loadSession = createSessionLoader({ preferenceStore: storeWith({}), logger: silentLogger });
  const session = await loadSession({
    id: 'user-a',
    email: 'a@example.com',
    passwordHash: 'secret-hash',
    sessionToken: 'tok',
  });

  assert.deepEqual(Object.keys(session).sort(), ['preferences', 'preferencesDegraded', 'userId']);
  assert.equal(JSON.stringify(session).includes('secret-hash'), false);
  assert.equal(JSON.stringify(session).includes('a@example.com'), false);
});

test('store failure does not block sign-in: defaults are used, flag is set, and error is logged without values', async () => {
  const logger = { errors: [], error(...args) { this.errors.push(args); } };
  const loadSession = createSessionLoader({ preferenceStore: storeWith({}, { fail: true }), logger });

  const session = await loadSession({ id: 'user-a' });

  assert.deepEqual(session.preferences, DEFAULT_PREFERENCES);
  assert.equal(session.preferencesDegraded, true);
  assert.equal(logger.errors.length, 1);
  assert.deepEqual(logger.errors[0], ['preferences_load_failed', { userId: 'user-a', code: '57P01' }]);
});

test('loadSession refuses unverified or malformed users', async () => {
  const loadSession = createSessionLoader({ preferenceStore: storeWith({}), logger: silentLogger });
  for (const user of [undefined, null, {}, { id: '' }, { id: 42 }]) {
    await assert.rejects(loadSession(user), TypeError);
  }
});

test('mutating a returned session does not change the shared defaults', async () => {
  const loadSession = createSessionLoader({ preferenceStore: storeWith({}), logger: silentLogger });
  const session = await loadSession({ id: 'user-new' });
  session.preferences.theme = 'dark';
  assert.equal(DEFAULT_PREFERENCES.theme, 'system');
});
