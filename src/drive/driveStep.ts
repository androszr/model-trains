/**
 * One frame of the train's movement as a pure function: the throttle's step,
 * the cap that eases it to a halt short of a buffer stop, and the move along
 * the route. `src/app.ts` calls it, so the tests drive the code the frame
 * loop runs.
 */
import { approachLimit, advanceAlong } from '../track/motion';
import { descentAhead, roomToBuffer } from '../track/bufferStops';
import type { TrainRoute } from '../track/route';
import type { TurnoutSettings } from '../track/turnouts';
import { effectiveBraking, loadedConfig, travelGradient, type TrainLoad } from './load';
import { holdShort, stepThrottle, type Direction, type ThrottleConfig, type ThrottleState } from './throttle';

export interface TrainStepInput {
  readonly throttle: ThrottleState;
  readonly route: TrainRoute;
  /** The engine's distance in the route window. */
  readonly distance: number;
  readonly dt: number;
  readonly config: ThrottleConfig;
  readonly settings: TurnoutSettings;
  /** How far the train reaches behind and in front of the engine. */
  readonly behind: number;
  readonly ahead: number;
  /**
   * The braking the buffer-stop cap plans the stop with; defaults to `config.braking`.
   * `frameConfig` gives the weakest the train will have on the way to the end of the window.
   */
  readonly approachBraking?: number;
}

export interface TrainStepResult {
  readonly throttle: ThrottleState;
  /** The engine's distance in the re-based window. */
  readonly distance: number;
  /** The step the route really allowed. */
  readonly moved: number;
  /** The step the throttle asked for; it differs from `moved` only when the route's safety clamp engaged. */
  readonly asked: number;
}

/** Steps the throttle, holds it short of a buffer stop, and moves the train along the route. */
export function stepTrain(input: TrainStepInput): TrainStepResult {
  const { route, distance, dt, config, settings, behind, ahead } = input;
  let throttle = stepThrottle(input.throttle, dt, config);
  const heading = throttle.direction === 'forward' ? 1 : -1;
  throttle = holdShort(throttle, approachLimit(roomToBuffer(route, distance, behind, ahead, heading), input.approachBraking ?? config.braking, dt));
  const asked = advanceAlong(distance, throttle.speed, dt) - distance;
  const ran = route.advance(distance, asked, settings, behind, ahead);
  return { throttle, distance: ran.distance, moved: ran.moved, asked };
}

/** What the frame hands the throttle: the gradient under the engine, the loaded config and the braking to plan a stop with. */
export interface FrameConfig {
  readonly gradient: number;
  readonly config: ThrottleConfig;
  readonly approachBraking: number;
}

/**
 * The frame's loaded config from the slope under the engine. The stop short of
 * a buffer stop is planned with the weakest brakes between the engine and the
 * end of the window (the steepest descent ahead), never more than the braking
 * the train has now, so following the cap never asks for more than it has.
 */
export function frameConfig(
  base: ThrottleConfig,
  load: Omit<TrainLoad, 'gradient'>,
  route: TrainRoute | null,
  distance: number,
  direction: Direction,
): FrameConfig {
  const gradient = travelGradient(route ? route.gradeAt(distance) : 0, direction);
  const config = loadedConfig(base, { ...load, gradient });
  if (!route) return { gradient, config, approachBraking: config.braking };
  const worst = Math.min(gradient, descentAhead(route, distance, direction === 'forward' ? 1 : -1));
  const approachBraking = Math.min(config.braking, effectiveBraking(base, { ...load, gradient: worst }));
  return { gradient, config, approachBraking };
}
