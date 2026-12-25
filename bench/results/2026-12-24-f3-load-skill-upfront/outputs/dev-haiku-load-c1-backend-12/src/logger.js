// Structured logger that redacts sensitive fields by key name. The reset code also avoids
// passing tokens, links, passwords, and email addresses into log calls at all. The
// redaction is a second line of defence, not the first.

const SENSITIVE_KEY = /token|password|secret|link|url|authorization|cookie|email/i;

export function redact(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : value;
  }
  return out;
}

export function createLogger(write = (line) => process.stdout.write(`${line}\n`), now = () => new Date()) {
  function emit(level, event, fields) {
    write(JSON.stringify({ time: now().toISOString(), level, event, ...redact(fields) }));
  }
  return {
    info: (event, fields) => emit('info', event, fields),
    warn: (event, fields) => emit('warn', event, fields),
    error: (event, fields) => emit('error', event, fields),
  };
}
