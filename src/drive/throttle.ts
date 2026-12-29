/**
 * The throttle: which way the engine is set, which notch is chosen, and the
 * speed it actually has, eased toward that notch a frame at a time. Pure — no
 * DOM, no renderer; state in, new state out.
 *
 * Units: speeds are board cells per second (`CELL_SIZE` is 1, so a cell is one
 * board unit), accelerations cells per second squared. `speed` is signed:
 * positive is the loop's travel order (the locomotive's forward), negative
 * the other way. `src/app.ts` reads `speed` once per frame and hands it to the
 * locomotive's advance; nothing else about the throttle leaves this folder.
 */

/** Notches in each direction; notch 0 is stop. */
export const NOTCH_COUNT = 5;

/**
 * The longest single step `stepThrottle` counts, in seconds. A frame longer
 * than this (the tab was hidden) is treated as this long, so the engine never
 * lurches to a new speed.
 */
export const MAX_STEP_SECONDS = 0.1;

export type Direction = 'forward' | 'reverse';
export type ThrottleAction = 'notch-up' | 'notch-down' | 'stop' | 'reverse';
export type ThrottlePhase = 'stopped' | 'running' | 'braking' | 'reversing';

export interface ThrottleConfig {
  /** Notches in each direction. */
  readonly notchCount: number;
  /** Speed at the top notch, cells/s. */
  readonly topSpeed: number;
  /** How fast speed rises toward a higher notch, cells/s². */
  readonly acceleration: number;
  /** How fast speed falls toward a lower notch or a stop, cells/s². */
  readonly braking: number;
}

/**
 * Top notch ≈ 2 cells/s (a lap of the 64-piece bent loop, ≈ 67.4 cells, in
 * ≈ 34 s); 0 → top in 2.5 s; top → 0 in ≈ 1.7 s.
 */
export const DEFAULT_THROTTLE_CONFIG: ThrottleConfig = {
  notchCount: NOTCH_COUNT,
  topSpeed: 2,
  acceleration: 0.8,
  braking: 1.2,
};

export interface ThrottleState {
  readonly direction: Direction;
  /** The chosen notch, `0 … notchCount`. */
  readonly notch: number;
  /** The actual signed speed, cells/s. */
  readonly speed: number;
  /** A reverse asked for while moving: the engine stops first, then flips. */
  readonly pendingReverse: boolean;
}

/** Stopped, facing forward — every visit starts here; nothing is saved. */
export function createThrottle(): ThrottleState {
  return { direction: 'forward', notch: 0, speed: 0, pendingReverse: false };
}

export function notchUp(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): ThrottleState {
  return { ...s, notch: Math.min(s.notch + 1, config.notchCount) };
}

export function notchDown(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): ThrottleState {
  return { ...s, notch: Math.max(Math.min(s.notch - 1, config.notchCount), 0) };
}

/** Notch 0 and no pending reverse; the direction is kept. */
export function stop(s: ThrottleState): ThrottleState {
  return { ...s, notch: 0, pendingReverse: false };
}

/**
 * Pressed again while a reverse is pending, cancels it. Stopped, flips the
 * direction at once (notch kept). Moving, asks for a reverse: the target
 * becomes 0 until the engine stops, then `stepThrottle` flips it.
 */
export function reverse(s: ThrottleState): ThrottleState {
  if (s.pendingReverse) return { ...s, pendingReverse: false };
  if (s.speed === 0) return { ...s, direction: s.direction === 'forward' ? 'reverse' : 'forward' };
  return { ...s, pendingReverse: true };
}

export function applyAction(
  s: ThrottleState,
  action: ThrottleAction,
  config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG,
): ThrottleState {
  switch (action) {
    case 'notch-up':
      return notchUp(s, config);
    case 'notch-down':
      return notchDown(s, config);
    case 'stop':
      return stop(s);
    case 'reverse':
      return reverse(s);
  }
}

/** The signed speed the engine is heading for. */
export function targetSpeed(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): number {
  if (s.pendingReverse || s.notch === 0 || config.notchCount <= 0) return 0;
  const sign = s.direction === 'forward' ? 1 : -1;
  return sign * (s.notch / config.notchCount) * config.topSpeed;
}

