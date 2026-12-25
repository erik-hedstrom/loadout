'use strict';

const { ConfidentialClientApplication, CryptoProvider } = require('@azure/msal-node');
const { buildConfig } = require('./config');

const config = buildConfig(process.env);

// Minimum scopes: OpenID Connect identity only. No Microsoft Graph call is made,
// so no Graph permission (such as User.Read) is requested.
const SCOPES = ['openid', 'profile', 'email'];
const FLOW_TTL_MS = 10 * 60 * 1000;

const cryptoProvider = new CryptoProvider();
const msal = new ConfidentialClientApplication({
  auth: {
    clientId: config.clientId,
    authority: `https://login.microsoftonline.com/${config.tenant}`,
    clientSecret: config.clientSecret,
  },
});

// Error codes the UI can show. `reason` is for server logs only.
class AuthError extends Error {
  constructor(code, reason) {
    super(reason);
    this.name = 'AuthError';
    this.code = code; // 'cancelled' | 'expired' | 'tenant_not_allowed' | 'failed'
  }
}

function isTenantAllowed(tid) {
  return typeof tid === 'string' && config.allowedTenantIds.includes(tid.toLowerCase());
}

// Starts sign-in: stores state, nonce and the PKCE verifier in the session and
// returns the Microsoft authorization URL to redirect the browser to.
async function beginSignIn(session) {
  const state = cryptoProvider.createNewGuid();
  const nonce = cryptoProvider.createNewGuid();
  const { verifier, challenge } = await cryptoProvider.generatePkceCodes();

  session.authFlow = { state, nonce, verifier, createdAt: Date.now() };

  return msal.getAuthCodeUrl({
    scopes: SCOPES,
    redirectUri: config.redirectUri,
    state,
    nonce,
    codeChallenge: challenge,
    codeChallengeMethod: 'S256',
    prompt: 'select_account',
  });
}

// Checks the ID token claims against this sign-in attempt and the tenant allow-list.
function identityFromClaims(claims, flow) {
  if (!claims || !claims.oid || claims.nonce !== flow.nonce) {
    throw new AuthError('failed', 'ID token missing oid or nonce mismatch');
  }
  if (!isTenantAllowed(claims.tid)) {
    throw new AuthError('tenant_not_allowed', `tenant ${claims.tid} is not allowed`);
  }
  return {
    oid: claims.oid, // object ID of the user in that tenant; use with tid as the stable key
    tid: claims.tid,
    name: claims.name || '',
    email: claims.preferred_username || claims.email || '',
  };
}

// Handles the callback query. Consumes the stored sign-in attempt (single use).
async function completeSignIn(session, query) {
  const flow = session.authFlow;
  delete session.authFlow;

  if (query.error) {
    if (query.error === 'access_denied') {
      throw new AuthError('cancelled', 'user cancelled or declined');
    }
    throw new AuthError('failed', `provider error: ${query.error} ${query.error_description || ''}`);
  }
  if (!flow) {
    throw new AuthError('expired', 'no sign-in attempt in session');
  }
  if (Date.now() - flow.createdAt > FLOW_TTL_MS) {
    throw new AuthError('expired', 'sign-in attempt too old');
  }
  if (!query.state || query.state !== flow.state) {
    throw new AuthError('failed', 'state mismatch');
  }
  if (!query.code) {
    throw new AuthError('failed', 'callback has no code');
  }

  let result;
  try {
    result = await msal.acquireTokenByCode({
      code: query.code,
      scopes: SCOPES,
      redirectUri: config.redirectUri,
      codeVerifier: flow.verifier,
    });
  } catch (err) {
    throw new AuthError('failed', `token exchange failed: ${err.errorCode || err.name}`);
  }

  return identityFromClaims(result.idTokenClaims, flow);
}

// Clears only this app's session. The user may still be signed in to Microsoft
// in the browser; that is expected.
function signOutUrl() {
  const params = new URLSearchParams({ post_logout_redirect_uri: `${config.baseUrl}/` });
  return `https://login.microsoftonline.com/${config.tenant}/oauth2/v2.0/logout?${params}`;
}

module.exports = {
  AuthError,
  beginSignIn,
  completeSignIn,
  identityFromClaims,
  isTenantAllowed,
  signOutUrl,
};
