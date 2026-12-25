// shared/csv.js
// RFC 4180 CSV parser with explicit error reporting. Dependency-free so the
// same module runs in the browser (inside a module worker) and in Node.
//
// Rules:
// - Fields may be wrapped in double quotes; inside quotes, "" is a literal quote
//   and commas, CR and LF are kept as data.
// - LF, CRLF and CR all end a record. Blank lines are skipped.
// - A leading UTF-8 byte-order mark is ignored.
// - Malformed quoting is reported with the physical line number and parsing
//   continues, so the caller can report every problem it finds.

const FIELD_START = 0;
const UNQUOTED = 1;
const QUOTED = 2;
const QUOTE_CLOSE = 3;

/**
 * @param {string} input
 * @returns {{ records: { line: number, fields: string[] }[], errors: { line: number, message: string }[] }}
 */
export function parseCsv(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records = [];
  const errors = [];

  let fields = [];
  let field = '';
  let state = FIELD_START;
  let line = 1; // physical line of the current position
  let recordLine = 1; // physical line where the current record starts
  let quoteLine = 1; // line where the currently open quote started

  const endField = () => {
    fields.push(field);
    field = '';
    state = FIELD_START;
  };

  const endRecord = () => {
    // A record with no fields and nothing pending is a blank line: skip it.
    if (!(fields.length === 0 && state === FIELD_START)) {
      endField();
      records.push({ line: recordLine, fields });
    }
    fields = [];
    state = FIELD_START;
    recordLine = line;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (state !== QUOTED && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      line++;
      endRecord();
      continue;
    }

    switch (state) {
      case FIELD_START:
        if (ch === '"') {
          state = QUOTED;
          quoteLine = line;
        } else if (ch === ',') {
          endField();
        } else {
          field += ch;
          state = UNQUOTED;
        }
        break;

      case UNQUOTED:
        if (ch === ',') {
          endField();
        } else {
          if (ch === '"') {
            errors.push({
              line,
              message: 'Unexpected quote inside an unquoted value. Wrap the whole value in quotes.',
            });
          }
          field += ch;
        }
        break;

      case QUOTED:
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            state = QUOTE_CLOSE;
          }
        } else {
          if (ch === '\n') line++;
          field += ch;
        }
        break;

      case QUOTE_CLOSE:
        if (ch === ',') {
          endField();
        } else {
          errors.push({ line, message: 'Unexpected character after a closing quote.' });
          field += ch;
          state = UNQUOTED;
        }
        break;
    }
  }

  if (state === QUOTED) {
    errors.push({ line: quoteLine, message: 'A quoted value is never closed. Add the closing quote.' });
  }
  endRecord(); // flushes a final record that has no trailing newline; no-op otherwise

  return { records, errors };
}

/**
 * Serialises rows to RFC 4180 text with CRLF line endings.
 * @param {(string|number|null|undefined)[][]} rows
 */
export function toCsv(rows) {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

function escapeCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
