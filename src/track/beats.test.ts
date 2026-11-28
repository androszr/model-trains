import { describe, expect, it } from 'vitest';
import { BEATS_PER_TURN, beatFractions, beatsCrossed, MAX_BEATS_PER_FRAME } from './beats';
import { TAU } from './wheels';

const q = TAU / BEATS_PER_TURN;

describe('beatsCrossed', () => {
  it('counts nothing when the wheel has not turned', () => {
    expect(beatsCrossed(1, 0)).toBe(0);
    expect(beatsCrossed(0, 0)).toBe(0);
  });

  it('counts one for a quarter-turn from the start', () => {
    expect(beatsCrossed(0, q)).toBe(1);
  });

  it('counts four for a full turn', () => {
    expect(beatsCrossed(0.3, TAU)).toBe(4);
    expect(beatsCrossed(0, TAU)).toBe(4);
  });

  it('counts across the top of a turn', () => {
    expect(beatsCrossed(0.9 * TAU, 0.2 * TAU)).toBe(1);
  });

  it('counts when rolling backwards', () => {
    expect(beatsCrossed(0.1, -q)).toBe(1);
    expect(beatsCrossed(0.1, -TAU)).toBe(4);
  });

  it('counts nothing for a small move inside one quarter', () => {
    expect(beatsCrossed(0.1, 0.1)).toBe(0);
    expect(beatsCrossed(0.1, -0.05)).toBe(0);
  });

  it('never counts more than four in one frame', () => {
    expect(beatsCrossed(0, 2.5 * TAU)).toBe(MAX_BEATS_PER_FRAME);
    expect(beatsCrossed(0, -2.5 * TAU)).toBe(MAX_BEATS_PER_FRAME);
  });

  it('counts nothing for a non-finite input', () => {
    expect(beatsCrossed(0, Number.NaN)).toBe(0);
    expect(beatsCrossed(Number.NaN, 1)).toBe(0);
    expect(beatsCrossed(0, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('beatFractions', () => {
  it('gives one ascending fraction in [0, 1) per beat', () => {
    const f = beatFractions(0, 2 * q);
    expect(f).toHaveLength(beatsCrossed(0, 2 * q));
    expect(f[0]).toBeCloseTo(0.5, 9);
    expect(f[1]).toBeGreaterThan(f[0] ?? 0);
    for (const x of f) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('is ascending and in range when rolling backwards', () => {
    const f = beatFractions(0.1, -TAU);
    expect(f).toHaveLength(4);
    for (let i = 0; i < f.length; i += 1) {
      expect(f[i]).toBeGreaterThanOrEqual(0);
      expect(f[i]).toBeLessThan(1);
      if (i > 0) expect(f[i]).toBeGreaterThan(f[i - 1] ?? 0);
    }
  });

  it('is empty when nothing is crossed', () => {
    expect(beatFractions(1, 0)).toEqual([]);
  });
});
