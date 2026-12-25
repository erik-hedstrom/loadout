// Structured logger. Keys that could carry secrets or identifiers are dropped
// as a second line of defence. The reset service also never passes them in.
const SENSITIVE_KEY = /token|password|secret|email|link|url/i;

export function log(event, fields = {}) {
  const record = { ts: new Date().toISOString(), event };
  for (const [key, value] of Object.entries(fields)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (['string', 'number', 'boolean'].includes(typeof value)) record[key] = value;
  }
  process.stdout.write(`${JSON.stringify(record)}\n`);
}
