'use strict';

// Microsoft sign-in using the OpenID Connect authorization code flow with PKCE,
// run from the server (confidential client). The client secret never leaves the server.

const msal = require('@azure/msal-node');

// OIDC scopes only. No Microsoft Graph permissions are requested, so no extra consent is needed.
const SCOPES = ['openid', 'profile', 'email'];
const PENDING_TTL_MS = 10 * 60 * 1000; // a sign-in attempt must finish within 10 minutes

// Codes the routes map to user-facing messages. `detail` is for server logs only.
class AuthError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.detail = detail;
  }
}

// `clientFactory` is optional and exists so tests can substitute a fake MSAL client.
function createAuth(cfg, { clientFactory } = {}) {
  const authority = `https://login.microsoftonline.com/${cfg.tenant}`;
  const redirectUri = `${cfg.appBaseUrl}/auth/callback`;
  const postLogoutRedirectUri = `${cfg.appBaseUrl}/`;

  const cca = clientFactory
    ? clientFactory()
    : new msal.ConfidentialClientApplication({
        auth: {
          clientId: cfg.clientId,
          authority,
          clientSecret: cfg.clientSecret,
        },
      });

  const crypto = new msal.CryptoProvider();

  // Step 1: create state, nonce and PKCE values, keep them in the server-side session, return Microsoft's sign-in URL.
  async function beginLogin(session) {
    const { verifier, challenge } = await crypto.generatePkceCodes();
    const state = crypto.createNewGuid();
    const nonce = crypto.createNewGuid();

    session.pendingAuth = { state, nonce, verifier, createdAt: Date.now() };

    return cca.getAuthCodeUrl({
      scopes: SCOPES,
      redirectUri,
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      state,
      nonce,
      prompt: 'select_account',
    });
  }

  // Step 2: handle the redirect back from Microsoft. Returns a minimal identity or throws AuthError.
  async function completeLogin(session, query) {
    const pending = session.pendingAuth;
    delete session.pendingAuth; // single use, whatever the outcome

    // The user closed the window or pressed Cancel on the consent or sign-in screen.
    if (query.error) {
      if (query.error === 'access_denied') {
        throw new AuthError('cancelled', 'Sign-in was cancelled.', query.error_description);
      }
      throw new AuthError(
        'provider_error',
        'Microsoft sign-in failed. Please try again.',
        `${query.error}: ${query.error_description || ''}`
      );
    }

    if (!pending) {
      throw new AuthError('expired', 'Your sign-in session expired. Please try again.', 'no pending auth in session');
    }
    if (Date.now() - pending.createdAt > PENDING_TTL_MS) {
      throw new AuthError('expired', 'Your sign-in session expired. Please try again.', 'pending auth too old');
    }
    if (typeof query.state !== 'string' || query.state !== pending.state) {
      throw new AuthError('state_mismatch', 'Sign-in could not be verified. Please try again.', 'state mismatch');
    }
    if (typeof query.code !== 'string' || query.code === '') {
      throw new AuthError('missing_code', 'Microsoft sign-in failed. Please try again.', 'no code in callback');
    }

    let result;
    try {
      // MSAL validates the ID token signature and standard claims here.
      result = await cca.acquireTokenByCode({
        code: query.code,
        scopes: SCOPES,
        redirectUri,
        codeVerifier: pending.verifier,
      });
    } catch (err) {
      throw new AuthError('token_error', 'Microsoft sign-in failed. Please try again.', err.errorCode || err.message);
    }

    const claims = (result && result.idTokenClaims) || {};

    if (claims.nonce !== pending.nonce) {
      throw new AuthError('nonce_mismatch', 'Sign-in could not be verified. Please try again.', 'nonce mismatch');
    }
    if (!claims.oid || !claims.tid) {
      throw new AuthError('token_error', 'Microsoft sign-in failed. Please try again.', 'ID token missing oid or tid');
    }
    if (cfg.allowedTenants.length > 0 && !cfg.allowedTenants.includes(String(claims.tid).toLowerCase())) {
      throw new AuthError(
        'tenant_not_allowed',
        'Your account is not allowed to use this application.',
        `tid not in allowlist: ${claims.tid}`
      );
    }

    // `oid` + `tid` is the stable Microsoft identity key. Email is display-only and is not used to match accounts.
    return {
      oid: claims.oid,
      tid: claims.tid,
      name: claims.name || '',
      email: claims.preferred_username || claims.email || '',
    };
  }

  // Ends the Microsoft session for this browser. Local session destruction is done by the caller.
  function logoutUrl() {
    const params = new URLSearchParams({ post_logout_redirect_uri: postLogoutRedirectUri });
    return `${authority}/oauth2/v2.0/logout?${params.toString()}`;
  }

  return { redirectUri, beginLogin, completeLogin, logoutUrl };
}

module.exports = { createAuth, AuthError, SCOPES };
