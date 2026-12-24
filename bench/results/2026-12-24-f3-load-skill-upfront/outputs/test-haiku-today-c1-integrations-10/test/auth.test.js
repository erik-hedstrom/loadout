'use strict';

// Unit tests for the sign-in logic. They use a fake MSAL client, so no network or Azure tenant is needed.
// Run with: npm test

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { createAuth, AuthError } = require('../src/auth');

const BASE_ENV = {
  MS_CLIENT_ID: '11111111-2222-3333-4444-555555555555',
  MS_CLIENT_SECRET: 'test-secret-not-real',
  SESSION_SECRET: 'x'.repeat(40),
  APP_BASE_URL: 'http://localhost:3000',
};

function makeCfg(overrides = {}) {
  return loadConfig({ ...BASE_ENV, MS_TENANT: 'common', MS_ALLOWED_TENANT_IDS: 'aaaaaaaa-0000-0000-0000-000000000001', ...overrides });
}

function fakeClient({ claims = {}, tokenError } = {}) {
  const calls = { authUrl: null, token: null };
  return {
    calls,
    async getAuthCodeUrl(req) {
      calls.authUrl = req;
      return 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?fake=1';
    },
    async acquireTokenByCode(req) {
      calls.token = req;
      if (tokenError) throw tokenError;
      return { idTokenClaims: claims };
    },
  };
}

function makeAuth(cfgOverrides, clientOpts) {
  const client = fakeClient(clientOpts);
  const auth = createAuth(makeCfg(cfgOverrides), { clientFactory: () => client });
  return { auth, client };
}

// Starts a login and returns the session plus the state and nonce the server would expect back.
async function startLogin(auth) {
  const session = {};
  await auth.beginLogin(session);
  return { session, state: session.pendingAuth.state, nonce: session.pendingAuth.nonce };
}

test('beginLogin sends PKCE, state and nonce and stores them server-side', async () => {
  const { auth, client } = makeAuth();
  const session = {};
  const url = await auth.beginLogin(session);

  assert.match(url, /authorize/);
  assert.equal(client.calls.authUrl.codeChallengeMethod, 'S256');
  assert.ok(client.calls.authUrl.codeChallenge);
  assert.equal(client.calls.authUrl.state, session.pendingAuth.state);
  assert.equal(client.calls.authUrl.nonce, session.pendingAuth.nonce);
  assert.ok(session.pendingAuth.verifier, 'verifier kept server-side');
  assert.equal(client.calls.authUrl.redirectUri, 'http://localhost:3000/auth/callback');
  assert.deepEqual(client.calls.authUrl.scopes, ['openid', 'profile', 'email']);
});

test('successful sign-in returns a minimal identity and sends the matching PKCE verifier', async () => {
  const tid = 'aaaaaaaa-0000-0000-0000-000000000001';
  const { auth, client } = makeAuth();
  const session = {};
  await auth.beginLogin(session);
  const { verifier, state, nonce } = session.pendingAuth;

  // The fake returns the same nonce the server stored, as Microsoft would echo it in the ID token.
  client.acquireTokenByCode = async (req) => {
    client.calls.token = req;
    return { idTokenClaims: { oid: 'oid-1', tid, name: 'Test User', preferred_username: 'test@contoso.example', nonce } };
  };

  const identity = await auth.completeLogin(session, { code: 'abc', state });

  assert.deepEqual(identity, { oid: 'oid-1', tid, name: 'Test User', email: 'test@contoso.example' });
  assert.equal(client.calls.token.codeVerifier, verifier, 'token request carries the PKCE verifier from the session');
  assert.equal(client.calls.token.code, 'abc');
  assert.equal(session.pendingAuth, undefined, 'pending auth is single use');
});

test('user cancellation (access_denied) gives a cancelled error and clears pending state', async () => {
  const { auth } = makeAuth();
  const started = await startLogin(auth);
  await assert.rejects(
    auth.completeLogin(started.session, { error: 'access_denied', error_description: 'AADSTS65004: user declined' }),
    (err) => err instanceof AuthError && err.code === 'cancelled'
  );
  assert.equal(started.session.pendingAuth, undefined);
});

