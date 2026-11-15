/**
 * Coupling slack: how far each coupling behind the engine is stretched past
 * its rest gap. It opens when the engine speeds up in the direction it is
 * moving and relaxes back when the speed is steady or falling, each coupling
 * following the one in front with a short lag so the pull ripples down the
 * train. Pure; no rendering types.
 */
import { MAX_STEP_SECONDS } from './motion';
import { WAGON_COUNT } from './wagons';

/** Hard cap on a coupling's extra gap, in board units (rest gap 0.08 → at most 0.11). */
export const SLACK_MAX = 0.03;
/** Acceleration (cells/s²) at which a coupling's target reaches `SLACK_MAX`. */
export const SLACK_PULL_REFERENCE = 0.8;
/** Seconds; the first-order lag with which each coupling follows its source. */
export const SLACK_TIME_CONSTANT = 0.35;

export interface SlackConfig {
  readonly max: number;
  readonly pullReference: number;
  readonly timeConstant: number;
}

export const DEFAULT_SLACK_CONFIG: SlackConfig = {
  max: SLACK_MAX,
  pullReference: SLACK_PULL_REFERENCE,
  timeConstant: SLACK_TIME_CONSTANT,
};

/**
 * `speed` is the signed speed (cells/s) seen on the last stepped frame;
 * `pull` is the front coupling's target extension in `[0, max]`, kicked by
 * each forward gain in speed and decaying back to 0; `extraGaps[k]` is
 * coupling `k`'s extension in `[0, max]`, coupling 0 being engine → first
 * wagon. Frame state only — never stored.
 */
export interface SlackState {
  readonly speed: number;
  readonly pull: number;
  readonly extraGaps: readonly number[];
}

/** A train at rest with every coupling at its rest gap. */
export function createSlack(count = WAGON_COUNT): SlackState {
  return { speed: 0, pull: 0, extraGaps: new Array<number>(count).fill(0) };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * One frame: the engine moved `stepDistance` (signed) in `dt` seconds. `dt`
 * is capped at `MAX_STEP_SECONDS`, as `advanceDistance` caps it, so the speed
 * is exact on a returning tab.
 *
 * The pull is driven by the change in speed, not by one frame's
 * acceleration, so a start reads the same at any frame rate: it decays
 * towards 0 with `timeConstant`, and every forward gain in speed `Δv` of a
 * forward-moving engine raises it by `max · Δv / (pullReference ·
 * timeConstant)`, capped at `max`. A sustained acceleration of
 * `pullReference` therefore holds it at about `max`, and one pull-away from
 * rest to a cruising speed kicks it to `max` at once. Braking, coasting,
 * standing still and any movement in reverse (where the engine pushes the
 * wagons) raise nothing.
 *
 * The front coupling follows the pull, and each coupling behind eases towards
 * the already updated value of the one in front with the same
 * `timeConstant`, so the stretch arrives later and smaller down the train.
 * No wagon is ever pushed backwards to open a gap: the gaps in front of any
 * wagon may together grow by at most the engine's forward step this frame,
 * so a pull bigger than one step is taken up over the next few frames.
 *
 * A non-finite or non-positive `dt`, or a non-finite step, returns `state`
 * itself. Never mutates `state`; every gap stays in `[0, max]`.
 */
export function stepSlack(state: SlackState, stepDistance: number, dt: number, config: SlackConfig = DEFAULT_SLACK_CONFIG): SlackState {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(stepDistance)) return state;
  const step = Math.min(dt, MAX_STEP_SECONDS);
  const speed = stepDistance / step;
  // Only a forward-moving engine pulls; backing up pushes the wagons, so a
  // reverse speed-up stretches nothing.
  const gain = speed > 0 ? Math.max(0, speed - state.speed) : 0;
  const decay = Math.exp(-step / config.timeConstant);
  const blend = 1 - decay;
  const kick = gain > 0 ? (config.max * gain) / (config.pullReference * config.timeConstant) : 0;
  const pull = clamp(state.pull * decay + kick, 0, config.max);
  // How much further every gap in front of the next wagon may still open.
  let budget = Math.max(0, stepDistance);
  const next: number[] = [];
  state.extraGaps.forEach((current, k) => {
    const wanted = k === 0 ? pull : current + ((next[k - 1] ?? 0) - current) * blend;
    const value = clamp(Math.min(wanted, current + budget), 0, config.max);
    budget -= value - current;
    next.push(value);
  });
  return { speed, pull, extraGaps: next };
}

/**
 * How far each wagon really rolled this frame, signed: the engine's
 * `engineStep` less the growth of every coupling in front of the wagon, from
 * `before` to `after` (two `extraGaps`). While a coupling opens the wagons
 * behind it lag the engine, and while it closes they gain on it, so each
 * wagon's wheels turn by its own entry here rather than by the engine's step.
 * One entry per wagon in `after`; a missing `before` entry counts as 0.
 */
export function wagonSteps(engineStep: number, before: readonly number[], after: readonly number[]): number[] {
  let opened = 0;
  return after.map((gap, k) => {
    opened += gap - (before[k] ?? 0);
    return engineStep - opened;
  });
}
