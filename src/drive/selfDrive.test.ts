import { describe, expect, it } from 'vitest';
import { END_WAIT_SECONDS, SELF_DRIVE_NOTCH, SELF_DRIVE_OFF, type SelfDriveState, startSelfDrive, stepSelfDrive } from './selfDrive';
import { applyAction, createThrottle, holdShort, MAX_STEP_SECONDS, stepThrottle, type ThrottleState } from './throttle';

const apply = (throttle: ThrottleState, actions: readonly Parameters<typeof applyAction>[1][]): ThrottleState => actions.reduce((t, a) => applyAction(t, a), throttle);

/** Runs on a line of `room` squares, held at its ends as the game holds it, for `seconds`. */
function run(room: number, seconds: number): { state: SelfDriveState; reverses: number; moved: number } {
  let { state, actions } = startSelfDrive();
  let throttle = apply(createThrottle(), actions);
  let at = 0;
  let moved = 0;
  let reverses = 0;
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    throttle = stepThrottle(throttle, dt);
    const left = throttle.direction === 'forward' ? room - at : at;
    throttle = holdShort(throttle, left <= 1e-6 ? 0 : Math.sqrt(2 * 1.2 * left));
    const step = Math.min(Math.abs(throttle.speed) * dt, Math.max(0, left)) * Math.sign(throttle.speed);
    at += step;
    moved += Math.abs(step);
    ({ state, actions } = stepSelfDrive(state, { dt, throttle }));
    if (actions.includes('reverse')) reverses += 1;
    throttle = apply(throttle, actions);
  }
  return { state, reverses, moved };
}

describe('selfDrive', () => {
  it('sets off at its notch', () => {
    const { state, actions } = startSelfDrive();
    expect(state.on).toBe(true);
    expect(apply(createThrottle(), actions).notch).toBe(SELF_DRIVE_NOTCH);
  });

  it('waits at the end, then reverses and goes', () => {
    const stopped = createThrottle();
    let state: SelfDriveState = { ...startSelfDrive().state, leg: 3 };
    let frames = 0;
    let out = stepSelfDrive(state, { dt: 1 / 60, throttle: stopped });
    while (out.actions.length === 0 && frames < 600) {
      state = out.state;
      frames += 1;
      out = stepSelfDrive(state, { dt: 1 / 60, throttle: stopped });
    }
    expect(frames / 60).toBeCloseTo(END_WAIT_SECONDS, 1);
    expect(out.actions).toEqual(['reverse', 'notch-up', 'notch-up']);
  });

  it('runs up and down a line, and stays on', () => {
    const out = run(5, 40);
    expect(out.reverses).toBeGreaterThanOrEqual(3);
    expect(out.moved).toBeGreaterThan(15);
    expect(out.state.on).toBe(true);
  });

  it('never reverses on a loop', () => {
    expect(run(1e6, 40).reverses).toBe(0);
  });

  it('turns itself off on track with no room, with no endless flipping', () => {
    const out = run(0, 40);
    expect(out.state.on).toBe(false);
    expect(out.reverses).toBe(1);
  });

  it('does nothing once the player has taken over', () => {
    expect(stepSelfDrive(SELF_DRIVE_OFF, { dt: 1, throttle: createThrottle() })).toEqual({ state: SELF_DRIVE_OFF, actions: [] });
  });

  it('sets off again after a rest at the notch it had', () => {
    let state: SelfDriveState = { ...startSelfDrive().state, notch: 4, leg: 3 };
    let out = stepSelfDrive(state, { dt: MAX_STEP_SECONDS, throttle: createThrottle() });
    for (let i = 0; i < 100 && out.actions.length === 0; i += 1) {
      state = out.state;
      out = stepSelfDrive(state, { dt: MAX_STEP_SECONDS, throttle: createThrottle() });
    }
    expect(out.actions).toEqual(['reverse', 'notch-up', 'notch-up', 'notch-up', 'notch-up']);
    expect(out.state.notch).toBe(4);
  });

  it('caps a long frame', () => {
    const out = stepSelfDrive({ ...startSelfDrive().state, leg: 3 }, { dt: 60, throttle: createThrottle() });
    expect(out.actions).toEqual([]);
    expect(out.state.wait).toBe(MAX_STEP_SECONDS);
  });
});
