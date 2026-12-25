// SAMPLE HTTP layer. Lines marked NEW are the preference integration.
import { SESSION_SECONDS, loadSession, signIn, signOut } from './auth.js';
import { ValidationError, getPreferences, savePreferences, withDefaults } from './preferences.js'; // NEW

const MAX_BODY = 10_000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

// Requiring application/json blocks cross-site HTML form posts.
async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json');
  }
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new HttpError(413, 'Body too large');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

const readToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];

const cookie = (value, maxAge) =>
  `sid=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

export function createApp({ db, log = console }) {
  // NEW: a preference read failure must not block sign-in.
  async function sessionBody(user) {
    try {
      return { user, preferences: await getPreferences(db, user.id), preferencesAvailable: true };
    } catch (err) {
      log.error('Could not load preferences', err.code ?? err.name);
      return { user, preferences: withDefaults(), preferencesAvailable: false };
    }
  }

  async function requireUser(req) {
    const user = await loadSession(db, readToken(req));
    if (!user) throw new HttpError(401, 'Not signed in');
    return user;
  }

  return async function handle(req, res) {
    try {
      const route = `${req.method} ${req.url.split('?')[0]}`;

      if (route === 'POST /api/login') {
        const { email, password } = (await readJson(req)) ?? {};
        if (typeof email !== 'string' || typeof password !== 'string') {
          throw new HttpError(400, 'Email and password are required');
        }
        const result = await signIn(db, email, password);
        if (!result) throw new HttpError(401, 'Invalid email or password');
        return send(res, 200, await sessionBody(result.user), {
          'Set-Cookie': cookie(result.token, SESSION_SECONDS),
        });
      }

      if (route === 'GET /api/session') {
        return send(res, 200, await sessionBody(await requireUser(req)));
      }

      if (route === 'POST /api/logout') {
        await signOut(db, readToken(req));
        return send(res, 204, undefined, { 'Set-Cookie': cookie('', 0) });
      }

      // NEW: "me" routes only. No URL or body field can select another user.
      if (route === 'GET /api/me/preferences') {
        const user = await requireUser(req);
        return send(res, 200, { preferences: await getPreferences(db, user.id) });
      }

      if (route === 'PATCH /api/me/preferences') {
        const user = await requireUser(req);
        const patch = await readJson(req);
        return send(res, 200, { preferences: await savePreferences(db, user.id, patch) });
      }

      throw new HttpError(404, 'Not found');
    } catch (err) {
      if (err instanceof ValidationError) return send(res, 400, { error: err.message });
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      log.error('Request failed', err.code ?? err.name);
      return send(res, 500, { error: 'Internal server error' });
    }
  };
}
