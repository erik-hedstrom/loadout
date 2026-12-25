// Single source of truth for preference defaults in application code.
// The SQL DEFAULTs in migrations/001_create_user_preferences.sql must match.
// test/schema-defaults.test.js enforces this.

export const DEFAULT_PREFERENCES = Object.freeze({
  theme: 'system',
  locale: 'en-US',
  timezone: 'UTC',
  email_notifications: true,
});

// Whitelist of columns that may ever appear in SQL. Derived from the defaults.
export const PREFERENCE_FIELDS = Object.freeze(Object.keys(DEFAULT_PREFERENCES));
