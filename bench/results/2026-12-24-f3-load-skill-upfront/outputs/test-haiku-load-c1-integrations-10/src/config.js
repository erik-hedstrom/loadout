'use strict';

// Reads and validates configuration. Secrets come only from environment
// variables (or your host's secret store) and are never sent to the browser.

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHARED_TENANTS = ['common', 'organizations', 'consumers'];

function buildConfig(env) {
  const get = (name) => (env[name] || '').trim();
  const need = (name) => {
    const value = get(name);
    if (!value) {
      throw new Error(`Missing required environment variable ${name}. See .env.example.`);
    }
    return value;
  };

  const nodeEnv = get('NODE_ENV') || 'development';
  const isProduction = nodeEnv === 'production';

  const baseUrl = need('APP_BASE_URL').replace(/\/+$/, '');
  if (isProduction && !baseUrl.startsWith('https://')) {
    throw new Error('APP_BASE_URL must use https:// in production.');
  }

  // MS_TENANT: a tenant GUID (single organization, recommended), or one of the
  // shared authorities: organizations (work/school), consumers (personal), common (both).
  const tenant = need('MS_TENANT').toLowerCase();
  if (!GUID.test(tenant) && !SHARED_TENANTS.includes(tenant)) {
    throw new Error('MS_TENANT must be a tenant GUID, "organizations", "consumers", or "common".');
  }

  // Organization restriction. Fail closed: a shared authority needs an explicit allow-list.
  const explicitAllowList = get('MS_ALLOWED_TENANT_IDS')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  let allowedTenantIds;
  if (explicitAllowList.length > 0) {
    allowedTenantIds = explicitAllowList;
  } else if (GUID.test(tenant)) {
    allowedTenantIds = [tenant];
  } else {
    throw new Error(
      'MS_ALLOWED_TENANT_IDS must be set when MS_TENANT is organizations, consumers, or common. ' +
        'Refusing to start without an organization restriction.'
    );
  }

  const sessionSecret = need('SESSION_SECRET');
  if (isProduction && sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters in production.');
  }

  return Object.freeze({
    isProduction,
    port: Number(get('PORT') || 3000),
    baseUrl,
    redirectUri: `${baseUrl}/auth/callback`,
    clientId: need('MS_CLIENT_ID'),
    clientSecret: need('MS_CLIENT_SECRET'),
    tenant,
    allowedTenantIds: Object.freeze(allowedTenantIds),
    sessionSecret,
  });
}

module.exports = { buildConfig };
