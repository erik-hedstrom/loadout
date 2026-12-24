'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Test environment must be set before src/auth.js is loaded (it reads env at import time).
const TENANT = '22222222-2222-2222-2222-222222222222';
const OTHER_TENANT = '33333333-3333-3333-3333-333333333333';
Object.assign(process.env, {
  NODE_ENV: 'development',
  APP_BASE_URL: 'http://localhost:3000',
  MS_CLIENT_ID: '11111111-1111-1111-1111-111111111111',
  MS_CLIENT_SECRET: 'test-secret-not-real',
  MS_TENANT: TENANT,
  MS_ALLOWED_TENANT_IDS: '',
  SESSION_SECRET: 'x'.repeat(40),
});

const { buildConfig } = require('../src/config');
const auth = require('../src/auth');
const { AuthError, completeSignIn, identityFromClaims, isTenantAllowed, signOutUrl } = auth;

const baseEnv = {
  APP_BASE_URL: 'http://localhost:3000',
  MS_CLIENT_ID: '11111111-1111-1111-1111-111111111111',
  MS_CLIENT_SECRET: 'secret',
  SESSION_SECRET: 'x'.repeat(40),
};

function freshSession(overrides = {}) {
  return {
    authFlow: { state: 'state-1', nonce: 'nonce-1', verifier: 'verifier-1', createdAt: Date.now(), ...overrides },
  };
}

// ---- config ----------------------------------------------------------------

test('single-tenant GUID defaults the allow-list to that tenant', () => {
  const cfg = buildConfig({ ...baseEnv, MS_TENANT: TENANT });
  assert.deepEqual([...cfg.allowedTenantIds], [TENANT]);
  assert.equal(cfg.redirectUri, 'http://localhost:3000/auth/callback');
});

test('shared authority without an allow-list refuses to start (fail closed)', () => {
  for (const tenant of ['common', 'organizations', 'consumers']) {
    assert.throws(
      () => buildConfig({ ...baseEnv, MS_TENANT: tenant, MS_ALLOWED_TENANT_IDS: '' }),
      /MS_ALLOWED_TENANT_IDS must be set/
    );
  }
});

test('shared authority with an explicit allow-list is accepted', () => {
  const cfg = buildConfig({ ...baseEnv, MS_TENANT: 'organizations', MS_ALLOWED_TENANT_IDS: `${TENANT}, ${OTHER_TENANT}` });
  assert.deepEqual([...cfg.allowedTenantIds], [TENANT, OTHER_TENANT]);
});

test('production requires https base URL and a long session secret', () => {
  assert.throws(
    () => buildConfig({ ...baseEnv, NODE_ENV: 'production', APP_BASE_URL: 'http://app.example.com', MS_TENANT: TENANT }),
    /https/
  );
  assert.throws(
    () => buildConfig({ ...baseEnv, NODE_ENV: 'production', APP_BASE_URL: 'https://app.example.com', MS_TENANT: TENANT, SESSION_SECRET: 'short' }),
    /32 characters/
  );
});

test('missing or invalid tenant setting is rejected', () => {
  assert.throws(() => buildConfig({ ...baseEnv }), /MS_TENANT/);
  assert.throws(() => buildConfig({ ...baseEnv, MS_TENANT: 'contoso.onmicrosoft.com' }), /MS_TENANT must be/);
});

// ---- tenant restriction and claims -----------------------------------------

test('isTenantAllowed accepts only listed tenants, case-insensitively', () => {
  assert.equal(isTenantAllowed(TENANT), true);
  assert.equal(isTenantAllowed(TENANT.toUpperCase()), true);
  assert.equal(isTenantAllowed(OTHER_TENANT), false);
  assert.equal(isTenantAllowed(undefined), false);
  assert.equal(isTenantAllowed(null), false);
});

test('identityFromClaims maps a valid token for an allowed tenant', () => {
  const flow = { nonce: 'nonce-1' };
  const identity = identityFromClaims(
    { oid: 'user-oid', tid: TENANT, nonce: 'nonce-1', name: 'Sample User', preferred_username: 'sample@contoso.example' },
    flow
  );
  assert.deepEqual(identity, { oid: 'user-oid', tid: TENANT, name: 'Sample User', email: 'sample@contoso.example' });
});

test('identityFromClaims rejects a token from a tenant outside the allow-list', () => {
  assert.throws(
    () => identityFromClaims({ oid: 'u', tid: OTHER_TENANT, nonce: 'nonce-1' }, { nonce: 'nonce-1' }),
    (err) => err instanceof AuthError && err.code === 'tenant_not_allowed'
  );
});

test('identityFromClaims rejects a nonce mismatch and a missing oid', () => {
  assert.throws(
    () => identityFromClaims({ oid: 'u', tid: TENANT, nonce: 'other' }, { nonce: 'nonce-1' }),
    (err) => err instanceof AuthError && err.code === 'failed'
  );
  assert.throws(
    () => identityFromClaims({ tid: TENANT, nonce: 'nonce-1' }, { nonce: 'nonce-1' }),
    (err) => err instanceof AuthError && err.code === 'failed'
  );
});

// ---- callback handling (paths that do not contact Microsoft) ----------------

test('user cancellation (access_denied) maps to cancelled and clears the attempt', async () => {
  const session = freshSession();
  await assert.rejects(
    completeSignIn(session, { error: 'access_denied', error_description: 'AADSTS65004: declined' }),
    (err) => err instanceof AuthError && err.code === 'cancelled'
  );
  assert.equal(session.authFlow, undefined);
});

test('other provider errors map to failed', async () => {
  const session = freshSession();
  await assert.rejects(
    completeSignIn(session, { error: 'server_error', error_description: 'temporary' }),
    (err) => err instanceof AuthError && err.code === 'failed'
  );
});

test('callback without a stored sign-in attempt is expired', async () => {
  await assert.rejects(
    completeSignIn({}, { code: 'abc', state: 'state-1' }),
    (err) => err instanceof AuthError && err.code === 'expired'
  );
});

test('an attempt older than 10 minutes is expired', async () => {
  const session = freshSession({ createdAt: Date.now() - 11 * 60 * 1000 });
  await assert.rejects(
    completeSignIn(session, { code: 'abc', state: 'state-1' }),
    (err) => err instanceof AuthError && err.code === 'expired'
  );
});

test('a state mismatch is rejected before any token request', async () => {
  const session = freshSession();
  await assert.rejects(
    completeSignIn(session, { code: 'abc', state: 'forged' }),
    (err) => err instanceof AuthError && err.code === 'failed' && /state mismatch/.test(err.message)
  );
  assert.equal(session.authFlow, undefined);
});

test('a callback with no code is rejected', async () => {
  await assert.rejects(
    completeSignIn(freshSession(), { state: 'state-1' }),
    (err) => err instanceof AuthError && err.code === 'failed'
  );
});

// ---- logout ----------------------------------------------------------------

test('sign-out URL targets the tenant logout endpoint with the app home as post-logout URI', () => {
  const url = new URL(signOutUrl());
  assert.equal(url.origin, 'https://login.microsoftonline.com');
  assert.equal(url.pathname, `/${TENANT}/oauth2/v2.0/logout`);
  assert.equal(url.searchParams.get('post_logout_redirect_uri'), 'http://localhost:3000/');
});
