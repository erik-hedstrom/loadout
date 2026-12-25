'use strict';

// Reads and validates configuration. Secrets come only from environment variables
// (locally from .env, in production from the host's secret store). Nothing here is sent to the browser.

const TENANT_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT_KEYWORDS = ['common', 'organizations', 'consumers'];

function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';

  const required = (name) => {
    const value = (env[name] || '').trim();
    if (!value) throw new Error(`Missing required environment variable ${name}`);
    return value;
  };

  // Which accounts may sign in:
  //   <tenant GUID>  -> one organization only (single-tenant app)
  //   organizations  -> any work/school account
  //   consumers      -> personal Microsoft accounts only
  //   common         -> work/school AND personal accounts
  const tenant = (env.MS_TENANT || 'common').trim();
  if (!TENANT_GUID.test(tenant) && !TENANT_KEYWORDS.includes(tenant)) {
    throw new Error(`MS_TENANT must be a tenant GUID, "common", "organizations" or "consumers" (got "${tenant}")`);
  }

  // Optional extra restriction for multi-tenant settings: only these tenant IDs may sign in.
  // Personal Microsoft accounts all carry tid 9188040d-6c67-4c5b-b112-36a304b66dad.
  const allowedTenants = (env.MS_ALLOWED_TENANT_IDS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const id of allowedTenants) {
    if (!TENANT_GUID.test(id)) throw new Error(`MS_ALLOWED_TENANT_IDS contains an invalid tenant ID: "${id}"`);
  }

  // Refuse to run a multi-tenant app with no org restriction unless explicitly allowed.
  const multiTenant = !TENANT_GUID.test(tenant);
  if (multiTenant && allowedTenants.length === 0 && env.MS_ALLOW_ANY_TENANT !== 'true') {
    throw new Error(
      'MS_TENANT is multi-tenant but MS_ALLOWED_TENANT_IDS is empty. Set an allowlist, use a single tenant GUID, ' +
        'or set MS_ALLOW_ANY_TENANT=true if any Microsoft account should be able to sign in.'
    );
  }

  let appBaseUrl = (env.APP_BASE_URL || (isProd ? '' : 'http://localhost:3000')).trim().replace(/\/+$/, '');
  if (!appBaseUrl) throw new Error('Missing required environment variable APP_BASE_URL');
  if (isProd && !appBaseUrl.startsWith('https://')) {
    throw new Error('APP_BASE_URL must start with https:// in production');
  }

  const sessionSecret = required('SESSION_SECRET');
  if (isProd && sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters in production');
  }

  return {
    isProd,
    port: Number(env.PORT || 3000),
    appBaseUrl,
    sessionSecret,
    tenant,
    allowedTenants,
    clientId: required('MS_CLIENT_ID'),
    clientSecret: required('MS_CLIENT_SECRET'),
  };
}

module.exports = { loadConfig };
