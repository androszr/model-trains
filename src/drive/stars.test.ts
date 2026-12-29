import { describe, expect, it } from 'vitest';
import { flagDistance, NEW_RIDE_CLOCK, parSeconds, QUICK_FACTOR, starsFor, stepRideClock } from './stars';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG, MAX_STEP_SECONDS, NOTCH_COUNT, stepThrottle, type ThrottleConfig } from './throttle';

const config: ThrottleConfig = { ...DEFAULT_THROTTLE_CONFIG, topSpeed: 2, acceleration: 0.4, braking: 0.6 };
const DT = 1 / 240;

/** One clean run by the throttle itself: full notch, then STOP where the brakes will end on the mark. */
function simulate(distance: number): number {
  let throttle = createThrottle();
  for (let i = 0; i < NOTCH_COUNT; i += 1) throttle = applyAction(throttle, 'notch-up');
  let at = 0;
  let time = 0;
  while (time === 0 || throttle.speed > 0) {
    if (throttle.notch > 0 && at + (throttle.speed * throttle.speed) / (2 * config.braking) >= distance) throttle = applyAction(throttle, 'stop');
    throttle = stepThrottle(throttle, DT, config);
    at += throttle.speed * DT;
    time += DT;
  }
  return time;
}

describe('parSeconds', () => {
  it.each([30, 8.33, 3, 0.5])('is within 0.2 s of the throttle over %s squares', (distance) => {
    expect(Math.abs(parSeconds(distance, config) - simulate(distance))).toBeLessThan(0.2);
  });

  it('is never beaten when the distance means nothing', () => {
    for (const d of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(parSeconds(d, config)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('starsFor', () => {
  const par = 20;

  it('gives one for arriving, one by the flag, one for being quick', () => {
    expect(starsFor({ byFlag: false, seconds: 100, par })).toBe(1);
    expect(starsFor({ byFlag: true, seconds: 100, par })).toBe(2);
    expect(starsFor({ byFlag: false, seconds: 20, par })).toBe(2);
    expect(starsFor({ byFlag: true, seconds: 20, par })).toBe(3);
  });

  it('counts exactly 1.3 times par as quick, and no more', () => {
    expect(starsFor({ byFlag: true, seconds: QUICK_FACTOR * par, par })).toBe(3);
    expect(starsFor({ byFlag: true, seconds: QUICK_FACTOR * par + 0.01, par })).toBe(2);
    expect(starsFor({ byFlag: true, seconds: 0, par: Number.POSITIVE_INFINITY })).toBe(2);
  });

  it('gives a half-speed ride two at most', () => {
    const half = { ...config, topSpeed: config.topSpeed / 2 };
    expect(starsFor({ byFlag: true, seconds: parSeconds(30, half), par: parSeconds(30, config) })).toBe(2);
  });
});

describe('the ride clock', () => {
  it('starts on the first movement and counts capped frames', () => {
    const still = stepRideClock(NEW_RIDE_CLOCK, 0.05, 0, () => 9);
    expect(still).toBe(NEW_RIDE_CLOCK);
    let clock = stepRideClock(still, 0.05, 0.4, () => 9);
    clock = stepRideClock(clock, 5, 0, () => 1);
    expect(clock.distance).toBe(9);
    expect(clock.seconds).toBeCloseTo(0.05 + MAX_STEP_SECONDS);
  });

  it('stands still while nobody steps it and starts again with a new wish', () => {
    const clock = stepRideClock(NEW_RIDE_CLOCK, 0.05, 1, () => 9);
    expect(clock.seconds).toBeCloseTo(0.05);
    expect(NEW_RIDE_CLOCK).toEqual({ seconds: 0, distance: null });
  });
});

describe('flagDistance', () => {
  const ride = { nose: 2, mark: 14.5, direction: 'forward' as const, platform: { start: 10, end: 15 }, routeStart: 0, length: 40, closed: true };

  it('measures the way the train faces, round a loop', () => {
    expect(flagDistance(ride)).toBeCloseTo(12.5);
    expect(flagDistance({ ...ride, nose: 20 })).toBeCloseTo(34.5);
    expect(flagDistance({ ...ride, direction: 'reverse' })).toBeCloseTo(27.5);
  });

  it('goes all the way round for a train already beside its target', () => {
    expect(flagDistance({ ...ride, nose: 14 })).toBeCloseTo(40.5);
  });

  it('uses the plain difference on a line, and there and back when beside it', () => {
    const line = { ...ride, closed: false };
    expect(flagDistance({ ...line, nose: 30 })).toBeCloseTo(15.5);
    expect(flagDistance({ ...line, nose: 14.5 })).toBeCloseTo(51);
  });
});
