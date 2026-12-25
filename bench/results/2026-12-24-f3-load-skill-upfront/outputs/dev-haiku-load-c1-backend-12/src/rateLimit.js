// Fixed-window limiter. Process-local: when more than one instance serves traffic, back
// this with a shared store (for example Redis or a database table) so the limit holds.

export function createFixedWindowLimiter({ windowMs, max, now = () => Date.now() }) {
  const buckets = new Map();

  function prune(t) {
    for (const [key, b] of buckets) {
      if (t - b.start >= windowMs) buckets.delete(key);
    }
  }

  return {
    // Returns true if this call is allowed.
    take(key) {
      const t = now();
      if (buckets.size > 10_000) prune(t);
      let b = buckets.get(key);
      if (!b || t - b.start >= windowMs) {
        b = { start: t, count: 0 };
        buckets.set(key, b);
      }
      b.count += 1;
      return b.count <= max;
    },
  };
}
