import { describe, expect, it } from 'vitest';
import { holdShort } from './throttle';
import { sampleLayout } from '../layouts/sample';
import { advanceDistance, MAX_STEP_SECONDS as MOTION_MAX_STEP, signedStep } from '../track/motion';
import { buildLoopPath } from '../track/path';
import { createSlack, SLACK_MAX, stepSlack, wagonSteps } from '../track/slack';
import {
  applyAction,
  COASTING_EFFORT,
  CRUISING_EFFORT,
  createThrottle,
  DEFAULT_THROTTLE_CONFIG,
  describeThrottle,
  MAX_STEP_SECONDS,
  NOTCH_COUNT,
  notchDown,
  notchUp,
  reverse,
  stepThrottle,
  stop,
  targetSpeed,
  throttleEffort,
  throttlePhase,
  type ThrottleState,
} from './throttle';

const { topSpeed, acceleration, braking } = DEFAULT_THROTTLE_CONFIG;

function repeat(s: ThrottleState, times: number, f: (s: ThrottleState) => ThrottleState): ThrottleState {
  let state = s;
  for (let i = 0; i < times; i += 1) state = f(state);
  return state;
}

/** Steps `seconds` of driving in `slice`-second frames. */
function drive(s: ThrottleState, seconds: number, slice = 0.1): ThrottleState {
  return repeat(s, Math.round(seconds / slice), (state) => stepThrottle(state, slice));
}

const atTopSpeed: ThrottleState = { direction: 'forward', notch: NOTCH_COUNT, speed: topSpeed, pendingReverse: false };

