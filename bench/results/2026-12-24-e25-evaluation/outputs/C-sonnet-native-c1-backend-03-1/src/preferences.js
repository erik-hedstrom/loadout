// NEW. The one place that defines preferences, their defaults and validation.
// The fields are PLACEHOLDERS taken from the sample client; confirm the real list.
export const SUPPORTED_LOCALES = ['en-US', 'en-GB', 'sv-SE'];

const FIELDS = {
  theme: {
    column: 'theme',
    default: 'system',
    valid: (v) => ['system', 'light', 'dark'].includes(v),
  },
  locale: {
    column: 'locale',
    default: 'en-US',
    valid: (v) => SUPPORTED_LOCALES.includes(v),
  },
  emailNotifications: {
    column: 'email_notifications',
    default: true,
    valid: (v) => typeof v === 'boolean',
  },
  itemsPerPage: {
    column: 'items_per_page',
    default: 25,
    valid: (v) => Number.isInteger(v) && v >= 10 && v <= 100,
  },
};

const COLUMNS = Object.values(FIELDS).map((f) => f.column).join(', ');

export class ValidationError extends Error {}

// Maps a row (or no row) to the API shape. Never exposes user_id or timestamps.
export function withDefaults(row) {
  return Object.fromEntries(
    Object.entries(FIELDS).map(([name, f]) => [name, row?.[f.column] ?? f.default]),
  );
}

// A value of null resets that preference to the default.
export function validatePatch(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new ValidationError('Body must be a JSON object');
  }
  const entries = Object.entries(patch);
  if (entries.length === 0) throw new ValidationError('No preferences supplied');
  return entries.map(([name, value]) => {
    if (!Object.hasOwn(FIELDS, name)) throw new ValidationError(`Unknown preference: ${name}`);
    if (value !== null && !FIELDS[name].valid(value)) {
      throw new ValidationError(`Invalid value for ${name}`);
    }
    return [FIELDS[name].column, value];
  });
}

// userId must come from the authenticated session, never from request input.
export async function getPreferences(db, userId) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM user_preferences WHERE user_id = $1`,
    [userId],
  );
  return withDefaults(rows[0]);
}

// Single-statement upsert: only the supplied columns change.
// Column names come from FIELDS; all values are bound parameters.
export async function savePreferences(db, userId, patch) {
  const changes = validatePatch(patch);
  const names = changes.map(([column]) => column);
  const { rows } = await db.query(
    `INSERT INTO user_preferences (user_id, ${names.join(', ')})
     VALUES ($1, ${names.map((_, i) => `$${i + 2}`).join(', ')})
     ON CONFLICT (user_id) DO UPDATE
       SET ${names.map((n) => `${n} = EXCLUDED.${n}`).join(', ')}, updated_at = now()
     RETURNING ${COLUMNS}`,
    [userId, ...changes.map(([, value]) => value)],
  );
  return withDefaults(rows[0]);
}
