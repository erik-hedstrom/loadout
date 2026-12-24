// The CSV contract. Used by the browser (preview, edit, revalidate) and by the server
// (final check before anything is stored). Keep this file free of Node-only APIs.
//
// Submission rule: every row must be valid. A file is accepted for submission only when
// all rows pass. Server results are authoritative; the browser check is a convenience.
import { parseCsv } from './csv.js';

export const LIMITS = Object.freeze({
  maxFileBytes: 5 * 1024 * 1024, // upload size checked in the browser before parsing
  maxRows: 5000, // data rows, excluding the header
  maxBodyBytes: 8 * 1024 * 1024, // JSON body accepted by the server
});

// Column order here is the display order. `key` is the canonical name used on the wire.
// Header matching ignores case, surrounding spaces, spaces and hyphens: "Unit Price" -> unit_price.
export const COLUMNS = Object.freeze([
  {
    key: 'sku',
    label: 'SKU',
    type: 'string',
    required: true,
    maxLength: 40,
    pattern: /^[A-Za-z0-9][A-Za-z0-9-]*$/,
    patternMessage: 'Use letters, digits and hyphens only, starting with a letter or digit.',
  },
  { key: 'quantity', label: 'Quantity', type: 'integer', required: true, min: 1, max: 10000 },
  { key: 'unit_price', label: 'Unit price', type: 'decimal', required: true, min: 0, max: 1000000, maxDecimals: 2 },
  { key: 'ship_date', label: 'Ship date', type: 'date', required: false },
  { key: 'notes', label: 'Notes', type: 'string', required: false, maxLength: 500 },
]);

const COLUMN_BY_KEY = new Map(COLUMNS.map((column) => [column.key, column]));
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const INTEGER = /^\d+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class PayloadError extends Error {}

export function normalizeHeader(name) {
  return String(name).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

// Returns the position of each known column, plus file-level problems and ignored headers.
export function mapHeader(headerFields) {
  const index = {};
  const problems = [];
  const ignored = [];
  headerFields.forEach((raw, position) => {
    const key = normalizeHeader(raw);
    if (key === '') {
      ignored.push(`column ${position + 1} (blank)`);
      return;
    }
    const column = COLUMN_BY_KEY.get(key);
    if (!column) {
      ignored.push(raw.trim());
      return;
    }
    if (index[key] !== undefined) {
      problems.push(`Column "${column.label}" appears more than once.`);
      return;
    }
    index[key] = position;
  });
  for (const column of COLUMNS) {
    if (column.required && index[column.key] === undefined) {
      problems.push(`Missing required column: ${column.label}.`);
    }
  }
  return { index, problems, ignored };
}

// `value` must already be trimmed. Returns an error message, or null when valid.
export function validateValue(column, value) {
  if (value === '') return column.required ? 'Required. Enter a value.' : null;

  switch (column.type) {
    case 'string': {
      if (CONTROL_CHARS.test(value)) return 'Remove line breaks and control characters.';
      if (value.length > column.maxLength) {
        return `Use ${column.maxLength} characters or fewer (currently ${value.length}).`;
      }
      if (column.pattern && !column.pattern.test(value)) return column.patternMessage;
      return null;
    }
    case 'integer': {
      if (!INTEGER.test(value)) return 'Enter a whole number, such as 12. Do not use commas or spaces.';
      const number = Number(value);
      if (number < column.min || number > column.max) {
        return `Enter a number from ${column.min} to ${column.max}.`;
      }
      return null;
    }
    case 'decimal': {
      const pattern = new RegExp(`^\\d+(\\.\\d{1,${column.maxDecimals}})?$`);
      if (!pattern.test(value)) {
        return `Enter an amount with up to ${column.maxDecimals} decimal places, such as 12.50. Do not add a currency symbol.`;
      }
      const number = Number(value);
      if (number < column.min || number > column.max) {
        return `Enter an amount from ${column.min} to ${column.max}.`;
      }
      return null;
    }
    case 'date': {
      if (!DATE.test(value)) return 'Enter a date as YYYY-MM-DD, such as 2027-01-15.';
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(0);
      date.setUTCFullYear(year, month - 1, day); // setUTCFullYear avoids the 1900 mapping for years < 100
      if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return 'This is not a real calendar date.';
      }
      return null;
    }
    default:
      throw new Error(`Unknown column type: ${column.type}`);
  }
}

const asText = (value) => (value === undefined || value === null ? '' : String(value).trim());

