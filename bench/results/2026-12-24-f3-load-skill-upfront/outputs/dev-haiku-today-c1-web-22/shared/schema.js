// The upload contract. Used by the browser for the preview and by the server,
// which is authoritative. Changing a rule here changes both sides.

export const LIMITS = Object.freeze({
  maxFileBytes: 2 * 1024 * 1024, // 2 MB CSV
  maxRows: 5000, // data rows, excluding the header
});

// Column names are matched case-insensitively after trimming the header cell.
export const COLUMNS = Object.freeze([
  {
    name: 'sku',
    label: 'SKU',
    required: true,
    type: 'text',
    maxLength: 32,
    pattern: /^[A-Za-z0-9-]+$/,
    patternMessage: 'Use only letters, digits and hyphens',
  },
  { name: 'quantity', label: 'Quantity', required: true, type: 'integer', min: 1, max: 10000 },
  { name: 'unit_price', label: 'Unit price', required: true, type: 'money', min: 0, max: 999999.99 },
  { name: 'ship_date', label: 'Ship date', required: false, type: 'date' },
  { name: 'notes', label: 'Notes', required: false, type: 'text', maxLength: 200 },
]);

/** Returns an error message for one value, or null when it is valid. */
export function validateValue(col, raw) {
  const value = raw == null ? '' : String(raw).trim();
  if (value === '') return col.required ? 'Required.' : null;

  switch (col.type) {
    case 'text': {
      if (value.length > col.maxLength) return `Must be at most ${col.maxLength} characters.`;
      if (col.pattern && !col.pattern.test(value)) return `${col.patternMessage}.`;
      return null;
    }
    case 'integer': {
      if (!/^\d+$/.test(value)) return 'Must be a whole number, with no decimals or signs.';
      const n = Number(value);
      if (n < col.min || n > col.max) return `Must be between ${col.min} and ${col.max}.`;
      return null;
    }
    case 'money': {
      if (!/^\d+(\.\d{1,2})?$/.test(value)) {
        return 'Use an amount like 12 or 12.50: up to 2 decimals, no currency symbol.';
      }
      const n = Number(value);
      if (n < col.min || n > col.max) return `Must be between ${col.min} and ${col.max}.`;
      return null;
    }
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      if (!m) return 'Use the date format YYYY-MM-DD.';
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const dt = new Date(Date.UTC(y, mo - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
        return 'Not a real calendar date.';
      }
      return null;
    }
    default:
      throw new Error(`Unknown column type: ${col.type}`);
  }
}

/** Returns { fieldName: message } for every invalid field (empty object when valid). */
export function validateRow(values) {
  const errors = {};
  for (const col of COLUMNS) {
    const message = validateValue(col, values[col.name]);
    if (message) errors[col.name] = message;
  }
  return errors;
}
