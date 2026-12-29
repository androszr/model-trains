/**
 * Less waiting, pure: the train hurries along the open track and is back at its old speed before the place
 * it stops. Notches keep their meaning near a station, so pressing STOP by the flag works as it did. The
 * crossings hurry with it, and the quick star's time to beat is worked out with the same speeds.
 */
import { MAX_STEP_SECONDS as CROSSING_STEP_SECONDS } from '../track/motion';
import { stepTraffic, type Traffic } from '../track/cars';
import { type CrossingState, stepCrossing } from '../track/crossings';
import { GO_NOTCH } from './driveBar';
import { QUICK_FACTOR } from './stars';
import { LEAD_SQUARES, OVERSHOOT_REACH, type Span, zone } from './stopZone';
import { createThrottle, type Direction, MAX_STEP_SECONDS, stepThrottle, type ThrottleConfig, type ThrottleState } from './throttle';

/** How fast the speed rises and falls while hurrying, squares/s². */
export const PACE_RATE = 4;
/** The last squares before the mark are run at the notch's own speed. */
export const FINE_SQUARES = 2;
/** Slowing is planned to be done this much early. */
export const PACE_MARGIN = 0.25;

/** Signed squares ahead the way the train runs; `<= 0` is already there, `null` is no stop ahead. */
export interface Ahead {
  readonly toZone: number | null;
  readonly toFine: number | null;
}

export const NOTHING_AHEAD: Ahead = { toZone: null, toFine: null };

/** The notch's own speed: the one it has near a stop. */
function fineSpeed(notch: number, loaded: ThrottleConfig): number {
  return loaded.notchCount > 0 ? (notch / loaded.notchCount) * loaded.topSpeed : 0;
}

/** The speed to hold: fast in the open, slower from the stop zone, the notch's own speed by the mark. */
export function paceTarget(notch: number, loaded: ThrottleConfig, { toZone, toFine }: Ahead): number {
  const fine = fineSpeed(notch, loaded);
  // Slower stays slow.
  if (notch <= 1) return fine;
  const approach = 2 * fine;
  let target = ((notch + 5) * loaded.topSpeed) / 2;
  const within = (speed: number, squares: number): number => Math.sqrt(speed * speed + 2 * PACE_RATE * Math.max(0, squares - PACE_MARGIN));
  if (toZone !== null) target = Math.min(target, toZone <= 0 ? approach : within(approach, toZone));
  if (toFine !== null) target = Math.min(target, toFine <= 0 ? fine : within(fine, toFine));
  return target;
}

export interface Paced {
  readonly config: ThrottleConfig;
  readonly approachBraking: number;
}

export interface PaceFrame {
  /** The leg hurries. */
  readonly on: boolean;
  readonly notch: number;
  readonly speed: number;
  readonly ahead: Ahead;
}

/**
 * The frame's loaded config with the hurrying laid over it. Faster than GO's own speed (or the chosen
 * notch's, when higher) the train brakes at `PACE_RATE`; at or under it everything is as loaded, so a STOP
 * from there rolls exactly as far as it always has.
 */
export function pacedConfig(frame: Paced, { on, notch, speed, ahead }: PaceFrame): Paced {
  const loaded = frame.config;
  const v = fineSpeed(notch, loaded);
  const target = on && notch > 1 ? paceTarget(notch, loaded, ahead) : v;
  const fast = Math.abs(speed) > fineSpeed(Math.max(notch, GO_NOTCH), loaded) + 1e-9;
  const hurry = target > v + 1e-9;
  const config: ThrottleConfig = {
    ...loaded,
    ...(hurry ? { topSpeed: (target * loaded.notchCount) / notch, acceleration: PACE_RATE } : {}),
    ...(fast ? { braking: PACE_RATE } : {}),
  };
  return { config, approachBraking: fast ? PACE_RATE : frame.approachBraking };
}

