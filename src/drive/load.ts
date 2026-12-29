/**
 * The load brain: how the train's weight and the slope under it change the
 * throttle's rates. Pure — no DOM, no renderer. The throttle reads its rates
 * from the `ThrottleConfig` it is given each call, so weight and gradient enter
 * only through `loadedConfig`; `throttle.ts` knows nothing of either.
 *
 * Worked numbers with the default throttle config (top speed 2, acceleration
 * 0.8, braking 1.2): the engine alone reaches top speed in 2.5 s and stops in
 * about 1.7 s. With three wagons (mass 1.75) acceleration is about 0.457, so
 * about 4.4 s to top speed, and braking about 0.686, so about 2.9 s to stop.
 * Each wagon weighs by its kind (open 0.25, brake van 0.30, tanker 0.40, loaded
 * coal 0.55): the goods train of coal, tanker and brake van is mass 2.25, so
 * acceleration 0.3556 gives about 5.6 s to top speed and braking 0.5333 about
 * 3.75 s to stop. The longest goods train (eight wagons, as `consistKinds(8)`
 * dresses them) is mass 4.25: acceleration 0.1882 gives about 10.6 s to top
 * speed and braking 0.2824 about 7.1 s to stop.
 */
import type { WagonKind } from '../track/wagons';
import type { Direction, ThrottleConfig } from './throttle';

export interface TrainLoad {
  /** Coupled wagons behind the engine. */
  readonly wagonCount: number;
  /**
   * What stands in each position behind the engine, from `consistKinds`; a
   * position with no entry is an empty open wagon. `wagonCount` says how many.
   */
  readonly kinds?: readonly WagonKind[];
  /**
   * Rise over run in the direction the train is moving: positive climbing,
   * negative descending, 0 level. Dimensionless (a 1-in-20 climb is 0.05).
   */
  readonly gradient: number;
}

/** Relative masses: the engine is the unit. */
export const LOCOMOTIVE_MASS = 1;
/** The empty open wagon, a quarter of the engine; the per-kind table starts from it. */
export const WAGON_MASS = 0.25;

/** Each kind of wagon's mass; adding a kind to `WagonKind` without one is a type error. */
export const WAGON_MASS_BY_KIND: Readonly<Record<WagonKind, number>> = {
  open: WAGON_MASS,
  coal: 0.55,
  tanker: 0.4,
  brake: 0.3,
};

/** A wagon's mass by kind; a missing or unknown kind weighs as an open wagon. */
export function wagonMass(kind: WagonKind | string | undefined): number {
  if (typeof kind === 'string' && Object.hasOwn(WAGON_MASS_BY_KIND, kind)) {
    return WAGON_MASS_BY_KIND[kind as WagonKind];
  }
  return WAGON_MASS;
}

/** Cells/s² of rate lost (uphill) or gained (downhill) per unit gradient. */
export const GRADIENT_PULL = 4;

/** The floor on acceleration, so a train on any hill still sets off. */
export const MIN_RATE = 0.1;

/** The floor on braking: above `MIN_RATE` so the longest stop stays inside the route window (`STOP_LOOKAHEAD`). */
export const MIN_BRAKING = 0.2;

/** Fraction of the notch's top speed lost per unit of climbing gradient (gained per unit of descent). */
export const GRADIENT_SPEED_LOSS = 4;
/** The slowest a steep climb takes a notch, as a fraction of its top speed. */
export const MIN_SPEED_FACTOR = 0.25;
/** The fastest a descent takes a notch, as a fraction of its top speed. */
export const MAX_SPEED_FACTOR = 1.2;

export function trainMass(load: TrainLoad): number {
  const count = Number.isFinite(load.wagonCount) && load.wagonCount >= 0 ? load.wagonCount : 0;
  let mass = LOCOMOTIVE_MASS;
  for (let i = 0; i < count; i += 1) mass += wagonMass(load.kinds?.[i]);
  return mass;
}

/**
 * `slope` is the track's rise over run in the loop's travel order under the
 * engine; a reversing train feels it the other way round. Never returns -0.
 */
export function travelGradient(slope: number, direction: Direction): number {
  if (!Number.isFinite(slope) || slope === 0) return 0;
  return direction === 'forward' ? slope : -slope;
}

function finiteGradient(load: TrainLoad): number {
  return Number.isFinite(load.gradient) ? load.gradient : 0;
}

/** Heavier is slower to gather speed; uphill slower still, downhill quicker. */
export function effectiveAcceleration(config: ThrottleConfig, load: TrainLoad): number {
  return Math.max(MIN_RATE, config.acceleration / trainMass(load) - GRADIENT_PULL * finiteGradient(load));
}

/** Heavier is slower to stop; uphill quicker to stop, downhill runs on. */
export function effectiveBraking(config: ThrottleConfig, load: TrainLoad): number {
  return Math.max(MIN_BRAKING, config.braking / trainMass(load) + GRADIENT_PULL * finiteGradient(load));
}

/** What a held notch's top speed is scaled by on `gradient`: below 1 climbing, above 1 descending; 1 on the flat or for a non-finite gradient. */
export function gradeSpeedFactor(gradient: number): number {
  if (!Number.isFinite(gradient)) return 1;
  return Math.min(MAX_SPEED_FACTOR, Math.max(MIN_SPEED_FACTOR, 1 - GRADIENT_SPEED_LOSS * gradient));
}

/** A new config with the loaded rates; never mutates its inputs. */
export function loadedConfig(config: ThrottleConfig, load: TrainLoad): ThrottleConfig {
  return {
    ...config,
    topSpeed: config.topSpeed * gradeSpeedFactor(finiteGradient(load)),
    acceleration: effectiveAcceleration(config, load),
    braking: effectiveBraking(config, load),
  };
}
