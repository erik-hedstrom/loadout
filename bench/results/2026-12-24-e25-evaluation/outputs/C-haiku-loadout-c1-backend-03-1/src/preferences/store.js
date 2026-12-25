import { PREFERENCE_REGISTRY } from './registry.js';

/**
 * Persistence and retrieval of per-user preferences.
 *
 * Ownership rule: every function takes a userId that the CALLER must take from
 * the verified session, never from request input. Each query runs in a
 * transaction that sets app.current_user_id, so RLS in the database also
 * restricts it to that user's rows.
 */

const KEY_PATTERN = /^[a-z][a-z0-9_.]{0,63}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_VALUE_BYTES = 4096;

export class PreferenceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PreferenceError';
    this.code = code;
  }
}

/** Throws unless userId is a UUID string. Guards against malformed session data. */
export function assertUserId(userId) {
  if (typeof userId !== 'string' || !UUID_PATTERN.test(userId)) {
    throw new PreferenceError('invalid_user_id', 'userId must be a UUID string');
  }
}

/**
 * Runs fn inside a transaction whose RLS context is userId.
 * pool: anything with connect() returning a client with query() and release().
 */
export async function withUserContext(pool, userId, fn) {
  assertUserId(userId);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Defaults for every registered key, as a fresh object. */
export function defaultPreferences(registry = PREFERENCE_REGISTRY) {
  const prefs = {};
  for (const [key, def] of Object.entries(registry)) {
    prefs[key] = structuredClone(def.default);
  }
  return prefs;
}

/**
 * Returns the user's effective preferences: defaults overlaid with saved values.
 * - No saved rows (new user): all defaults.
 * - Saved key no longer in the registry: ignored.
 * - Saved value that fails validation: falls back to that key's default.
 */
export async function getPreferences(pool, userId, registry = PREFERENCE_REGISTRY) {
  const { rows } = await withUserContext(pool, userId, (client) =>
    client.query('SELECT key, value FROM user_preferences WHERE user_id = $1', [userId]),
  );

  const prefs = defaultPreferences(registry);
  for (const row of rows) {
    const def = registry[row.key];
    if (!def) continue;
    try {
      prefs[row.key] = def.parse(row.value);
    } catch {
      // Stored value no longer valid: keep the default.
    }
  }
  return prefs;
}

/**
 * Validates and saves one preference for userId (upsert).
 * Throws PreferenceError before touching the database if the key or value is invalid.
 */
export async function setPreference(pool, userId, key, rawValue, registry = PREFERENCE_REGISTRY) {
  assertUserId(userId);
  const def = Object.hasOwn(registry, key) && KEY_PATTERN.test(key) ? registry[key] : null;
  if (!def) {
    throw new PreferenceError('unknown_preference', `Unknown preference: ${String(key)}`);
  }

  let value;
  try {
    value = def.parse(rawValue);
  } catch (err) {
    throw new PreferenceError('invalid_value', `Invalid value for ${key}: ${err.message}`);
  }

  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > MAX_VALUE_BYTES) {
    throw new PreferenceError('value_too_large', `Value for ${key} exceeds ${MAX_VALUE_BYTES} bytes`);
  }

  await withUserContext(pool, userId, (client) =>
    client.query(
      `INSERT INTO user_preferences (user_id, key, value)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (user_id, key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [userId, key, json],
    ),
  );
}
