import { DEFAULT_PREFERENCES, PREFERENCE_FIELDS } from './defaults.js';
import { validatePreferencePatch } from './validate.js';

const SELECT_COLUMNS = PREFERENCE_FIELDS.join(', ');

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new TypeError('userId must be a non-empty string');
  }
}

function pick(row) {
  return Object.fromEntries(PREFERENCE_FIELDS.map((f) => [f, row[f]]));
}

/**
 * Preference store bound to a query interface.
 *
 * Every method takes the user id as an explicit argument. The id must come
 * from the verified session, never from request input. Patches cannot carry
 * a user_id: validatePreferencePatch rejects unknown fields.
 *
 * SQL identifiers (column names) are built only from PREFERENCE_FIELDS, after
 * validation. All values are bound as parameters.
 *
 * @param {{ query(text: string, params?: unknown[]): Promise<{ rows: object[] }> }} db
 */
export function createPreferenceStore(db) {
  const store = {
    /** Returns the user's saved preferences, or defaults if none are saved. */
    async getForUser(userId) {
      assertUserId(userId);
      const { rows } = await db.query(
        `SELECT ${SELECT_COLUMNS} FROM user_preferences WHERE user_id = $1`,
        [userId],
      );
      return rows.length > 0 ? pick(rows[0]) : { ...DEFAULT_PREFERENCES };
    },

    /**
     * Saves a partial update and returns the full stored preferences.
     * Creates the row on first save (upsert).
     */
    async updateForUser(userId, patch) {
      assertUserId(userId);
      const changes = validatePreferencePatch(patch);
      const fields = Object.keys(changes);
      if (fields.length === 0) return store.getForUser(userId);

      const columns = ['user_id', ...fields];
      const placeholders = columns.map((_, i) => `$${i + 1}`);
      const values = [userId, ...fields.map((f) => changes[f])];
      const updates = [
        ...fields.map((f) => `${f} = EXCLUDED.${f}`),
        'updated_at = now()',
      ];

      const { rows } = await db.query(
        `INSERT INTO user_preferences (${columns.join(', ')})
         VALUES (${placeholders.join(', ')})
         ON CONFLICT (user_id) DO UPDATE SET ${updates.join(', ')}
         RETURNING ${SELECT_COLUMNS}`,
        values,
      );
      return pick(rows[0]);
    },
  };
  return store;
}
