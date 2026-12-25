// Turns CSV text into preview rows, or into file-level errors that block the preview.
import { parseCsv, CsvParseError } from './csv.js';
import { COLUMNS, LIMITS } from './schema.js';
import { makeRow } from './rows.js';

const unique = (list) => [...new Set(list)];

/**
 * Returns { ok, fileErrors: string[], warnings: string[], rows: Row[] }.
 * ok is false when fileErrors is non-empty; rows is then empty.
 */
export function analyzeCsv(text, { maxRows = LIMITS.maxRows } = {}) {
  const result = { ok: false, fileErrors: [], warnings: [], rows: [] };

  let records;
  try {
    records = parseCsv(text);
  } catch (err) {
    if (err instanceof CsvParseError) {
      result.fileErrors.push(`The file is not valid CSV: ${err.message}.`);
      return result;
    }
    throw err;
  }

  if (records.length === 0) {
    result.fileErrors.push('The file is empty.');
    return result;
  }

  const header = records[0].fields.map((h) => h.trim().toLowerCase());
  const duplicates = unique(header.filter((h, i) => h !== '' && header.indexOf(h) !== i));
  if (duplicates.length) {
    result.fileErrors.push(`Duplicate column names: ${duplicates.join(', ')}.`);
  }

  const known = new Set(COLUMNS.map((c) => c.name));
  const missing = COLUMNS.filter((c) => c.required && !header.includes(c.name)).map((c) => c.name);
  if (missing.length) {
    result.fileErrors.push(`Missing required column(s): ${missing.join(', ')}.`);
  }

  const unknown = unique(header.filter((h) => h !== '' && !known.has(h)));
  if (unknown.length) {
    result.warnings.push(`Ignored unknown column(s): ${unknown.join(', ')}.`);
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length === 0) {
    result.fileErrors.push('The file has a header row but no data rows.');
  } else if (dataRecords.length > maxRows) {
    result.fileErrors.push(`The file has ${dataRecords.length} data rows; the limit is ${maxRows}.`);
  }

  if (result.fileErrors.length) return result;

  const positions = Object.fromEntries(COLUMNS.map((c) => [c.name, header.indexOf(c.name)]));

  result.rows = dataRecords.map((record, index) => {
    const values = {};
    for (const col of COLUMNS) {
      const pos = positions[col.name];
      values[col.name] = pos >= 0 && pos < record.fields.length ? record.fields[pos] : '';
    }
    const structuralError =
      record.fields.length !== header.length
        ? `Expected ${header.length} fields but found ${record.fields.length}. Remove this row or fix the file.`
        : null;
    return makeRow({ id: index + 1, line: record.line, values, structuralError });
  });

  result.ok = true;
  return result;
}
