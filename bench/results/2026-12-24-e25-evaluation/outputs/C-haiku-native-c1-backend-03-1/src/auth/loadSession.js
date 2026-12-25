import { DEFAULT_PREFERENCES } from '../preferences/defaults.js';

/**
 * Builds the function that runs after sign-in or when a session token is verified.
 *
 * The returned session contains only the user id and the four preference
 * fields. It does not include password hashes, tokens, email, or any other
 * user columns.
 *
 * If the preference store fails, sign-in still succeeds with defaults and
 * `preferencesDegraded` is set. The error is logged without preference values.
 *
 * @param {{ preferenceStore: { getForUser(id: string): Promise<object> }, logger?: { error: Function } }} deps
 */
export function createSessionLoader({ preferenceStore, logger = console }) {
  return async function loadSession(verifiedUser) {
    if (!verifiedUser || typeof verifiedUser.id !== 'string' || verifiedUser.id === '') {
      throw new TypeError('loadSession requires a verified user with a string id');
    }

    let preferences;
    let preferencesDegraded = false;
    try {
      preferences = await preferenceStore.getForUser(verifiedUser.id);
    } catch (err) {
      logger.error('preferences_load_failed', { userId: verifiedUser.id, code: err?.code });
      preferences = { ...DEFAULT_PREFERENCES };
      preferencesDegraded = true;
    }

    return {
      userId: verifiedUser.id,
      preferences,
      preferencesDegraded,
    };
  };
}
