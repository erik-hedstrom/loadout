/** Paired comparisons for C23. Gained / lost are the requests on which only the candidate / only the control succeeds. */
const Z = 1.96;
const wilsonBounds = (k: number, n: number): [number, number] => {
  const p = k / n, d = 1 + (Z * Z) / n, c = (p + (Z * Z) / (2 * n)) / d, h = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / d;
  return [c - h, c + h];
};
/** 95% interval for candidate minus control in paired proportions: Newcombe (1998), method 10, without continuity correction. */
export function pairedInterval(both: number, gained: number, lost: number, neither: number): { diff: number; low: number; high: number } {
  const n = both + gained + lost + neither, a = both + gained, b = both + lost;
  const p1 = a / n, p2 = b / n, diff = p1 - p2;
  const [l1, u1] = wilsonBounds(a, n), [l2, u2] = wilsonBounds(b, n);
  const margins = a * (n - a) * b * (n - b);
  const phi = margins ? (both * neither - gained * lost) / Math.sqrt(margins) : 0;
  const side = (x: number, y: number) => Math.sqrt(Math.max(0, x * x - 2 * phi * x * y + y * y));
  return { diff, low: diff - side(p1 - l1, u2 - p2), high: diff + side(p2 - l2, u1 - p1) };
}
/** The rule's margins, in points: how much worse still counts as "no worse". */
export const MARGIN = { useful: 0.10, needless: 0.075 };
/** The guard: a one-sided sign test, because C21 already named the direction. p of at least this many losses if gains and losses were equally likely. */
export function lossP(gained: number, lost: number): number {
  const n = gained + lost;
  let tail = 0;
  for (let i = 0, coef = 1; i <= gained; coef = (coef * (n - i)) / (i + 1), i++) tail += coef;
  return tail / 2 ** n;
}
