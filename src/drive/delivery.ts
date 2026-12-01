/**
 * The first game rules, pure: goods delivery runs between two stations.
 *
 * Jobs are a pure function of their index (no randomness): the direction
 * alternates, the crate count cycles 3, 4, 2, the allowance is a second and a
 * half per cell of the short way round plus ten seconds of grace, and pay is
 * twenty whole coins a crate. Loading and unloading need the train fully
 * stopped (speed exactly 0), wholly on the main loop, with the engine's centre
 * beside the right platform for `DWELL_SECONDS`. The clock runs from the end of
 * loading to the end of unloading and steps on the same capped frame time as
 * the throttle, so a tab left in the background neither runs it away nor skips
 * a dwell. A late delivery loses a coin per second late, never below a quarter
 * of full pay.
 *
 * Worked numbers on the sample map: the platforms' centres are 22.571 cells
 * apart the short way, so a job allows ceil(22.571 x 1.5) + 10 = 44 s. Three
 * crates pay 60, four 80, two 40; the floors are 15, 20 and 10; 7 s late on
 * 60 pays 53. All money is integer coins; nothing here parses a float price.
 */
import { MAX_STEP_SECONDS, signedStep } from '../track/motion';
import { spanContains } from '../track/stations';

export const DWELL_SECONDS = 2;
export const SECONDS_PER_CELL = 1.5;
export const GRACE_SECONDS = 10;
export const PAY_PER_CRATE = 20;
export const LATE_PAY_FLOOR_DIVISOR = 4;
export const CRATE_CYCLE: readonly number[] = [3, 4, 2];

export interface Stop {
  id: string;
  name: string;
  start: number;
  end: number;
  length: number;
}

export interface GoodsRun {
  depot: Stop;
  yard: Stop;
  loopLength: number;
}

export interface Job {
  index: number;
  fromId: string;
  toId: string;
  crates: number;
  allowedSeconds: number;
  fullPay: number;
}

export type DeliveryPhase = 'awaiting-pickup' | 'loading' | 'carrying' | 'unloading';

export interface Outcome {
  jobIndex: number;
  secondsLate: number;
  pay: number;
}

export interface DeliveryState {
  run: GoodsRun;
  job: Job;
  phase: DeliveryPhase;
  dwell: number;
  clock: number;
  delivered: number;
  total: number;
  lastOutcome: Outcome | null;
}

export interface DeliveryFrame {
  dt: number;
  loopDistance: number;
  speed: number;
  /** The whole train stands on the main loop. */
  onLoop: boolean;
}

const centre = (s: Stop): number => s.start + s.length / 2;

/** Cells between two platforms' centres the short way round the loop. */
export function shortestBetween(a: Stop, b: Stop, loopLength: number): number {
  return Math.abs(signedStep(centre(a), centre(b), loopLength));
}

export function makeJob(index: number, run: GoodsRun): Job {
  const outbound = index % 2 === 0;
  const from = outbound ? run.depot : run.yard;
  const to = outbound ? run.yard : run.depot;
  const crates = CRATE_CYCLE[index % CRATE_CYCLE.length] ?? 1;
  return {
    index,
    fromId: from.id,
    toId: to.id,
    crates,
    allowedSeconds: Math.ceil(shortestBetween(from, to, run.loopLength) * SECONDS_PER_CELL) + GRACE_SECONDS,
    fullPay: crates * PAY_PER_CRATE,
  };
}

export function createDelivery(depot: Stop | undefined, yard: Stop | undefined, loopLength: number): DeliveryState | null {
  if (!depot || !yard || depot.id === yard.id) return null;
  if (!Number.isFinite(loopLength) || loopLength <= 0) return null;
  const run: GoodsRun = { depot, yard, loopLength };
  return { run, job: makeJob(0, run), phase: 'awaiting-pickup', dwell: 0, clock: 0, delivered: 0, total: 0, lastOutcome: null };
}

/** A coin a late second off, never below a quarter of full pay (and never below 1). */
export function latePay(fullPay: number, secondsLate: number): number {
  return Math.max(Math.ceil(fullPay / LATE_PAY_FLOOR_DIVISOR), fullPay - secondsLate);
}

/** Advances by `dt` seconds, a long frame counting as `MAX_STEP_SECONDS`. */
/** The station the job needs the train at next: where the crates load, then where they go. */
export function deliveryTarget(state: DeliveryState): Stop {
  const { run, job } = state;
  const loaded = state.phase === 'carrying' || state.phase === 'unloading';
  return (loaded ? job.toId === run.yard.id : job.fromId === run.yard.id) ? run.yard : run.depot;
}

export function stepDelivery(state: DeliveryState, frame: DeliveryFrame): DeliveryState {
  const { dt, loopDistance, speed, onLoop } = frame;
  if (!Number.isFinite(dt) || dt <= 0) return state;
  const step = Math.min(dt, MAX_STEP_SECONDS);
  const { run, job } = state;
  const loaded = state.phase === 'carrying' || state.phase === 'unloading';
  const target = deliveryTarget(state);
  const atTarget = onLoop && speed === 0 && spanContains(target, loopDistance, run.loopLength);
  const clock = loaded ? state.clock + step : state.clock;
  const dwell = atTarget ? state.dwell + step : 0;

  if (dwell >= DWELL_SECONDS) {
    if (!loaded) return { ...state, phase: 'carrying', dwell: 0, clock: 0 };
    const secondsLate = Math.max(0, Math.ceil(clock - job.allowedSeconds));
    const pay = latePay(job.fullPay, secondsLate);
    return {
      ...state,
      job: makeJob(job.index + 1, run),
      phase: 'awaiting-pickup',
      dwell: 0,
      clock: 0,
      delivered: state.delivered + 1,
      total: state.total + pay,
      lastOutcome: { jobIndex: job.index, secondsLate, pay },
    };
  }
  const phase: DeliveryPhase = loaded ? (dwell > 0 ? 'unloading' : 'carrying') : dwell > 0 ? 'loading' : 'awaiting-pickup';
  return { ...state, phase, dwell, clock };
}

const nameOf = (s: Stop): string => (s.name === '' ? s.id : s.name);

export function describeDelivery(state: DeliveryState): string {
  const { run, job } = state;
  const stopOf = (id: string): Stop => (id === run.yard.id ? run.yard : run.depot);
  const from = nameOf(stopOf(job.fromId));
  const to = nameOf(stopOf(job.toId));
  const crates = `${job.crates} crate${job.crates === 1 ? '' : 's'}`;
  switch (state.phase) {
    case 'loading':
      return `Loading ${crates} at ${from}…`;
    case 'unloading':
      return `Unloading at ${to}…`;
    case 'carrying': {
      const timing =
        state.clock > job.allowedSeconds ? `${Math.ceil(state.clock - job.allowedSeconds)} s late` : `${Math.ceil(job.allowedSeconds - state.clock)} s left`;
      return `${crates} to ${to} · ${timing} · earned ${state.total}`;
    }
    case 'awaiting-pickup': {
      const last = state.lastOutcome;
      const prefix = last ? (last.secondsLate === 0 ? `Delivered on time, +${last.pay} · ` : `Delivered ${last.secondsLate} s late, +${last.pay} · `) : '';
      return `${prefix}Job ${job.index + 1} · ${crates} ${from} → ${to} · stop at ${from} to load · earned ${state.total}`;
    }
  }
}

/** How many crates are aboard: from the end of loading to the end of unloading, the same window the clock runs in. */
export function cratesAboard(state: DeliveryState | null): number {
  return state && (state.phase === 'carrying' || state.phase === 'unloading') ? state.job.crates : 0;
}
