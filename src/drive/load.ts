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
 */
import type { Direction, ThrottleConfig } from './throttle';

export interface TrainLoad {
  /** Coupled wagons behind the engine. */
  readonly wagonCount: number;
  /**
   * Rise over run in the direction the train is moving: positive climbing,
   * negative descending, 0 level. Dimensionless (a 1-in-20 climb is 0.05).
   */
  readonly gradient: number;
}

/** Relative masses: the engine is the unit, each wagon a quarter of it. */
export const LOCOMOTIVE_MASS = 1;
export const WAGON_MASS = 0.25;

/** Cells/s² of rate lost (uphill) or gained (downhill) per unit gradient. */
export const GRADIENT_PULL = 4;

/** The floor on either rate, so a train on any hill still sets off and stops. */
export const MIN_RATE = 0.1;

export function trainMass(load: TrainLoad): number {
  const count = Number.isFinite(load.wagonCount) && load.wagonCount >= 0 ? load.wagonCount : 0;
  return LOCOMOTIVE_MASS + WAGON_MASS * count;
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
  return Math.max(MIN_RATE, config.braking / trainMass(load) + GRADIENT_PULL * finiteGradient(load));
}

/** A new config with the loaded rates; never mutates its inputs. */
export function loadedConfig(config: ThrottleConfig, load: TrainLoad): ThrottleConfig {
  return {
    ...config,
    acceleration: effectiveAcceleration(config, load),
    braking: effectiveBraking(config, load),
  };
}
