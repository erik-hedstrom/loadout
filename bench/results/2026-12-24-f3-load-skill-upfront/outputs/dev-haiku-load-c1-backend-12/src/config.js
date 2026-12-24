// Reads and validates the settings this feature depends on. Fails fast on bad values
// so the service never starts with an unsafe link origin or a weak token secret.

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // policy: 30 minutes

export function loadConfig(env = process.env) {
  const rawOrigin = required(env, 'APP_BASE_URL');

  let url;
  try {
    url = new URL(rawOrigin);
  } catch {
    throw new Error('APP_BASE_URL must be an absolute URL');
  }
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) {
    throw new Error('APP_BASE_URL must use https (http is allowed only for localhost)');
  }
  if (url.username || url.password) {
    throw new Error('APP_BASE_URL must not contain credentials');
  }

  const secret = required(env, 'RESET_TOKEN_SECRET');
  if (Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('RESET_TOKEN_SECRET must be at least 32 bytes');
  }

  return {
    // Only the origin is kept: links are built from this value, never from the Host header.
    appOrigin: url.origin,
    resetTokenSecret: secret,
    resetTokenTtlMs: RESET_TOKEN_TTL_MS,
    mailFrom: required(env, 'MAIL_FROM'),
  };
}

function required(env, name) {
  const value = env[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} is required`);
  }
  return value.trim();
}
