import { describe, expect, it } from 'vitest';
import { COUPLE_GAP, COUPLE_SECONDS, coupleGap } from './couple';

describe('coupleGap', () => {
  it('starts at one square, or at the room there is', () => {
    expect(coupleGap(0, 5)).toBe(COUPLE_GAP);
    expect(coupleGap(0, 0.4)).toBe(0.4);
    expect(coupleGap(0, Number.POSITIVE_INFINITY)).toBe(COUPLE_GAP);
  });

  it('never rises', () => {
    let last = coupleGap(0, 3);
    for (let t = 0.02; t < 1; t += 0.02) {
      const gap = coupleGap(t, 3);
      expect(gap).toBeLessThanOrEqual(last);
      expect(gap).toBeGreaterThanOrEqual(0);
      last = gap;
    }
  });

  it('is exactly 0 at the end and after, however long the frame', () => {
    expect(coupleGap(COUPLE_SECONDS, 3)).toBe(0);
    expect(coupleGap(60, 3)).toBe(0);
  });

  it('is 0 with no room behind', () => {
    expect(coupleGap(0, 0)).toBe(0);
    expect(coupleGap(0.1, -0.2)).toBe(0);
  });
});
