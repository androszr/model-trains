import { describe, expect, it } from 'vitest';
import { approachLimit } from './motion';
import { advanceAlong, advanceDistance, LOCOMOTIVE_SPEED, MAX_STEP_SECONDS, signedStep } from './motion';

describe('advanceDistance', () => {
  it('covers speed × time', () => {
    expect(advanceDistance(0, 1.5, 0.1, 10)).toBeCloseTo(0.15, 12);
    expect(advanceDistance(2, LOCOMOTIVE_SPEED, 0.05, 10)).toBeCloseTo(2 + LOCOMOTIVE_SPEED * 0.05, 12);
  });

  it('adds up ten short steps to exactly one long one, whatever the frame rate', () => {
    let short = 0;
    for (let i = 0; i < 10; i += 1) short = advanceDistance(short, 1.5, MAX_STEP_SECONDS / 10, 10);
    expect(short).toBeCloseTo(advanceDistance(0, 1.5, MAX_STEP_SECONDS, 10), 9);
    // One second at sixty and at thirty frames a second lands in the same place.
    let sixty = 0;
    let thirty = 0;
    for (let i = 0; i < 60; i += 1) sixty = advanceDistance(sixty, 1.5, 1 / 60, 10);
    for (let i = 0; i < 30; i += 1) thirty = advanceDistance(thirty, 1.5, 1 / 30, 10);
    expect(sixty).toBeCloseTo(1.5, 9);
    expect(thirty).toBeCloseTo(1.5, 9);
  });

  it('wraps past the loop length back to the start', () => {
    expect(advanceDistance(9.95, 1.5, 0.1, 10)).toBeCloseTo(0.1, 9);
    expect(advanceDistance(10, 1.5, 0, 10)).toBe(0);
  });

  it('holds one oversized step to the cap, so a returning tab does not teleport', () => {
    expect(advanceDistance(2, 1.5, 5, 10)).toBe(advanceDistance(2, 1.5, MAX_STEP_SECONDS, 10));
    expect(advanceDistance(2, 1.5, Number.POSITIVE_INFINITY, 10)).toBe(2);
  });

  it('leaves the distance unchanged for zero, negative or NaN elapsed time', () => {
    for (const elapsed of [0, -1, Number.NaN]) expect(advanceDistance(3.25, 1.5, elapsed, 10)).toBe(3.25);
  });

  it('returns 0 for a loop of no length', () => {
    expect(advanceDistance(3, 1.5, 0.1, 0)).toBe(0);
    expect(advanceDistance(3, 1.5, 0.1, -2)).toBe(0);
  });

  it('always stays in [0, loopLength)', () => {
    const length = 4 + Math.PI;
    let d = 0;
    for (let i = 0; i < 1000; i += 1) {
      d = advanceDistance(d, LOCOMOTIVE_SPEED, ((i % 7) + 1) / 70, length);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(length);
    }
  });

  it('keeps full speed on a slow screen drawing eight frames a second', () => {
    let d = 0;
    for (let i = 0; i < 8; i += 1) d = advanceDistance(d, LOCOMOTIVE_SPEED, 1 / 8, 100);
    expect(d).toBeCloseTo(LOCOMOTIVE_SPEED, 9);
  });
});

describe('signedStep', () => {
  it('is the plain difference for a forward step inside the lap', () => {
    expect(signedStep(1, 1.3, 10)).toBeCloseTo(0.3, 12);
  });

  it('steps forward across the wrap', () => {
    expect(signedStep(9.9, 0.1, 10)).toBeCloseTo(0.2, 9);
  });

  it('steps backward across the wrap', () => {
    expect(signedStep(0.1, 9.9, 10)).toBeCloseTo(-0.2, 9);
  });

  it('is 0 for no movement', () => {
    expect(signedStep(5, 5, 10)).toBe(0);
  });

  it('is 0 for a loop of no length or a distance that is not a number', () => {
    expect(signedStep(1, 2, 0)).toBe(0);
    expect(signedStep(1, 2, Number.POSITIVE_INFINITY)).toBe(0);
    expect(signedStep(Number.NaN, 2, 10)).toBe(0);
    expect(signedStep(1, Number.NaN, 10)).toBe(0);
  });
});

describe('advanceAlong', () => {
  it('covers speed × time and never wraps', () => {
    expect(advanceAlong(100, 1.5, 0.1)).toBeCloseTo(100.15, 12);
    expect(advanceAlong(0, -2, 0.1)).toBeCloseTo(-0.2, 12);
  });

  it('caps a long frame at MAX_STEP_SECONDS', () => {
    expect(advanceAlong(0, 2, 10)).toBeCloseTo(2 * MAX_STEP_SECONDS, 12);
  });

  it('ignores input that is not finite or not positive', () => {
    expect(advanceAlong(1, 2, Number.NaN)).toBe(1);
    expect(advanceAlong(1, 2, -1)).toBe(1);
    expect(advanceAlong(1, Number.POSITIVE_INFINITY, 0.1)).toBe(1);
    expect(advanceAlong(Number.NaN, 2, 0.1)).toBeCloseTo(0.2, 12);
  });
});

describe('approachLimit', () => {
  it('has no limit with no buffer stop in view', () => {
    expect(approachLimit(Infinity, 1.2, 1 / 60)).toBe(Infinity);
    expect(approachLimit(Number.NaN, 1.2, 1 / 60)).toBe(Infinity);
  });

  it('is 0 once the room is used up', () => {
    expect(approachLimit(0, 1.2, 1 / 60)).toBe(0);
    expect(approachLimit(-0.1, 1.2, 1 / 60)).toBe(0);
  });

  it('is the speed the train can stop from', () => {
    expect(approachLimit(1, 1.2, 1 / 60)).toBeCloseTo(Math.sqrt(2.4), 12);
  });

  it('lands the last frame on the stand-off', () => {
    expect(approachLimit(0.0001, 1.2, 1 / 60)).toBeCloseTo(0.006, 12);
  });

  it('counts a long frame as MAX_STEP_SECONDS, as advanceAlong does', () => {
    expect(approachLimit(0.001, 1.2, 0.5)).toBeCloseTo(0.001 / MAX_STEP_SECONDS, 12);
  });
});