test('other provider errors are reported as provider_error', async () => {
  const { auth } = makeAuth();
  const started = await startLogin(auth);
  await assert.rejects(
    auth.completeLogin(started.session, { error: 'server_error', error_description: 'boom' }),
    (err) => err.code === 'provider_error'
  );
});

test('state mismatch is rejected (possible CSRF or replayed callback)', async () => {
  const { auth } = makeAuth();
  const started = await startLogin(auth);
  await assert.rejects(
    auth.completeLogin(started.session, { code: 'abc', state: 'not-the-state' }),
    (err) => err.code === 'state_mismatch'
  );
});

test('callback with no pending sign-in is rejected as expired', async () => {
  const { auth } = makeAuth();
  await assert.rejects(auth.completeLogin({}, { code: 'abc', state: 'x' }), (err) => err.code === 'expired');
});

test('pending sign-in older than 10 minutes is rejected as expired', async () => {
  const { auth } = makeAuth();
  const started = await startLogin(auth);
  started.session.pendingAuth.createdAt = Date.now() - 11 * 60 * 1000;
  await assert.rejects(
    auth.completeLogin(started.session, { code: 'abc', state: started.state }),
    (err) => err.code === 'expired'
  );
});

test('nonce mismatch in the ID token is rejected', async () => {
  const { auth } = makeAuth({}, { claims: { oid: 'o', tid: 'aaaaaaaa-0000-0000-0000-000000000001', nonce: 'wrong' } });
  const started = await startLogin(auth);
  await assert.rejects(
    auth.completeLogin(started.session, { code: 'abc', state: started.state }),
    (err) => err.code === 'nonce_mismatch'
  );
});

test('token exchange failure is reported as token_error without leaking details to the user', async () => {
  const { auth } = makeAuth({}, { tokenError: Object.assign(new Error('invalid_grant'), { errorCode: 'invalid_grant' }) });
  const started = await startLogin(auth);
  await assert.rejects(
    auth.completeLogin(started.session, { code: 'abc', state: started.state }),
    (err) => err.code === 'token_error' && !err.message.includes('invalid_grant') && err.detail === 'invalid_grant'
  );
});

test('a tenant outside the allowlist is rejected (organization restriction)', async () => {
  const session = {};
  const { auth, client } = makeAuth();
  await auth.beginLogin(session);
  const { state, nonce } = session.pendingAuth;
  // Valid nonce, but a tenant that is not in the allowlist.
  client.acquireTokenByCode = async () => ({
    idTokenClaims: { oid: 'o', tid: 'bbbbbbbb-0000-0000-0000-000000000002', nonce },
  });
  await assert.rejects(
    auth.completeLogin(session, { code: 'abc', state }),
    (err) => err.code === 'tenant_not_allowed'
  );
});

test('config refuses a multi-tenant setup with no allowlist unless explicitly opted in', () => {
  assert.throws(() => loadConfig({ ...BASE_ENV, MS_TENANT: 'common' }), /MS_ALLOWED_TENANT_IDS is empty/);
  assert.doesNotThrow(() => loadConfig({ ...BASE_ENV, MS_TENANT: 'common', MS_ALLOW_ANY_TENANT: 'true' }));
  assert.doesNotThrow(() =>
    loadConfig({ ...BASE_ENV, MS_TENANT: 'aaaaaaaa-0000-0000-0000-000000000001' })
  );
});

test('config requires https APP_BASE_URL in production', () => {
  assert.throws(
    () =>
      loadConfig({
        ...BASE_ENV,
        NODE_ENV: 'production',
        MS_TENANT: 'aaaaaaaa-0000-0000-0000-000000000001',
        APP_BASE_URL: 'http://app.example.com',
      }),
    /https/
  );
});

test('logout URL points at the tenant logout endpoint and returns to the app', () => {
  const { auth } = makeAuth({ MS_TENANT: 'aaaaaaaa-0000-0000-0000-000000000001', MS_ALLOWED_TENANT_IDS: '' });
  const url = new URL(auth.logoutUrl());
  assert.equal(url.origin, 'https://login.microsoftonline.com');
  assert.equal(url.pathname, '/aaaaaaaa-0000-0000-0000-000000000001/oauth2/v2.0/logout');
  assert.equal(url.searchParams.get('post_logout_redirect_uri'), 'http://localhost:3000/');
});
