export function createClock(iso) {
  let t = new Date(iso).getTime();
  return {
    now: () => new Date(t),
    advanceSeconds(s) {
      t += s * 1000;
    },
  };
}