/**
 * Eases `speed` toward the target by `acceleration` (gaining speed) or
 * `braking` (losing it) times the frame time, capped at `MAX_STEP_SECONDS`,
 * never passing the target. A pending reverse flips once speed reaches 0.
 * A `dt` that is not finite or not positive returns `s` unchanged.
 */
export function stepThrottle(
  s: ThrottleState,
  dt: number,
  config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG,
): ThrottleState {
  if (!Number.isFinite(dt) || dt <= 0) return s;
  const step = Math.min(dt, MAX_STEP_SECONDS);
  const target = targetSpeed(s, config);
  const gaining =
    Math.abs(target) > Math.abs(s.speed) && (s.speed === 0 || Math.sign(target) === Math.sign(s.speed));
  const delta = (gaining ? config.acceleration : config.braking) * step;
  const gap = target - s.speed;
  // Landing exactly on the target, never past it; `|| 0` folds −0 into 0.
  const speed = (Math.abs(gap) <= delta ? target : s.speed + Math.sign(gap) * delta) || 0;
  if (s.pendingReverse && speed === 0) {
    return {
      ...s,
      speed: 0,
      direction: s.direction === 'forward' ? 'reverse' : 'forward',
      pendingReverse: false,
    };
  }
  return { ...s, speed };
}

/**
 * Holds the engine short of a buffer stop: a speed above `limit` (cells/s, in
 * either direction) is cut to it. At a limit of 0 or less the engine stands,
 * the regulator is shut (notch 0) and a pending reverse is carried out. A
 * state already under a positive limit comes back as the same object.
 */
export function holdShort(s: ThrottleState, limit: number): ThrottleState {
  if (limit > 0) {
    if (Math.abs(s.speed) <= limit) return s;
    return { ...s, speed: Math.sign(s.speed) * limit };
  }
  const direction: Direction = s.pendingReverse ? (s.direction === 'forward' ? 'reverse' : 'forward') : s.direction;
  return { ...s, speed: 0, notch: 0, direction, pendingReverse: false };
}

export function throttlePhase(s: ThrottleState): ThrottlePhase {
  if (s.pendingReverse) return 'reversing';
  if (s.notch === 0 && s.speed === 0) return 'stopped';
  if (s.notch === 0) return 'braking';
  return 'running';
}

/** Effort while coasting or braking: a wisp. */
export const COASTING_EFFORT = 0.15;
/** Effort while holding a notch (or slowing toward a lower one): steady, not straining. */
export const CRUISING_EFFORT = 0.4;
const EFFORT_EPSILON = 1e-6;

/**
 * How hard the engine is working, in `[0, 1]`: 0 when stopped, a wisp
 * (`COASTING_EFFORT`) while braking, stopping to reverse or coasting with the
 * notch at zero, 1 while its speed is still climbing toward the chosen notch,
 * and a steady `CRUISING_EFFORT` otherwise. Reads the state; changes nothing.
 */
export function throttleEffort(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): number {
  const phase = throttlePhase(s);
  if (phase === 'stopped') return 0;
  if (phase === 'braking' || phase === 'reversing') return COASTING_EFFORT;
  const target = targetSpeed(s, config);
  const gaining =
    Math.abs(target) - Math.abs(s.speed) > EFFORT_EPSILON && (s.speed === 0 || Math.sign(target) === Math.sign(s.speed));
  return gaining ? 1 : CRUISING_EFFORT;
}

/** The readout's text: "Stopped", "Braking", "Stopping to reverse" or "Forward · notch 3 of 5". */
export function describeThrottle(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): string {
  switch (throttlePhase(s)) {
    case 'stopped':
      return 'Stopped';
    case 'braking':
      return 'Braking';
    case 'reversing':
      return 'Stopping to reverse';
    case 'running':
      return `${s.direction === 'forward' ? 'Forward' : 'Reverse'} · notch ${s.notch} of ${config.notchCount}`;
  }
}
