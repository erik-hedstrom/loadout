// RFC 4180-style CSV parser. No dependencies; runs unchanged in browsers and Node.
// Supports quoted fields, delimiters and line breaks inside quotes, doubled quotes,
// CRLF / LF / CR line endings, and a leading UTF-8 BOM.
//
// Output:
//   records: [{ line, fields, quoted, problems }]  line = physical line where the record starts
//   fatal:   null, or { line, message } when the file cannot be trusted (unclosed quote)
// "problems" are row-level issues (stray quote characters). The values are kept as typed
// so the customer can see and correct them.

const START = 0;
const UNQUOTED = 1;
const QUOTED = 2;
const AFTER_QUOTE = 3;

export function parseCsv(input, { delimiter = ',' } = {}) {
  if (typeof input !== 'string') throw new TypeError('parseCsv expects a string');
  if (typeof delimiter !== 'string' || delimiter.length !== 1 || '"\r\n'.includes(delimiter)) {
    throw new RangeError('delimiter must be one character other than a quote or line break');
  }

  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const n = text.length;
  const records = [];
  let fatal = null;

  let state = START;
  let line = 1; // physical line being read
  let recordLine = 1; // line where the current record starts
  let quoteLine = 0; // line where the currently open quote started
  let fields = [];
  let field = '';
  let recordQuoted = false;
  let problems = [];

  const endField = () => {
    fields.push(field);
    field = '';
    state = START;
  };

  const endRecord = () => {
    endField();
    // A line with nothing on it is a blank line, not a row.
    const blank = fields.length === 1 && fields[0] === '' && !recordQuoted;
    if (!blank) records.push({ line: recordLine, fields, quoted: recordQuoted, problems });
    fields = [];
    problems = [];
    recordQuoted = false;
  };

  let i = 0;
  while (i < n) {
    const c = text[i];

    if (state === QUOTED) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          state = AFTER_QUOTE;
          i += 1;
        }
        continue;
      }
      // Line breaks inside quotes belong to the value; count them for line numbers.
      if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line += 1;
      field += c;
      i += 1;
      continue;
    }

    if (c === '\r' || c === '\n') {
      endRecord();
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
      line += 1;
      recordLine = line;
      continue;
    }

    if (c === delimiter) {
      endField();
      i += 1;
      continue;
    }

    if (c === '"') {
      if (state === START) {
        state = QUOTED;
        quoteLine = line;
        recordQuoted = true;
      } else {
        problems.push('Unexpected quote character inside a value. Remove it, or wrap the whole value in quotes and double the quote.');
        field += c;
        state = UNQUOTED;
      }
      i += 1;
      continue;
    }

    if (state === AFTER_QUOTE) {
      problems.push('Unexpected text after a closing quote. Remove it or move it inside the quotes.');
      state = UNQUOTED;
    } else if (state === START) {
      state = UNQUOTED;
    }
    field += c;
    i += 1;
  }

  if (state === QUOTED) {
    fatal = {
      line: quoteLine,
      message: `A quoted value that starts on line ${quoteLine} is never closed. Add the closing quote and save the file again.`,
    };
  }
  // Flush the last record when the file does not end with a line break.
  if (state !== START || fields.length > 0 || field !== '' || recordQuoted) endRecord();

  return { records, fatal };
}
