/**
 * Preference registry: the only list of preference keys the app accepts.
 *
 * Each entry:
 *   default: value used when the user has no saved row (must already be valid)
 *   parse(input): returns the validated value, or throws if invalid
 *
 * PENDING: the preference fields have not been defined yet. Add entries here
 * once the list is confirmed. Until then, no keys are accepted and every user
 * gets an empty preferences object.
 */
export const PREFERENCE_REGISTRY = Object.freeze({});
