// public/parse-worker.js
// Decodes, parses and validates the file off the main thread so the page stays
// responsive for files up to the 5 MB limit.
import { parseCsv } from '/shared/csv.js';
import { validateRecords } from '/shared/schema.js';

self.addEventListener('message', ({ data }) => {
  const { id, buffer } = data;

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    self.postMessage({
      id,
      error: 'This file is not UTF-8 text. Save it as CSV with UTF-8 encoding and choose it again.',
    });
    return;
  }

  try {
    const { records, errors } = parseCsv(text);
    self.postMessage({ id, result: validateRecords(records, errors) });
  } catch {
    self.postMessage({ id, error: 'The file could not be checked. Choose it again or re-export it.' });
  }
});
