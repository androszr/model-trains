import { describe, expect, it } from 'vitest';
import { advanceWheelAngle, TAU } from './wheels';

describe('advanceWheelAngle', () => {
  it('turns by exactly the distance over the radius (rolling without slipping)', () => {
    expect(advanceWheelAngle(0, 0.04, 0.04)).toBeCloseTo(1, 9);
    expect(advanceWheelAngle(0.5, 0.02, 0.04)).toBeCloseTo(1, 9);
  });

  it('comes back to the start after rolling one whole circumference', () => {
    const r = 0.035;
    const angle = advanceWheelAngle(0, TAU * r, r);
    // Either just above 0 or just below a full turn; both are the start.
    expect(Math.min(angle, TAU - angle)).toBeCloseTo(0, 9);
  });

  it('holds still when the train stands still', () => {
    expect(advanceWheelAngle(1.25, 0, 0.04)).toBe(1.25);
  });

  it('turns backwards when the train backs up', () => {
    expect(advanceWheelAngle(2, -0.04, 0.04)).toBeCloseTo(1, 9);
    // Backing past zero wraps round to just under a full turn.
    expect(advanceWheelAngle(0, -0.004, 0.04)).toBeCloseTo(TAU - 0.1, 9);
  });

  it('gives the same turn at any frame rate', () => {
    const r = 0.04;
    let short = 0;
    for (let i = 0; i < 10; i += 1) short = advanceWheelAngle(short, 0.1 * r, r);
    expect(short).toBeCloseTo(advanceWheelAngle(0, r, r), 9);
  });

  it('always stays in [0, 2π), however far it rolls', () => {
    let angle = 0;
    for (let i = 0; i < 1000; i += 1) {
      angle = advanceWheelAngle(angle, 0.37, 0.035);
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(TAU);
    }
  });

  it('leaves the angle unchanged for a radius of 0 or a step that is not a number', () => {
    expect(advanceWheelAngle(1.5, 0.04, 0)).toBe(1.5);
    expect(advanceWheelAngle(1.5, 0.04, -1)).toBe(1.5);
    expect(advanceWheelAngle(1.5, Number.NaN, 0.04)).toBe(1.5);
    expect(advanceWheelAngle(Number.NaN, 0.04, 0.04)).toBe(0);
  });
});
