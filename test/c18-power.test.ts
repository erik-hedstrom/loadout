import { describe, expect, it } from 'vitest';
import { loadSpreads, normalCdf, powerAboveZero, powerBelow, spread, standardError } from '../bench/c18-power.js';

const percent = (p: number) => Math.round(p * 100);

describe('C18 power', () => {
  it('separates run-to-run noise from the spread between tasks', () => {
    // Differences 1, 0 and 1/3: mean 4/9, variance 7/27. Only the last task is noisy: 1/3 in each arm.
    const s = spread([[0, 3], [3, 3], [1, 2]]);
    expect(s.gain).toBeCloseTo(4 / 9, 10);
    expect(s.perRun).toBeCloseTo(2 / 9, 10);
    expect(s.between).toBeCloseTo(7 / 27 - 2 / 27, 10);
  });

  it('matches the normal table', () => {
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(-1)).toBeCloseTo(0.158655, 6);
  });

  // The figures the C18 method section quotes, for 83 tasks and 3 runs.
  it('gives the preregistered power', () => {
    const { opus, haiku } = loadSpreads();
    const se = (s: typeof opus, gap: number, shape: 'some' | 'even') => standardError(s, gap, shape, 83, 3);
    expect(percent(powerAboveZero(0.1, se(opus, 0.1, 'some')))).toBe(63);
    expect(percent(powerAboveZero(0.1, se(haiku, 0.1, 'even')))).toBe(92);
    expect(percent(powerBelow(0, se(opus, 0, 'some'), 0.05))).toBe(53);
    expect(percent(powerBelow(0, se(haiku, 0, 'some'), 0.05))).toBe(57);
  });
});
