// Structured logger with a last-line guard: fields whose names suggest secrets or personal data
// are replaced before writing. Callers should still pass only identifiers and event codes.
const FORBIDDEN_KEY = /token|password|secret|email|url|authorization|cookie|ip/i;

export function createLogger(sink = console) {
  const write = (level, event, fields = {}) => {
    const safe = {};
    for (const [key, value] of Object.entries(fields)) {
      safe[key] = FORBIDDEN_KEY.test(key) ? '[redacted]' : value;
    }
    sink.log(JSON.stringify({ time: new Date().toISOString(), level, event, ...safe }));
  };
  return {
    info: (event, fields) => write('info', event, fields),
    error: (event, fields) => write('error', event, fields),
  };
}
