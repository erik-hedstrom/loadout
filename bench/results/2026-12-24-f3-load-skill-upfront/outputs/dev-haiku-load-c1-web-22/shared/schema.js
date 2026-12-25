// shared/schema.js
// Column contract and validation rules. The browser uses these for the preview
// and live revalidation; the server uses them as the authoritative check.
import { toCsv } from './csv.js';

export const LIMITS = Object.freeze({
  maxFileBytes: 5 * 1024 * 1024,
  maxDataRows: 5000,
});

export const COLUMNS = Object.freeze([
  Object.freeze({ key: 'name', label: 'name', required: true, maxLength: 120 }),
  Object.freeze({ key: 'email', label: 'email', required: true, maxLength: 254 }),
  Object.freeze({ key: 'quantity', label: 'quantity', required: true }),
  Object.freeze({ key: 'start_date', label: 'start_date', required: false }),
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const MAX_FATAL_ITEMS = 50;

function isRealDate(value) {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Returns an error message for one cell, or null when the value is valid.
 * Values are trimmed before checking, matching what is submitted.
 */
export function validateValue(column, rawValue) {
  const value = String(rawValue ?? '').trim();
  if (value === '') {
    return column.required ? 'This value is required.' : null;
  }
  if (CONTROL_RE.test(value)) {
    return 'Remove line breaks and control characters.';
  }
  switch (column.key) {
    case 'name':
      return value.length > column.maxLength ? `Use ${column.maxLength} characters or fewer.` : null;
    case 'email':
      return value.length > column.maxLength || !EMAIL_RE.test(value)
        ? 'Enter a valid email address, such as name@example.com.'
        : null;
    case 'quantity': {
      if (!/^\d+$/.test(value)) return 'Enter a whole number.';
      const quantity = Number(value);
      return quantity >= 1 && quantity <= 1000 ? null : 'Quantity must be from 1 to 1000.';
    }
    case 'start_date':
      return isRealDate(value) ? null : 'Use a real date in YYYY-MM-DD format.';
    default:
      return null;
  }
}

/** Validates one row of canonical values (same order as COLUMNS). */
export function validateRow(values) {
  return COLUMNS.map((column, index) => validateValue(column, values[index]));
}

export function rowHasErrors(row) {
  return row.errors.some(Boolean);
}

/**
 * Builds the preview model from parsed records.
 *
 * Structural problems (parse errors, missing or duplicate required columns,
 * ragged rows, empty files, too many rows) are returned in `fatal` and no rows
 * are produced: the customer must re-export the file. Cell-level problems are
 * attached to each row as `errors` and can be corrected in the browser.
 *
 * @param {{ line: number, fields: string[] }[]} records
 * @param {{ line: number, message: string }[]} parseErrors
 * @returns {{ fatal: { line?: number, message: string }[], ignored: string[],
 *             rows: { number: number, line: number, values: string[], errors: (string|null)[] }[] }}
 */
export function validateRecords(records, parseErrors = []) {
  const fatal = parseErrors.map(({ line, message }) => ({ line, message }));
  const ignored = [];
  const rows = [];
  if (fatal.length > 0) return { fatal, ignored, rows };
  if (records.length === 0) return { fatal: [{ message: 'The file is empty.' }], ignored, rows };

  const [header, ...body] = records;
  const names = header.fields.map((name) => name.trim().toLowerCase());

  const indexes = COLUMNS.map((column) => {
    const positions = [];
    names.forEach((name, i) => {
      if (name === column.key) positions.push(i);
    });
    if (positions.length > 1) {
      fatal.push({ line: header.line, message: `Column "${column.key}" appears ${positions.length} times. Keep one.` });
    } else if (positions.length === 0 && column.required) {
      fatal.push({ line: header.line, message: `Missing required column "${column.key}".` });
    }
    return positions.length > 0 ? positions[0] : -1;
  });

  for (const name of names) {
    if (name && !COLUMNS.some((column) => column.key === name)) ignored.push(name);
  }
  if (fatal.length > 0) return { fatal, ignored, rows };

  if (body.length === 0) {
    return { fatal: [{ line: header.line, message: 'The file has a header row but no data rows.' }], ignored, rows };
  }
  if (body.length > LIMITS.maxDataRows) {
    return {
      fatal: [{ message: `The file has ${body.length.toLocaleString()} data rows. The limit is ${LIMITS.maxDataRows.toLocaleString()}.` }],
      ignored,
      rows,
    };
  }

  for (const record of body) {
    if (fatal.length >= MAX_FATAL_ITEMS) break;
    if (record.fields.length !== header.fields.length) {
      fatal.push({
        line: record.line,
        message: `This row has ${record.fields.length} fields; the header has ${header.fields.length}. Check for missing or extra commas or quotes.`,
      });
    }
  }
  if (fatal.length > 0) return { fatal, ignored, rows };

  body.forEach((record, index) => {
    const values = indexes.map((position) => (position === -1 ? '' : record.fields[position]));
    rows.push({ number: index + 1, line: record.line, values, errors: validateRow(values) });
  });
  return { fatal, ignored, rows };
}

/** Serialises validated rows with the canonical header and trimmed values. */
export function rowsToCsv(rows) {
  const header = COLUMNS.map((column) => column.key);
  const body = rows.map((row) => row.values.map((value) => String(value ?? '').trim()));
  return toCsv([header, ...body]);
}