describe('throttle', () => {
  it('starts stopped, forward, at notch 0', () => {
    expect(createThrottle()).toEqual({ direction: 'forward', notch: 0, speed: 0, pendingReverse: false });
    expect(NOTCH_COUNT).toBe(5);
  });

  it('clamps notch-up at five notches', () => {
    expect(repeat(createThrottle(), 7, (s) => notchUp(s)).notch).toBe(5);
  });

  it('keeps notch-down from 0 at 0', () => {
    expect(notchDown(createThrottle()).notch).toBe(0);
    expect(notchDown(notchUp(notchUp(createThrottle()))).notch).toBe(1);
  });

  it('stop zeroes the notch and keeps the direction', () => {
    const reversed = { ...createThrottle(), direction: 'reverse' as const, notch: 4, speed: -1 };
    const stopped = stop(reversed);
    expect(stopped.notch).toBe(0);
    expect(stopped.direction).toBe('reverse');
  });

  it('targets notch / 5 × top speed, negative in reverse', () => {
    expect(targetSpeed({ ...createThrottle(), notch: 3 })).toBeCloseTo((3 / 5) * topSpeed, 12);
    expect(targetSpeed({ ...createThrottle(), notch: 2, direction: 'reverse' })).toBeCloseTo((-2 / 5) * topSpeed, 12);
    expect(targetSpeed(createThrottle())).toBe(0);
  });

  it('eases: one 0.1 s step after notch 5 gains acceleration × 0.1, not top speed', () => {
    const s = stepThrottle(repeat(createThrottle(), 5, (t) => notchUp(t)), 0.1);
    expect(s.speed).toBeCloseTo(acceleration * 0.1, 12);
  });

  it('eases without overshoot and settles exactly on top speed', () => {
    let s = repeat(createThrottle(), 5, (t) => notchUp(t));
    let previous = s.speed;
    for (let i = 0; i < 400; i += 1) {
      s = stepThrottle(s, 0.016);
      expect(s.speed).toBeGreaterThanOrEqual(previous);
      expect(s.speed).toBeLessThanOrEqual(topSpeed);
      previous = s.speed;
    }
    expect(s.speed).toBe(topSpeed);
  });

  it('brakes harder than it accelerates: stop then 0.1 s from top speed loses braking × 0.1', () => {
    expect(braking).toBeGreaterThan(acceleration);
    expect(stepThrottle(stop(atTopSpeed), 0.1).speed).toBeCloseTo(topSpeed - braking * 0.1, 12);
  });

  it('brakes to exactly zero, never negative', () => {
    let s = stop(atTopSpeed);
    for (let i = 0; i < 200; i += 1) {
      s = stepThrottle(s, 0.016);
      expect(s.speed).toBeGreaterThanOrEqual(0);
    }
    expect(s.speed).toBe(0);
    expect(Object.is(s.speed, 0)).toBe(true);
    expect(s.direction).toBe('forward');
  });

  it('reverse while stopped flips the direction at once and keeps speed 0', () => {
    const s = reverse(createThrottle());
    expect(s.direction).toBe('reverse');
    expect(s.speed).toBe(0);
    expect(s.pendingReverse).toBe(false);
  });

  it('reverse while moving waits for the stop before flipping, then sets off the other way at the same notch', () => {
    let s = drive(repeat(createThrottle(), 3, (t) => notchUp(t)), 3);
    expect(s.speed).toBeGreaterThan(0);
    s = reverse(s);
    expect(s.pendingReverse).toBe(true);
    expect(targetSpeed(s)).toBe(0);
    let previous = s.speed;
    while (s.pendingReverse) {
      expect(s.direction).toBe('forward');
      s = stepThrottle(s, 0.05);
      expect(s.speed).toBeLessThanOrEqual(previous);
      expect(s.speed).toBeGreaterThanOrEqual(0);
      previous = s.speed;
    }
    expect(s.speed).toBe(0);
    expect(s.direction).toBe('reverse');
    expect(s.notch).toBe(3);
    expect(stepThrottle(s, 0.05).speed).toBeLessThan(0);
  });

  it('reverse twice while pending cancels it, and speed climbs again', () => {
    let s = stepThrottle(stepThrottle(repeat(createThrottle(), 3, (t) => notchUp(t)), 0.1), 0.1);
    s = reverse(reverse(s));
    expect(s.pendingReverse).toBe(false);
    expect(s.direction).toBe('forward');
    const before = s.speed;
    expect(stepThrottle(s, 0.1).speed).toBeGreaterThan(before);
  });

  it('stop while a reverse is pending clears it and leaves the direction unflipped', () => {
    let s = reverse(drive(notchUp(createThrottle()), 1));
    expect(s.pendingReverse).toBe(true);
    s = drive(stop(s), 5);
    expect(s.pendingReverse).toBe(false);
    expect(s.direction).toBe('forward');
    expect(s.speed).toBe(0);
  });

  it('counts a many-second frame (a hidden tab) as MAX_STEP_SECONDS', () => {
    const s = stepThrottle(repeat(createThrottle(), 5, (t) => notchUp(t)), 5);
    expect(s.speed).toBeCloseTo(acceleration * MAX_STEP_SECONDS, 12);
    expect(stepThrottle(notchUp(createThrottle()), Number.POSITIVE_INFINITY).speed).toBe(0);
  });

  it('does nothing for a zero, negative or NaN frame', () => {
    const s = notchUp(createThrottle());
    for (const dt of [0, -1, Number.NaN]) expect(stepThrottle(s, dt)).toEqual(s);
  });

  it('never mutates the state it is handed', () => {
    const input = Object.freeze({ direction: 'forward', notch: 3, speed: 0.5, pendingReverse: true } as const);
    const copy = { ...input };
    const out = stepThrottle(input, 0.1);
    expect(out).not.toBe(input);
    expect(input).toEqual(copy);
    for (const action of ['notch-up', 'notch-down', 'stop', 'reverse'] as const) applyAction(input, action);
    expect(input).toEqual(copy);
  });

  it('applyAction dispatches each of the four actions', () => {
    const s: ThrottleState = { direction: 'forward', notch: 2, speed: 0.4, pendingReverse: false };
    expect(applyAction(s, 'notch-up')).toEqual(notchUp(s));
    expect(applyAction(s, 'notch-down')).toEqual(notchDown(s));
    expect(applyAction(s, 'stop')).toEqual(stop(s));
    expect(applyAction(s, 'reverse')).toEqual(reverse(s));
  });

  it('describes each phase for the readout', () => {
    const base = createThrottle();
    expect(throttlePhase(base)).toBe('stopped');
    expect(describeThrottle(base)).toBe('Stopped');
    const running = { ...base, notch: 3, speed: 1 };
    expect(throttlePhase(running)).toBe('running');
    expect(describeThrottle(running)).toBe('Forward · notch 3 of 5');
    expect(describeThrottle({ ...base, direction: 'reverse', notch: 2, speed: -0.5 })).toBe('Reverse · notch 2 of 5');
    const braking = { ...base, speed: 0.7 };
    expect(throttlePhase(braking)).toBe('braking');
    expect(describeThrottle(braking)).toBe('Braking');
    const reversing = { ...running, pendingReverse: true };
    expect(throttlePhase(reversing)).toBe('reversing');
    expect(describeThrottle(reversing)).toBe('Stopping to reverse');
  });

  it('drives a scripted run forward, then reverses to the same speed the other way', () => {
    let s = repeat(createThrottle(), 3, (t) => applyAction(t, 'notch-up'));
    s = drive(s, 10);
    expect(s.speed).toBeCloseTo(0.6 * topSpeed, 9);
    s = applyAction(s, 'reverse');
    let frames = 0;
    while (s.speed !== 0 && frames < 1000) {
      s = stepThrottle(s, 0.1);
      frames += 1;
    }
    expect(s.speed).toBe(0);
    s = drive(s, 10);
    expect(s.speed).toBeCloseTo(-0.6 * topSpeed, 9);
    expect(describeThrottle(s)).toBe('Reverse · notch 3 of 5');
  });
});