/**
 * What is ahead of the engine's front for one station: the nearest of its platform spans not yet run past.
 * `beside` (some vehicle is beside the platform) is already there, so the train never speeds up while a
 * STOP can count. `entered` (the stop rule has had the train in the zone) keeps the notch's own speed after
 * an overshoot until the front is `OVERSHOOT_REACH` past, so "Too far!" stays long enough to be read.
 */
export function aheadOfStop(platforms: readonly Span[], tunnels: readonly Span[], nose: number, direction: Direction, beside: boolean, entered = false): Ahead {
  if (beside) return { toZone: 0, toFine: 0 };
  let best: Ahead = NOTHING_AHEAD;
  for (const platform of platforms) {
    const at = zone(platform, tunnels);
    const forward = direction === 'forward';
    const past = forward ? nose - at.to : at.from - nose;
    if (past > 0) {
      if (entered && past <= OVERSHOOT_REACH) return { toZone: 0, toFine: 0 };
      continue;
    }
    const toZone = forward ? at.from - nose : nose - at.to;
    if (best.toZone !== null && toZone >= best.toZone) continue;
    best = { toZone, toFine: forward ? at.mark - FINE_SQUARES - nose : nose - (at.mark + FINE_SQUARES) };
  }
  return best;
}

/**
 * The end of the rails as one more place to be slow before: at the notch's own speed by where the usual
 * buffer-stop cap starts to bite, so arriving there never drops the speed in one go.
 */
export function beforeBuffer(ahead: Ahead, room: number, notch: number, frame: Paced): Ahead {
  if (!Number.isFinite(room) || !(frame.approachBraking > 0)) return ahead;
  const v = fineSpeed(notch, frame.config);
  const toFine = room - (v * v) / (2 * frame.approachBraking);
  return { toZone: ahead.toZone, toFine: ahead.toFine === null ? toFine : Math.min(ahead.toFine, toFine) };
}

/** How much faster than its old top speed the train runs: the crossings move that much faster too. */
export function crossingHaste(speed: number): number {
  return Number.isFinite(speed) ? Math.max(1, Math.abs(speed) / 2) : 1;
}

/**
 * The speed the crossings and cars hurry by. A train setting off gathers speed so fast that its speed now
 * says too little: BACK can put a crossing just ahead of it. So on a hurrying leg it is the speed the train
 * is set to reach, `config` being the paced one, and once it is slowing for a stop, its real speed. At
 * Slower's notch or with the throttle shut, and on a gentle leg, it is the real speed.
 */
export function crossingSpeed(speed: number, notch: number, config: ThrottleConfig, hurrying: boolean): number {
  return hurrying && notch > 1 ? Math.max(fineSpeed(notch, config), Math.abs(speed)) : speed;
}

/**
 * One frame of a crossing, its lead and arms hurried; taken in steps so a slow frame does not leave the arms
 * behind. The lamps go on flashing in real time.
 */
export function hurryCrossing(state: CrossingState, wanted: boolean, dt: number, speed: number): CrossingState {
  const frame = Number.isFinite(dt) && dt > 0 ? Math.min(dt, CROSSING_STEP_SECONDS) : 0;
  let left = frame * crossingHaste(speed);
  let next = stepCrossing(state, wanted, Math.min(left, CROSSING_STEP_SECONDS));
  for (left -= CROSSING_STEP_SECONDS; left > 1e-9; left -= CROSSING_STEP_SECONDS) {
    next = stepCrossing(next, wanted, Math.min(left, CROSSING_STEP_SECONDS));
  }
  return next.warning === null ? next : { ...next, flash: (state.flash ?? state.warning ?? 0) + frame };
}

/**
 * One frame of the road. While a fast train has a crossing closing, the cars move as much faster as the
 * barriers do, so a car already over its stop line is off the rails before the train arrives.
 */
