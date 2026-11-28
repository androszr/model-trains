/**
 * The timetable: when the next train is due, how many people wait on the
 * platform, who boards when the passenger train stands beside it, and whether
 * that stop was on time. Pure — no DOM, no renderer; state in, new state out.
 * Nothing is random and nothing is stored: every visit starts a fresh one.
 */
import { MAX_STEP_SECONDS } from '../track/motion';

export interface TimetableConfig {
  /** Seconds from one departure to the next. */
  readonly headwaySeconds: number;
  /** One new passenger arrives this often. */
  readonly arrivalEverySeconds: number;
  readonly platformCapacity: number;
  readonly seatsPerCoach: number;
  /** How long the train must stand, whole and still, before the doors close. */
  readonly dwellSeconds: number;
  /** The share of those aboard who get off at each stop. */
  readonly alightShare: number;
  /** A stop whose doors close within this of the timetable is on time. */
  readonly graceSeconds: number;
}

export const DEFAULT_TIMETABLE_CONFIG: TimetableConfig = {
  headwaySeconds: 60,
  arrivalEverySeconds: 5,
  platformCapacity: 12,
  seatsPerCoach: 8,
  dwellSeconds: 3,
  alightShare: 0.5,
  graceSeconds: 10,
};

export type StopPhase = 'away' | 'dwelling' | 'boarded';

export interface TimetableState {
  /** Seconds run. */
  readonly clock: number;
  /** The clock time of the next departure. */
  readonly nextDeparture: number;
  /** Seconds toward the next arrival. */
  readonly arrivalAccumulator: number;
  readonly waiting: number;
  readonly aboard: number;
  readonly carried: number;
  readonly stop: StopPhase;
  /** Seconds stood so far at this stop. */
  readonly dwell: number;
  readonly lastStop: { onTime: boolean; lateBy: number } | null;
}

export interface TimetableInput {
  /** The whole train lies beside the platform. */
  atPlatform: boolean;
  /** The throttle's speed is exactly 0. */
  stopped: boolean;
  passengerTrain: boolean;
  coachCount: number;
}

export function createTimetable(config: TimetableConfig = DEFAULT_TIMETABLE_CONFIG): TimetableState {
  return {
    clock: 0,
    nextDeparture: config.headwaySeconds,
    arrivalAccumulator: 0,
    waiting: 0,
    aboard: 0,
    carried: 0,
    stop: 'away',
    dwell: 0,
    lastStop: null,
  };
}

/** Advances by `dt` seconds, a long frame counting as `MAX_STEP_SECONDS`. */
export function stepTimetable(
  state: TimetableState,
  dt: number,
  input: TimetableInput,
  config: TimetableConfig = DEFAULT_TIMETABLE_CONFIG,
): TimetableState {
  if (!Number.isFinite(dt) || dt <= 0) return state;
  const step = Math.min(dt, MAX_STEP_SECONDS);
  const clock = state.clock + step;

  let accumulator = state.arrivalAccumulator + step;
  const arrived = Math.floor(accumulator / config.arrivalEverySeconds);
  accumulator -= arrived * config.arrivalEverySeconds;
  let waiting = Math.min(config.platformCapacity, state.waiting + arrived);

  let { aboard, carried, nextDeparture, lastStop } = state;
  let stop = state.stop;
  let dwell = state.dwell;

  // A stop ends only when the train moves. Standing still while the length
  // changes, so the train briefly overhangs the platform, pauses the dwell
  // rather than starting a fresh stop that would board and grade it twice.
  if (!input.stopped) {
    stop = 'away';
    dwell = 0;
  } else if (stop === 'away' && input.atPlatform) {
    stop = 'dwelling';
    dwell = 0;
  }
  const coaches = Math.max(0, Math.floor(input.coachCount));
  if (stop === 'dwelling' && input.atPlatform && input.passengerTrain && coaches > 0) {
    dwell += step;
    if (dwell >= config.dwellSeconds) {
      // Nobody rides in a coach that has since been uncoupled.
      aboard = Math.min(aboard, config.seatsPerCoach * coaches);
      const alight = Math.floor(aboard * config.alightShare);
      aboard -= alight;
      const room = config.seatsPerCoach * coaches - aboard;
      const boarded = Math.min(waiting, Math.max(0, room));
      waiting -= boarded;
      aboard += boarded;
      carried += boarded;
      lastStop = { onTime: clock <= nextDeparture + config.graceSeconds, lateBy: Math.max(0, clock - nextDeparture) };
      nextDeparture = clock + config.headwaySeconds;
      stop = 'boarded';
    }
  }

  return { clock, nextDeparture, arrivalAccumulator: accumulator, waiting, aboard, carried, stop, dwell, lastStop };
}

export type PunctualityState = 'due' | 'on-time' | 'late';

/** Whether the timetable is being kept: late once the grace passes with no stop since. */
export function punctuality(state: TimetableState, config: TimetableConfig = DEFAULT_TIMETABLE_CONFIG): { state: PunctualityState; lateBy: number } {
  if (state.clock > state.nextDeparture + config.graceSeconds) return { state: 'late', lateBy: state.clock - state.nextDeparture };
  if (state.lastStop) return { state: state.lastStop.onTime ? 'on-time' : 'late', lateBy: state.lastStop.lateBy };
  return { state: 'due', lateBy: 0 };
}

/** `M:SS` from whole seconds, by integer arithmetic only. */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole - minutes * 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

export function describeCountdown(state: TimetableState, config: TimetableConfig = DEFAULT_TIMETABLE_CONFIG): string {
  if (state.clock < state.nextDeparture) return `Next departure in ${clockText(state.nextDeparture - state.clock)}`;
  if (state.clock <= state.nextDeparture + config.graceSeconds) return 'Departure due now';
  return 'Departure overdue';
}
