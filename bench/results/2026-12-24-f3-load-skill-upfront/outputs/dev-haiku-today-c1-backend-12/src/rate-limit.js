// Fixed-window limiter held in process memory.
// WARNING: with more than one app instance each instance keeps its own counters, so the
// effective limit becomes max x instances. Back this with a shared store (for example Redis)
// before running multiple instances.
export function createRateLimiter({ max, windowMs, now = () => Date.now() }) {
  const buckets = new Map();

  return {
    // Returns true if the action is allowed and records it; false if the key is over its limit.
    consume(key) {
      const t = now();
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (t >= b.resetAt) buckets.delete(k);
      }
      let bucket = buckets.get(key);
      if (!bucket || t >= bucket.resetAt) {
        bucket = { count: 0, resetAt: t + windowMs };
        buckets.set(key, bucket);
      }
      if (bucket.count >= max) return false;
      bucket.count += 1;
      return true;
    },
  };
}