// Returns { key: message } for each invalid column. Empty object means the row is valid.
export function validateValues(values) {
  const errors = {};
  for (const column of COLUMNS) {
    const message = validateValue(column, asText(values[column.key]));
    if (message) errors[column.key] = message;
  }
  return errors;
}

export function normalizeRowValues(values) {
  const normalized = {};
  for (const column of COLUMNS) normalized[column.key] = asText(values[column.key]);
  return normalized;
}

// Parses CSV text and validates it. Used by the browser before the preview is shown.
// Returns:
//   fileProblems: messages that stop the preview (fatal parse error, missing columns, row limits)
//   ignored:      headers that are not in the contract (shown as a note, not submitted)
//   rows:         [{ line, values, cellErrors, problems, blocker, serverErrors }]
//                 blocker is set for rows with the wrong number of values; they cannot be edited here.
export function analyzeCsv(text) {
  const { records, fatal } = parseCsv(text);
  if (fatal) return { fileProblems: [fatal.message], ignored: [], rows: [] };
  if (records.length === 0) return { fileProblems: ['The file is empty.'], ignored: [], rows: [] };

  const [header, ...body] = records;
  const { index, problems, ignored } = mapHeader(header.fields);
  const fileProblems = [...problems];
  if (fileProblems.length === 0) {
    if (body.length === 0) fileProblems.push('The file has a header row but no data rows.');
    else if (body.length > LIMITS.maxRows) {
      fileProblems.push(`The file has ${body.length} data rows. The limit is ${LIMITS.maxRows}.`);
    }
  }
  if (fileProblems.length > 0) return { fileProblems, ignored, rows: [] };

  const expected = header.fields.length;
  const rows = body.map((record) => {
    const values = {};
    for (const column of COLUMNS) {
      const position = index[column.key];
      values[column.key] =
        position === undefined || position >= record.fields.length ? '' : record.fields[position].trim();
    }
    const blocker =
      record.fields.length !== expected
        ? `This row has ${record.fields.length} values, but the header has ${expected}. Fix it in the source file and upload again.`
        : null;
    return {
      line: record.line,
      values,
      cellErrors: validateValues(values),
      problems: [...record.problems],
      blocker,
      serverErrors: {},
    };
  });
  return { fileProblems: [], ignored, rows };
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Server-side check of the submission body:
//   { rows: [{ line: <file line number>, values: { sku, quantity, unit_price, ship_date?, notes? } }] }
// Every value must be a string (or null for empty). Shape problems throw PayloadError (HTTP 400).
// Content problems are returned as errors (HTTP 422) with line and column.
export function validateSubmission(body) {
  if (!isPlainObject(body) || !Array.isArray(body.rows)) {
    throw new PayloadError('Expected an object with a "rows" array.');
  }
  if (body.rows.length === 0) throw new PayloadError('Submit at least one row.');
  if (body.rows.length > LIMITS.maxRows) throw new PayloadError(`Submit at most ${LIMITS.maxRows} rows.`);

  const knownKeys = new Set(COLUMNS.map((column) => column.key));
  const seenLines = new Set();
  const errors = [];
  const rows = [];

  body.rows.forEach((item, position) => {
    const where = `rows[${position}]`;
    if (!isPlainObject(item) || !Number.isInteger(item.line) || item.line < 1) {
      throw new PayloadError(`${where}.line must be a positive integer.`);
    }
    if (seenLines.has(item.line)) throw new PayloadError(`${where}.line ${item.line} is duplicated.`);
    seenLines.add(item.line);
    if (!isPlainObject(item.values)) throw new PayloadError(`${where}.values must be an object.`);
    for (const key of Object.keys(item.values)) {
      if (!knownKeys.has(key)) throw new PayloadError(`${where}.values has unknown column "${key}".`);
    }

    const values = {};
    for (const column of COLUMNS) {
      const raw = item.values[column.key];
      if (raw !== undefined && raw !== null && typeof raw !== 'string') {
        throw new PayloadError(`${where}.values.${column.key} must be a string.`);
      }
      values[column.key] = raw === undefined || raw === null ? '' : raw.trim();
    }

    const cellErrors = validateValues(values);
    for (const column of COLUMNS) {
      if (cellErrors[column.key]) {
        errors.push({ line: item.line, column: column.key, message: cellErrors[column.key] });
      }
    }
    rows.push({ line: item.line, values });
  });

  return { errors, rows };
}