export function hurryTraffic(
  traffic: Traffic,
  dt: number,
  stops: Parameters<typeof stepTraffic>[2],
  roadLength: number,
  speed: number,
  closing: boolean,
): Traffic {
  const frame = Number.isFinite(dt) && dt > 0 ? Math.min(dt, CROSSING_STEP_SECONDS) : 0;
  let left = frame * (closing ? crossingHaste(speed) : 1);
  let next = stepTraffic(traffic, Math.min(left, CROSSING_STEP_SECONDS), stops, roadLength);
  for (left -= CROSSING_STEP_SECONDS; left > 1e-9; left -= CROSSING_STEP_SECONDS) {
    next = stepTraffic(next, Math.min(left, CROSSING_STEP_SECONDS), stops, roadLength);
  }
  return next;
}

/** How far before the flag the engine's front rested, the way it was running; negative when past it. */
export function shortOfFlag(offsetFromMark: number, direction: Direction): number {
  return direction === 'forward' ? -offsetFromMark : offsetFromMark;
}

const SIM_STEP = 1 / 60;
const SIM_SECONDS = 600;

/**
 * The time a hurrying train takes from a standstill to rest at a flag `distance` squares on: one clean run
 * at `notch` with one STOP, on the same speeds the game drives with. `short` rests it that far before the
 * flag, the slowing still planned from the flag: a STOP pressed early is measured against a run that
 * stopped there too, or GO alone would be quick by stopping short. `Infinity` for nonsense.
 */
export function pacedSeconds(distance: number, notch: number, loaded: ThrottleConfig, platformLength: number, short = 0): number {
  const ok = Number.isFinite(distance) && distance > 0 && Number.isFinite(platformLength) && platformLength >= 0;
  if (!ok || !(notch >= 1) || !(loaded.topSpeed > 0) || !(loaded.acceleration > 0) || !(loaded.braking > 0)) return Number.POSITIVE_INFINITY;
  const from = distance - LEAD_SQUARES - platformLength;
  // With STOP pressed the notch is 0: the train sheds speed fast down to GO's own, then as loaded.
  const slow = fineSpeed(GO_NOTCH, loaded);
  const rest = distance - (Number.isFinite(short) ? Math.max(0, short) : 0);
  let throttle: ThrottleState = { ...createThrottle(), notch };
  let gone = 0;
  for (let frames = 1; frames * SIM_STEP <= SIM_SECONDS; frames += 1) {
    const speed = throttle.speed;
    const toStop =
      speed > slow
        ? (speed * speed - slow * slow) / (2 * PACE_RATE) + (slow * slow) / (2 * loaded.braking)
        : (speed * speed) / (2 * loaded.braking);
    if (throttle.notch !== 0 && rest - gone <= toStop) throttle = { ...throttle, notch: 0 };
    const ahead = { toZone: from - gone, toFine: distance - FINE_SQUARES - gone };
    const { config } = pacedConfig({ config: loaded, approachBraking: loaded.braking }, { on: true, notch: throttle.notch, speed, ahead });
    throttle = stepThrottle(throttle, Math.min(SIM_STEP, MAX_STEP_SECONDS), config);
    gone += throttle.speed * SIM_STEP;
    if (throttle.notch === 0 && throttle.speed === 0) return frames * SIM_STEP;
  }
  return Number.POSITIVE_INFINITY;
}

/** A run at GO this much faster than worked out is still not quick. */
const GO_MARGIN = 0.95;

/**
 * The par of a hurrying leg: a run at full speed, held low enough that GO alone to the same stopping place
 * is never quick. The hurrying leaves GO and full speed close on short legs and on early stops.
 */
export function pacedPar(distance: number, loaded: ThrottleConfig, platformLength: number, short = 0): number {
  const full = pacedSeconds(distance, loaded.notchCount, loaded, platformLength, short);
  const go = pacedSeconds(distance, GO_NOTCH, loaded, platformLength, short);
  return Math.min(full, (GO_MARGIN * go) / QUICK_FACTOR);
}

/**
 * The par of a hurrying leg to the end of a line and back, `distance` squares in all: two runs with a
 * standstill between them. Timed as one run it would be beyond any train, which has to stop to turn.
 */
export function pacedParAndBack(distance: number, loaded: ThrottleConfig, platformLength: number, short = 0): number {
  return pacedPar(distance / 2, loaded, 0) + pacedPar(distance / 2, loaded, platformLength, short);
}
