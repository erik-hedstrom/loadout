// PLACEHOLDER FIELDS: theme, locale and emailNotifications are sample
// preferences, not a confirmed list. Change them here and in migration 002.
const FIELDS = {
  theme: { column: 'theme', default: 'system', valid: (v) => ['system', 'light', 'dark'].includes(v) },
  locale: { column: 'locale', default: 'en', valid: (v) => ['en', 'sv'].includes(v) },
  emailNotifications: { column: 'email_notifications', default: true, valid: (v) => typeof v === 'boolean' },
};

const COLUMNS = Object.values(FIELDS).map((f) => f.column).join(', ');

// Defaults live only here. A missing row or a NULL column means "use default".
export function resolvePreferences(row) {
  return Object.fromEntries(
    Object.entries(FIELDS).map(([key, f]) => [key, row?.[f.column] ?? f.default]),
  );
}

// Accepts only known keys with valid values. null resets a key to its default.
export function parsePatch(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { error: 'Expected a JSON object' };
  }
  const entries = Object.entries(body);
  if (entries.length === 0) return { error: 'No preferences given' };
  for (const [key, value] of entries) {
    if (!Object.hasOwn(FIELDS, key)) return { error: 'Unknown preference' };
    if (value !== null && !FIELDS[key].valid(value)) return { error: `Invalid value for ${key}` };
  }
  return { patch: Object.fromEntries(entries) };
}

// Runs work in a transaction where row-level security sees this user.
// The setting is transaction-local, so it cannot leak to the next pool user.
async function withUser(pool, userId, work) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [String(userId)]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch((e) => { broken = e; });
    throw err;
  } finally {
    client.release(broken);
  }
}

export function loadPreferences(pool, userId) {
  return withUser(pool, userId, async (client) => {
    const { rows } = await client.query(
      `SELECT ${COLUMNS} FROM user_preferences WHERE user_id = $1`,
      [userId],
    );
    return resolvePreferences(rows[0]);
  });
}

// Preferences are not essential: a failure here must not block sign-in.
export async function loadPreferencesOrDefaults(pool, userId) {
  try {
    return await loadPreferences(pool, userId);
  } catch (err) {
    console.error('preferences load failed', err.code ?? err.name);
    return resolvePreferences();
  }
}

// patch must come from parsePatch. Column names come from FIELDS, never input.
export function savePreferences(pool, userId, patch) {
  const keys = Object.keys(patch);
  const columns = keys.map((k) => FIELDS[k].column);
  const placeholders = keys.map((_, i) => `$${i + 2}`);
  const updates = columns.map((c) => `${c} = EXCLUDED.${c}`);

  return withUser(pool, userId, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO user_preferences (user_id, ${columns.join(', ')})
       VALUES ($1, ${placeholders.join(', ')})
       ON CONFLICT (user_id) DO UPDATE SET ${updates.join(', ')}, updated_at = now()
       RETURNING ${COLUMNS}`,
      [userId, ...keys.map((k) => patch[k])],
    );
    return resolvePreferences(rows[0]);
  });
}
