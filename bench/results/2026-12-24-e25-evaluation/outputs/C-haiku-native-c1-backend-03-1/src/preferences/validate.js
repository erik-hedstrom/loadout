import { PREFERENCE_FIELDS } from './defaults.js';

export class PreferenceValidationError extends Error {
  /**
   * @param {string} message
   * @param {string[]} fields Names of offending fields. Values are never included.
   */
  constructor(message, fields = []) {
    super(message);
    this.name = 'PreferenceValidationError';
    this.fields = fields;
  }
}

export function isValidTimeZone(value) {
  if (typeof value !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const RULES = {
  theme: (v) => ['light', 'dark', 'system'].includes(v),
  locale: (v) =>
    typeof v === 'string' && v.length <= 35 && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v),
  timezone: (v) => typeof v === 'string' && v.length <= 64 && isValidTimeZone(v),
  email_notifications: (v) => typeof v === 'boolean',
};

/**
 * Validates a partial preference update. Rejects anything that is not a
 * known preference field, so callers cannot set user_id, role, etc.
 * @returns {Record<string, unknown>} a shallow copy containing only known fields
 */
export function validatePreferencePatch(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new PreferenceValidationError('Preferences must be an object');
  }
  const keys = Object.keys(patch);

  const unknown = keys.filter((k) => !PREFERENCE_FIELDS.includes(k));
  if (unknown.length > 0) {
    throw new PreferenceValidationError('Unknown preference fields', unknown);
  }

  const invalid = keys.filter((k) => !RULES[k](patch[k]));
  if (invalid.length > 0) {
    throw new PreferenceValidationError('Invalid preference values', invalid);
  }

  return { ...patch };
}
