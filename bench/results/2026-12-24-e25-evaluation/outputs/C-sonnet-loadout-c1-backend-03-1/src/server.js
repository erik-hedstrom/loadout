// SAMPLE "existing" HTTP layer. Lines marked [prefs] were added for this change.
import { loadSession, SESSION_SECONDS, signIn, signOut } from './auth.js';
import { loadPreferencesOrDefaults, parsePatch, savePreferences } from './preferences.js'; // [prefs]

const MAX_BODY_BYTES = 4096;

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  // Requiring JSON blocks cross-site HTML form posts (with SameSite=Lax).
  if (!req.headers['content-type']?.startsWith('application/json')) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

const sessionToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];
const cookie = (value, maxAge) =>
  `sid=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

export function createApp(pool) {
  return async (req, res) => {
    try {
      const route = `${req.method} ${req.url}`;

      if (route === 'POST /auth/sign-in') {
        const body = await readJson(req);
        if (typeof body?.email !== 'string' || typeof body?.password !== 'string') {
          return send(res, 400, { error: 'Invalid request' });
        }
        const result = await signIn(pool, body.email, body.password);
        if (!result) return send(res, 401, { error: 'Invalid email or password' });
        const preferences = await loadPreferencesOrDefaults(pool, result.user.id); // [prefs]
        return send(res, 200, { user: result.user, preferences }, {
          'Set-Cookie': cookie(result.token, SESSION_SECONDS),
        });
      }

      if (route === 'POST /auth/sign-out') {
        await signOut(pool, sessionToken(req));
        return send(res, 200, {}, { 'Set-Cookie': cookie('', 0) });
      }

      if (route === 'GET /auth/session') {
        const user = await loadSession(pool, sessionToken(req));
        if (!user) return send(res, 401, { error: 'Not signed in' });
        const preferences = await loadPreferencesOrDefaults(pool, user.id); // [prefs]
        return send(res, 200, { user, preferences });
      }

      // [prefs] No user id in the path or body: it always comes from the session.
      if (route === 'PATCH /me/preferences') {
        const user = await loadSession(pool, sessionToken(req));
        if (!user) return send(res, 401, { error: 'Not signed in' });
        const { patch, error } = parsePatch(await readJson(req));
        if (error) return send(res, 400, { error });
        return send(res, 200, { preferences: await savePreferences(pool, user.id, patch) });
      }

      return send(res, 404, { error: 'Not found' });
    } catch (err) {
      console.error('request failed', err.code ?? err.name);
      return send(res, 500, { error: 'Internal error' });
    }
  };
}
