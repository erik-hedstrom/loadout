/** Paired comparisons for C23. Gained / lost are the requests on which only the candidate / only the control succeeds. */
export { pairedInterval } from '../../lib.js';
/** The rule's margins, in points: how much worse still counts as "no worse". */
export const MARGIN = { useful: 0.10, needless: 0.075 };
/** The guard: a one-sided sign test, because C21 already named the direction. p of at least this many losses if gains and losses were equally likely. */
export function lossP(gained: number, lost: number): number {
  const n = gained + lost;
  let tail = 0;
  for (let i = 0, coef = 1; i <= gained; coef = (coef * (n - i)) / (i + 1), i++) tail += coef;
  return tail / 2 ** n;
}
