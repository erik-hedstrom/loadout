// Pure preview-row model: edits, revalidation, submission gating and server-error mapping.
// No DOM access, so it can be unit tested in Node.
import { COLUMNS, validateRow } from './schema.js';

/**
 * A row keeps its original id (1-based data-row index) so edits and removals
 * never renumber the rows the customer is looking at.
 */
export function makeRow({ id, line, values, structuralError = null }) {
  return {
    id,
    line,
    values: { ...values },
    structuralError,
    clientErrors: validateRow(values),
    serverErrors: {},
  };
}

/** All messages for a row, keyed by field name. '_row' holds row-level messages. */
export function rowErrors(row) {
  const errors = { ...row.clientErrors, ...row.serverErrors };
  if (row.structuralError) errors._row = row.structuralError;
  return errors;
}

export function isRowValid(row) {
  return Object.keys(rowErrors(row)).length === 0;
}

/** Sets one field and revalidates that row. Clears that field's stale server error only. */
export function applyEdit(rows, id, field, value) {
  return rows.map((row) => {
    if (row.id !== id) return row;
    const values = { ...row.values, [field]: value };
    const { [field]: _stale, ...serverErrors } = row.serverErrors;
    return { ...row, values, clientErrors: validateRow(values), serverErrors };
  });
}

export function removeRow(rows, id) {
  return rows.filter((row) => row.id !== id);
}

export function summarize(rows) {
  const invalid = rows.filter((row) => !isRowValid(row)).length;
  return { total: rows.length, valid: rows.length - invalid, invalid };
}

/** Product rule: a submission needs at least one row and every row must be valid. */
export function canSubmit(rows) {
  return rows.length > 0 && rows.every(isRowValid);
}

/**
 * Builds the request body. Values are trimmed, and columns are always present in
 * COLUMNS order. ids[i] is the row id for body.rows[i], so server errors can be mapped back.
 */
export function toPayload(rows) {
  if (!canSubmit(rows)) {
    throw new Error('Rows with errors cannot be submitted.');
  }
  return {
    body: {
      rows: rows.map((row) =>
        Object.fromEntries(COLUMNS.map((col) => [col.name, String(row.values[col.name] ?? '').trim()])),
      ),
    },
    ids: rows.map((row) => row.id),
  };
}

/**
 * Maps server errors [{ index, field, message }] onto rows. index is the position in the
 * submitted body.rows array. Errors with an unknown index are ignored here and must be
 * reported by the caller.
 */
export function applyServerErrors(rows, ids, errors) {
  const byId = new Map();
  for (const err of errors) {
    const id = ids[err.index];
    if (id === undefined) continue;
    const field = err.field ?? '_row';
    if (!byId.has(id)) byId.set(id, {});
    byId.get(id)[field] = err.message;
  }
  return rows.map((row) => {
    const extra = byId.get(row.id);
    return extra ? { ...row, serverErrors: { ...row.serverErrors, ...extra } } : row;
  });
}
