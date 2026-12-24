/**
 * Validates APP_BASE_URL. Reset links are built only from this origin, never
 * from the request's Host header, so an attacker cannot make a link point
 * elsewhere.
 */
export function parseAppBaseUrl(value, { production }) {
  if (!value) throw new Error('APP_BASE_URL is required, e.g. https://app.example.com');
  const url = new URL(value); // throws on malformed input
  const localDev = !production && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localDev)) {
    throw new Error('APP_BASE_URL must use https (http is allowed only for localhost outside production)');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('APP_BASE_URL must not contain credentials, a query, or a fragment');
  }
  if (url.pathname !== '/') {
    throw new Error('APP_BASE_URL must be an origin with no path');
  }
  return url.origin;
}

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  if (!env.EMAIL_FROM) throw new Error('EMAIL_FROM is required');
  return {
    production,
    appBaseUrl: parseAppBaseUrl(env.APP_BASE_URL, { production }),
    emailFrom: env.EMAIL_FROM,
    databasePath: env.DATABASE_PATH ?? './data/app.sqlite',
    port: Number(env.PORT ?? 3000),
    // Only set true when a proxy you control overwrites X-Forwarded-For.
    trustProxy: env.TRUST_PROXY === 'true',
  };
}
