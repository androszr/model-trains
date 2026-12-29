/**
 * The forgiving stop rule, pure: where pressing STOP (or just coming to rest) delivers, when the train
 * has gone too far, and when it is not there yet. Any vehicle beside the platform counts as there, so a
 * long train with only its end beside it has arrived. Every distance is along the route window, which
 * moves, so the zone is worked out afresh each frame and never kept. The train's nose is the engine's
 * front whichever way it runs, so backing into the zone is the same as driving into it.
 */
import { STOP_MARK_INSET } from './stopScore';
import type { Direction } from './throttle';

/** Where the zone starts, this far before the platform, when no tunnel says otherwise. */
export const LEAD_SQUARES = 3;
/** A tunnel ending this near before the platform starts the zone at its far end. */
export const TUNNEL_REACH = 6;
/** A train that rests this far past the platform has still arrived. */
export const REST_SLACK = 0.5;
/** Further past than this and the train is simply on its way round again. */
export const OVERSHOOT_REACH = 8;

export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface StopZone {
  readonly from: number;
  /** Where the platform itself starts. */
  readonly start: number;
  readonly to: number;
  /** Where the front of the train is meant to stop. */
  readonly mark: number;
}

export function noseAt(distance: number, engineLength: number): number {
  return distance + engineLength / 2;
}

export function zone(platform: Span, tunnels: readonly Span[] = []): StopZone {
  const ends = tunnels.map((t) => t.end).filter((end) => end <= platform.start && platform.start - end <= TUNNEL_REACH);
  return {
    from: ends.length > 0 ? Math.max(...ends) : platform.start - LEAD_SQUARES,
    start: platform.start,
    to: platform.end,
    mark: platform.end - STOP_MARK_INSET,
  };
}

/** The zone of the platform span nearest the nose (a short loop can hold two), or `null` with none in view. */
export function nearestZone(platforms: readonly Span[], tunnels: readonly Span[], nose: number): StopZone | null {
  let best: StopZone | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const platform of platforms) {
    const found = zone(platform, tunnels);
    const gap = Math.max(found.from - nose, nose - found.to, 0);
    if (gap < bestGap) {
      best = found;
      bestGap = gap;
    }
  }
  return best;
}

export type Side = 'before' | 'in' | 'after';

export function sideOf(at: StopZone, nose: number): Side {
  return nose < at.from ? 'before' : nose > at.to ? 'after' : 'in';
}

export interface StopState {
  /** True once the nose has been outside the zone: a train may start beside its target. */
  readonly armed: boolean;
  /** STOP was pressed in the zone: the rest, wherever braking ends, delivers. */
  readonly pressed: boolean;
  /** The train has been in the armed zone and has not run far from it since. */
  readonly entered: boolean;
  readonly speed: number;
}

export const NEW_STOP: StopState = { armed: false, pressed: false, entered: false, speed: 0 };

export interface StopFrame {
  readonly zone: StopZone | null;
  readonly nose: number;
  readonly speed: number;
  readonly notch: number;
  readonly direction: Direction;
  /** Some vehicle of the train is beside the platform. */
  readonly beside?: boolean;
}

export interface StopStep {
  readonly state: StopState;
  readonly delivered: boolean;
  /** Pressing STOP now delivers. */
  readonly inNow: boolean;
  /** The train has run out of the far side of the zone. */
  readonly tooFar: boolean;
}

export function stepStop(state: StopState, frame: StopFrame): StopStep {
  const { zone: at, nose, speed, notch, direction } = frame;
  const side = at ? sideOf(at, nose) : null;
  const beside = at !== null && frame.beside === true;
  const inside = side === 'in' || beside;
  const armed = state.armed || (side !== null && !inside);
  let entered = state.entered || (armed && inside);
  if (at && (nose > at.to + OVERSHOOT_REACH || nose < at.from - OVERSHOOT_REACH)) entered = false;
  const still = speed === 0 && notch === 0;
  const rested = still && state.speed !== 0;
  const onTarget = at !== null && (beside || (nose >= at.from && nose <= at.to + REST_SLACK));
  const delivered = (state.pressed && still) || (rested && armed && onTarget);
  const past = !beside && (direction === 'forward' ? side === 'after' : side === 'before');
  return {
    state: { armed, pressed: state.pressed, entered, speed },
    delivered,
    inNow: armed && inside && speed !== 0,
    tooFar: entered && past && !state.pressed && !delivered,
  };
}

/** A press of the driving bar: GO, Back or a faster notch forgets a held STOP. */
export function pressStop(
  state: StopState,
  press: 'go' | 'stop' | 'back' | 'notch-up' | 'notch-down',
  at: StopZone | null,
  nose: number,
  beside = false,
): StopState {
  if (press === 'go' || press === 'back' || press === 'notch-up') return { ...state, pressed: false };
  if (press === 'stop' && state.armed && at && (beside || sideOf(at, nose) === 'in')) return { ...state, pressed: true };
  return state;
}
