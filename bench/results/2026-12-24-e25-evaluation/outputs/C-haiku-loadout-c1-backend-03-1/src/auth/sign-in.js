import { getPreferences, defaultPreferences } from '../preferences/store.js';
import { PREFERENCE_REGISTRY } from '../preferences/registry.js';

/**
 * Sign-in flow with preference loading.
 *
 * deps.authenticate(email, password) -> user | null   (existing auth, injected)
 * deps.pool                                            (Postgres pool)
 * deps.logger                                          (optional; defaults to console)
 *
 * Preferences are loaded only after credentials are verified, for that user's id.
 * If the preference read fails, sign-in still succeeds with defaults. This is a
 * deliberate trade-off: a database hiccup should not lock people out.
 */
export async function signIn(deps, email, password) {
  const { authenticate, pool, logger = console, registry = PREFERENCE_REGISTRY } = deps;

  const user = await authenticate(email, password);
  if (!user) return { ok: false, reason: 'invalid_credentials' };

  let preferences;
  try {
    preferences = await getPreferences(pool, user.id, registry);
  } catch (err) {
    logger.error('preferences_load_failed', { userId: user.id, message: err.message });
    preferences = defaultPreferences(registry);
  }

  return {
    ok: true,
    session: {
      // Only fields the client needs. Never password_hash or other internal columns.
      user: { id: user.id, displayName: user.displayName ?? null },
      preferences,
    },
  };
}
