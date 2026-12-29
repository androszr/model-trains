/**
 * How many stars a delivery earns, pure: one for arriving, one for stopping by the flag, one for being
 * quick. A star is only ever added, never taken. Quick is measured against `parSeconds`, one clean
 * full-speed run with one stop, on the loaded train and flat track.
 */
import { LEAD_SQUARES, REST_SLACK } from './stopZone';
import { type Direction, MAX_STEP_SECONDS, type ThrottleConfig } from './throttle';

/** A ride this many times par still counts as quick. */
export const QUICK_FACTOR = 1.3;

export type Stars = 1 | 2 | 3;

/**
 * The time to run `distance` from a standstill to a standstill: up to `config.topSpeed`, hold it, brake.
 * A run too short to reach top speed only speeds up and brakes. A distance or rate that makes no sense
 * gives `Infinity`, which is never beaten.
 */
export function parSeconds(distance: number, config: ThrottleConfig): number {
  const { topSpeed: v, acceleration: a, braking: b } = config;
  if (!Number.isFinite(distance) || distance <= 0 || !(v > 0) || !(a > 0) || !(b > 0)) return Number.POSITIVE_INFINITY;
  const ramps = (v * v) / (2 * a) + (v * v) / (2 * b);
  if (distance >= ramps) return distance / v + v / (2 * a) + v / (2 * b);
  return Math.sqrt(2 * distance * (1 / a + 1 / b));
}

export function quick(seconds: number, par: number): boolean {
  return Number.isFinite(par) && seconds <= QUICK_FACTOR * par;
}

export function starsFor({ byFlag, seconds, par }: { byFlag: boolean; seconds: number; par: number }): Stars {
  return (1 + (byFlag ? 1 : 0) + (quick(seconds, par) ? 1 : 0)) as Stars;
}

export interface FlagRide {
  /** The front of the train and the flag, along the main route. */
  readonly nose: number;
  readonly mark: number;
  readonly direction: Direction;
  /** The asked platform along the main route. */
  readonly platform: { readonly start: number; readonly end: number };
  /** The whole main route: where it begins (behind the start of an open one is negative) and its length. */
  readonly routeStart: number;
  readonly length: number;
  readonly closed: boolean;
}

/**
 * Squares of track from the front of the train to the flag, the way the train is facing. A train already
 * beside its target has to leave and come back: once round a loop, or to the end of a line and back.
 */
export function flagDistance(ride: FlagRide): number {
  const sign = ride.direction === 'forward' ? 1 : -1;
  const beside = ride.nose >= ride.platform.start - LEAD_SQUARES && ride.nose <= ride.platform.end + REST_SLACK;
  if (ride.closed) {
    if (!(ride.length > 0)) return Number.POSITIVE_INFINITY;
    const way = (((sign * (ride.mark - ride.nose)) % ride.length) + ride.length) % ride.length;
    return beside && way < ride.platform.end - ride.platform.start + LEAD_SQUARES ? way + ride.length : way;
  }
  const gap = Math.abs(ride.mark - ride.nose);
  if (!beside) return gap;
  const toEnd = sign > 0 ? ride.routeStart + ride.length - ride.nose : ride.nose - ride.routeStart;
  return 2 * Math.max(0, toEnd) + gap;
}

export interface RideClock {
  readonly seconds: number;
  /** The way to the flag when the train first moved; `null` until then. */
  readonly distance: number | null;
}

export const NEW_RIDE_CLOCK: RideClock = { seconds: 0, distance: null };

/**
 * One frame of the ride's clock: it starts with the first movement after a wish is set, then counts the
 * capped frame time. Whoever holds it stops calling while building or hidden, and starts a new one with a
 * new wish.
 */
export function stepRideClock(clock: RideClock, dt: number, speed: number, distanceNow: () => number): RideClock {
  if (clock.distance === null && speed === 0) return clock;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_STEP_SECONDS) : 0;
  return { seconds: clock.seconds + step, distance: clock.distance ?? distanceNow() };
}
