/**
 * The train keeping going after GO: it rests a moment where the rails end (the buffer stop has shut the
 * regulator), then comes back, until the player stops it. A loop never ends, so it just goes round. Pure: the app applies the actions to the throttle.
 */
import { MAX_STEP_SECONDS, type ThrottleAction, type ThrottleState } from './throttle';

export const SELF_DRIVE_NOTCH = 2;
export const END_WAIT_SECONDS = 1.5;
/** A leg that moved less than this, in squares, had no room to run in. */
export const NO_ROOM_SQUARES = 0.1;

export interface SelfDriveState {
  readonly on: boolean;
  /** Seconds rested at this end. */
  readonly wait: number;
  /** Squares run since it last set off. */
  readonly leg: number;
  /** Legs in a row with no room to run. */
  readonly stuck: number;
  /** The notch to set off with again after the rest at an end. */
  readonly notch: number;
}

/** Not driving itself: every visit starts here. */
export const SELF_DRIVE_OFF: SelfDriveState = { on: false, wait: 0, leg: 0, stuck: 0, notch: 0 };

const setOff = (notch: number): ThrottleAction[] => new Array<ThrottleAction>(notch).fill('notch-up');

/** On from a standstill, with the notches that set the train off. */
export function startSelfDrive(): { state: SelfDriveState; actions: readonly ThrottleAction[] } {
  return { state: { ...SELF_DRIVE_OFF, on: true, notch: SELF_DRIVE_NOTCH }, actions: setOff(SELF_DRIVE_NOTCH) };
}

/** One frame, after the throttle's step: `throttle` is what that step left. */
export function stepSelfDrive(state: SelfDriveState, input: { dt: number; throttle: ThrottleState }): { state: SelfDriveState; actions: readonly ThrottleAction[] } {
  const { dt, throttle } = input;
  if (!state.on || !Number.isFinite(dt) || dt <= 0) return { state, actions: [] };
  const step = Math.min(dt, MAX_STEP_SECONDS);
  if (throttle.notch !== 0 || throttle.speed !== 0) {
    return { state: { ...state, wait: 0, leg: state.leg + Math.abs(throttle.speed) * step }, actions: [] };
  }
  let { stuck } = state;
  // The first frame of a rest judges the leg that just ended.
  if (state.wait === 0) {
    stuck = state.leg < NO_ROOM_SQUARES ? stuck + 1 : 0;
    if (stuck >= 2) return { state: SELF_DRIVE_OFF, actions: [] };
  }
  const wait = state.wait + step;
  if (wait < END_WAIT_SECONDS) return { state: { ...state, wait, stuck }, actions: [] };
  return { state: { on: true, wait: 0, leg: 0, stuck, notch: state.notch }, actions: ['reverse', ...setOff(state.notch)] };
}
