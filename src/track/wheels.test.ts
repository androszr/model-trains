import { describe, expect, it } from 'vitest';
import { advanceWheelAngle, crankOffset, QUARTER_TURN, TAU } from './wheels';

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

describe('crankOffset', () => {
  const r = 0.022;

  it('puts the pin at the front at rest', () => {
    const o = crankOffset(0, r);
    expect(o.along).toBeCloseTo(r, 9);
    expect(o.up).toBeCloseTo(0, 9);
  });

  it('carries the pin down, back and up through the quarter points', () => {
    const q = crankOffset(TAU / 4, r);
    expect([q.along, q.up]).toEqual([expect.closeTo(0, 9), expect.closeTo(-r, 9)]);
    const h = crankOffset(TAU / 2, r);
    expect([h.along, h.up]).toEqual([expect.closeTo(-r, 9), expect.closeTo(0, 9)]);
    const t = crankOffset((3 * TAU) / 4, r);
    expect([t.along, t.up]).toEqual([expect.closeTo(0, 9), expect.closeTo(r, 9)]);
  });

  it('returns to the start after a full turn', () => {
    const o = crankOffset(TAU, r);
    expect(o.along).toBeCloseTo(r, 9);
    expect(o.up).toBeCloseTo(0, 9);
  });

  it('stays on its circle', () => {
    for (let i = 0; i < 100; i += 1) {
      const o = crankOffset((i * TAU) / 100, r);
      expect(Math.hypot(o.along, o.up)).toBeCloseTo(r, 9);
    }
  });

  it('treats a quarter-turn phase as a lead', () => {
    for (const a of [0, 0.3, 2, 5]) {
      const led = crankOffset(a, r, QUARTER_TURN);
      const ahead = crankOffset(a + QUARTER_TURN, r);
      expect(led.along).toBeCloseTo(ahead.along, 9);
      expect(led.up).toBeCloseTo(ahead.up, 9);
    }
  });

  it('gives the axle for degenerate inputs', () => {
    const axle = { along: 0, up: 0 };
    expect(crankOffset(1, 0)).toEqual(axle);
    expect(crankOffset(1, -1)).toEqual(axle);
    expect(crankOffset(Number.NaN, r)).toEqual(axle);
    expect(crankOffset(1, r, Number.NaN)).toEqual(axle);
  });
});
