import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  getPreferences,
  setPreference,
  defaultPreferences,
  PreferenceError,
} from '../src/preferences/store.js';
import { signIn } from '../src/auth/sign-in.js';

// Test-only registry. These are fixtures, not product preference fields.
const TEST_REGISTRY = {
  'test.flag': {
    default: false,
    parse(v) {
      if (typeof v !== 'boolean') throw new Error('expected boolean');
      return v;
    },
  },
  'test.mode': {
    default: 'a',
    parse(v) {
      if (v !== 'a' && v !== 'b') throw new Error('expected a or b');
      return v;
    },
  },
};

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

/** Fake pool: records every query, and answers SELECTs from rowsByUser. */
function fakePool(rowsByUser = {}) {
  const calls = [];
  const client = {
    async query(text, params = []) {
      calls.push({ text, params });
      if (text.startsWith('SELECT key, value')) {
        return { rows: rowsByUser[params[0]] ?? [] };
      }
      return { rows: [] };
    },
    release() {},
  };
  return { calls, async connect() { return client; } };
}

test('new user with no saved rows gets defaults', async () => {
  const pool = fakePool();
  const prefs = await getPreferences(pool, USER_A, TEST_REGISTRY);
  assert.deepEqual(prefs, { 'test.flag': false, 'test.mode': 'a' });
});

test('returning user gets saved values over defaults', async () => {
  const pool = fakePool({
    [USER_A]: [{ key: 'test.flag', value: true }],
  });
  const prefs = await getPreferences(pool, USER_A, TEST_REGISTRY);
  assert.deepEqual(prefs, { 'test.flag': true, 'test.mode': 'a' });
});

test('stale keys are ignored and invalid stored values fall back to default', async () => {
  const pool = fakePool({
    [USER_A]: [
      { key: 'removed.key', value: 'x' },
      { key: 'test.mode', value: 'zzz' },
    ],
  });
  const prefs = await getPreferences(pool, USER_A, TEST_REGISTRY);
  assert.deepEqual(prefs, { 'test.flag': false, 'test.mode': 'a' });
  assert.equal('removed.key' in prefs, false);
});

test('defaults are fresh copies, so callers cannot mutate the registry', () => {
  const a = defaultPreferences(TEST_REGISTRY);
  a['test.flag'] = true;
  assert.equal(defaultPreferences(TEST_REGISTRY)['test.flag'], false);
});

test('reads run under the requested user RLS context and only that user id', async () => {
  const pool = fakePool({ [USER_B]: [{ key: 'test.flag', value: true }] });
  const prefs = await getPreferences(pool, USER_A, TEST_REGISTRY);

  // A must not see B's saved value.
  assert.equal(prefs['test.flag'], false);

  const ctx = pool.calls.find((c) => c.text.includes('set_config'));
  assert.deepEqual(ctx.params, [USER_A]);
  const select = pool.calls.find((c) => c.text.startsWith('SELECT key, value'));
  assert.deepEqual(select.params, [USER_A]);
});

test('setPreference writes only for the given user and inside a transaction', async () => {
  const pool = fakePool();
  await setPreference(pool, USER_A, 'test.flag', true, TEST_REGISTRY);

  const texts = pool.calls.map((c) => c.text);
  assert.equal(texts[0], 'BEGIN');
  assert.ok(texts.includes('COMMIT'));
  const insert = pool.calls.find((c) => c.text.startsWith('INSERT INTO user_preferences'));
  assert.deepEqual(insert.params, [USER_A, 'test.flag', 'true']);
});

test('setPreference rejects unknown keys without touching the database', async () => {
  const pool = fakePool();
  await assert.rejects(
    () => setPreference(pool, USER_A, 'not.registered', true, TEST_REGISTRY),
    (err) => err instanceof PreferenceError && err.code === 'unknown_preference',
  );
  assert.equal(pool.calls.length, 0);
});

test('setPreference rejects prototype keys and malformed key names', async () => {
  const pool = fakePool();
  for (const key of ['__proto__', 'constructor', 'Test.Flag', 'a b']) {
    await assert.rejects(
      () => setPreference(pool, USER_A, key, true, TEST_REGISTRY),
      (err) => err.code === 'unknown_preference',
    );
  }
  assert.equal(pool.calls.length, 0);
});

test('setPreference rejects invalid values without touching the database', async () => {
  const pool = fakePool();
  await assert.rejects(
    () => setPreference(pool, USER_A, 'test.flag', 'yes', TEST_REGISTRY),
    (err) => err.code === 'invalid_value',
  );
  assert.equal(pool.calls.length, 0);
});

test('malformed user ids are rejected before any query', async () => {
  const pool = fakePool();
  for (const bad of [undefined, '', "x'; DROP TABLE users;--", 42, '1-2-3']) {
    await assert.rejects(() => getPreferences(pool, bad, TEST_REGISTRY), /userId/);
    await assert.rejects(
      () => setPreference(pool, bad, 'test.flag', true, TEST_REGISTRY),
      /userId/,
    );
  }
  assert.equal(pool.calls.length, 0);
});

test('sign-in for a new user returns defaults and no internal fields', async () => {
  const pool = fakePool();
  const authenticate = async () => ({
    id: USER_A,
    displayName: 'Ada',
    email: 'ada@example.test',
    passwordHash: 'sekret-hash',
  });
  const result = await signIn(
    { authenticate, pool, registry: TEST_REGISTRY, logger: { error() {} } },
    'ada@example.test',
    'pw',
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.session.user, { id: USER_A, displayName: 'Ada' });
  assert.equal(JSON.stringify(result.session).includes('sekret-hash'), false);
  assert.equal(JSON.stringify(result.session).includes('ada@example.test'), false);
});

test('sign-in still succeeds with defaults when the preference read fails', async () => {
  const failingPool = {
    async connect() {
      throw new Error('connection refused');
    },
  };
  const logged = [];
  const result = await signIn(
    {
      authenticate: async () => ({ id: USER_A, displayName: null }),
      pool: failingPool,
      logger: { error: (...args) => logged.push(args) },
    },
    'a@example.test',
    'pw',
  );
  assert.equal(result.ok, true);
  assert.equal(logged.length, 1);
});

test('failed authentication does not touch preferences', async () => {
  const pool = fakePool();
  const result = await signIn(
    { authenticate: async () => null, pool, logger: { error() {} } },
    'nobody@example.test',
    'wrong',
  );
  assert.deepEqual(result, { ok: false, reason: 'invalid_credentials' });
  assert.equal(pool.calls.length, 0);
});
