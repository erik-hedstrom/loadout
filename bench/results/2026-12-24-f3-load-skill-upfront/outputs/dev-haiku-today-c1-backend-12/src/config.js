export const RESET_TTL_MS = 30 * 60 * 1000;

// Reads required settings from the environment and fails fast on bad values.
export function loadConfig(env = process.env) {
  const raw = env.APP_PUBLIC_URL;
  if (!raw) throw new Error('APP_PUBLIC_URL is required');

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('APP_PUBLIC_URL is not a valid URL');
  }

  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && isLocal))) {
    throw new Error('APP_PUBLIC_URL must use https (http is allowed only for localhost)');
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error('APP_PUBLIC_URL must not contain a query, fragment, or credentials');
  }

  if (!env.MAIL_FROM) throw new Error('MAIL_FROM is required');

  return {
    // Reset links are built only from this value, never from the request Host header.
    appBaseUrl: url.href.replace(/\/$/, ''),
    mailFrom: env.MAIL_FROM,
  };
}

export function buildResetUrl(appBaseUrl, token) {
  return `${appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
}
