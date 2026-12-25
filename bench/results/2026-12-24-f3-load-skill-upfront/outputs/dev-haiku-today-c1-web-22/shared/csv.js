// RFC 4180-style CSV parser. Shared by the browser and the Node server.
// Malformed input raises CsvParseError with a line number instead of guessing.

export class CsvParseError extends Error {
  constructor(message, line) {
    super(`${message} (line ${line})`);
    this.name = 'CsvParseError';
    this.line = line;
  }
}

/**
 * Parses CSV text into records.
 * Supports: comma delimiter, quoted fields, "" escapes, commas and newlines
 * inside quotes, LF / CRLF / CR line endings, a UTF-8 BOM, and skips blank lines.
 * Returns [{ line, fields: string[] }] where the first record is the header.
 */
export function parseCsv(text) {
  if (typeof text !== 'string') throw new TypeError('parseCsv expects a string');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const records = [];
  let fields = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false; // just closed a quoted section
  let quoted = false; // current field began with a quote
  let quoteLine = 0;
  let recordHadQuote = false;
  let recordLine = 1;
  let line = 1;

  const endField = () => {
    fields.push(field);
    field = '';
    quoted = false;
    afterQuote = false;
  };
  const endRecord = () => {
    endField();
    const blank = fields.length === 1 && fields[0].trim() === '' && !recordHadQuote;
    if (!blank) records.push({ line: recordLine, fields });
    fields = [];
    recordHadQuote = false;
    recordLine = line;
  };

  const n = text.length;
  let i = 0;
  while (i < n) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        afterQuote = true;
        i += 1;
        continue;
      }
      if (ch === '\n') line += 1;
      field += ch;
      i += 1;
      continue;
    }

    if (afterQuote && ch !== ',' && ch !== '\r' && ch !== '\n') {
      throw new CsvParseError(`Unexpected "${ch}" after a closing quote`, line);
    }

    if (ch === ',') {
      endField();
      i += 1;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
      line += 1;
      endRecord();
      continue;
    }

    if (ch === '"') {
      if (field !== '') {
        throw new CsvParseError('Unexpected quote inside an unquoted field', line);
      }
      inQuotes = true;
      quoted = true;
      quoteLine = line;
      recordHadQuote = true;
      i += 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  if (inQuotes) {
    throw new CsvParseError('Quoted field is never closed', quoteLine);
  }
  if (fields.length > 0 || field !== '' || quoted) {
    endRecord();
  }
  return records;
}