describe('the throttle driving the train (the per-frame chain in src/app.ts)', () => {
  const path = buildLoopPath(sampleLayout);
  if (!path) throw new Error('sample layout has no loop');

  it('a top-speed frame is far below half a lap, so signedStep reads the true direction', () => {
    expect(topSpeed * MOTION_MAX_STEP).toBeLessThan(path.length / 2);
  });

  it('drives forward, reverses and stops with the slack in bounds and the wagons rolling the right way', () => {
    let throttle = repeat(createThrottle(), 3, notchUp);
    let distance = 0;
    let slack = createSlack();
    let maxGap = 0;
    const frame = (dt: number): number[] => {
      throttle = stepThrottle(throttle, dt);
      const previous = distance;
      distance = advanceDistance(distance, throttle.speed, dt, path.length);
      const step = signedStep(previous, distance, path.length);
      const next = stepSlack(slack, step, dt);
      const rolled = wagonSteps(step, slack.extraGaps, next.extraGaps);
      slack = next;
      for (const gap of slack.extraGaps) {
        expect(gap).toBeGreaterThanOrEqual(0);
        expect(gap).toBeLessThanOrEqual(SLACK_MAX);
        maxGap = Math.max(maxGap, gap);
      }
      return rolled;
    };
    for (let i = 0; i < 300; i += 1) frame(1 / 60);
    expect(maxGap).toBeGreaterThan(0); // the pull-away stretched the couplings
    throttle = reverse(throttle);
    let rolled: number[] = [];
    for (let i = 0; i < 600; i += 1) rolled = frame(1 / 60);
    expect(throttle.direction).toBe('reverse');
    expect(throttle.speed).toBeLessThan(0);
    for (const moved of rolled) expect(moved).toBeLessThan(0);
    throttle = stop(throttle);
    for (let i = 0; i < 600; i += 1) frame(1 / 60);
    expect(throttle.speed).toBe(0);
    for (const gap of slack.extraGaps) expect(gap).toBeLessThan(1e-6);
  });
});

describe('throttleEffort', () => {
  const at = (notch: number, speed: number, extra: Partial<ThrottleState> = {}): ThrottleState => ({
    ...createThrottle(),
    notch,
    speed,
    ...extra,
  });

  it('is 0 for a fresh, standing throttle', () => {
    expect(throttleEffort(createThrottle())).toBe(0);
  });

  it('is full while gaining speed from rest', () => {
    expect(throttleEffort(at(3, 0))).toBe(1);
  });

  it('is steady once it holds its notch', () => {
    expect(throttleEffort(at(3, targetSpeed(at(3, 0))))).toBe(CRUISING_EFFORT);
    expect(CRUISING_EFFORT).toBe(0.4);
  });

  it('is a wisp coasting with the notch at zero', () => {
    expect(throttleEffort(at(0, 1))).toBe(COASTING_EFFORT);
  });

  it('is a wisp while stopping to reverse', () => {
    expect(throttleEffort(at(2, 1, { pendingReverse: true }))).toBe(COASTING_EFFORT);
  });

  it('is full gaining speed in reverse', () => {
    expect(throttleEffort(at(2, -0.1, { direction: 'reverse' }))).toBe(1);
  });

  it('is steady, not full, when slowing toward a lower notch', () => {
    expect(throttleEffort(at(1, topSpeed))).toBe(CRUISING_EFFORT);
  });
});

describe('holdShort', () => {
  const running: ThrottleState = { direction: 'forward', notch: 5, speed: 1.5, pendingReverse: false };

  it('leaves a state under a positive limit untouched', () => {
    expect(holdShort(running, 2)).toBe(running);
    expect(holdShort(running, Infinity)).toBe(running);
  });

  it('caps a speed over the limit, keeping its sign', () => {
    expect(holdShort(running, 1).speed).toBe(1);
    const back: ThrottleState = { ...running, direction: 'reverse', speed: -1.5 };
    expect(holdShort(back, 1).speed).toBe(-1);
    expect(holdShort(back, 1).notch).toBe(5);
  });

  it('stands the engine and shuts the regulator at a limit of 0, keeping the direction', () => {
    const held = holdShort(running, 0);
    expect(held).toEqual({ direction: 'forward', notch: 0, speed: 0, pendingReverse: false });
    expect(throttlePhase(held)).toBe('stopped');
    expect(Object.is(held.speed, 0)).toBe(true);
  });

  it('carries out a pending reverse at a limit of 0', () => {
    const held = holdShort({ ...running, pendingReverse: true }, -0.1);
    expect(held.direction).toBe('reverse');
    expect(held.pendingReverse).toBe(false);
    expect(held.speed).toBe(0);
    expect(throttlePhase(held)).toBe('stopped');
  });
});
