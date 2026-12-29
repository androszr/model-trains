/**
 * The goods delivery rules, pure: jobs run between three goods stops.
 *
 * Jobs are a pure function of their index (no randomness). The directions walk
 * every ordered pair of the goods stops by `pairCycle`, so each job starts where
 * the last one ended; the kind cycles crates, sacks, timber, milk and the count
 * 3, 4, 2. The allowance is a second and a half per cell of the short way round
 * plus ten seconds of grace, and pay is whole coins a unit, by kind (`PAY_PER_UNIT`).
 * Loading and unloading need the train fully stopped (speed exactly 0), clear of
 * every branch's diverging leg, with the centre of any vehicle of the train (engine or wagon) beside the right platform for
 * `DWELL_SECONDS`. The clock runs from the end of loading to the end of
 * unloading and steps on the same capped frame time as the throttle, so a tab
 * left in the background neither runs it away nor skips a dwell. A late delivery
 * loses a coin per second late, never below a quarter of full pay.
 *
 * Worked numbers on the sample map (Northfield, Goods Yard, Eastgate), the first
 * six jobs: N->Y 3 crates 60 / 44 s, Y->E 4 sacks 40 / 69 s, E->N 2 logs 60 /
 * 35 s, N->E 3 churns 75 / 35 s, E->Y 4 crates 80 / 69 s, Y->N 2 sacks 20 / 44 s;
 * the floors are 15, 10, 15, 19, 20 and 5; 7 s late on 60 pays 53. All money is
 * integer coins; nothing here parses a float price.
 */
import { MAX_STEP_SECONDS, signedStep } from '../track/motion';
import { GOODS_KINDS, describeLoad, type GoodsKind, type Load } from '../track/goods';

export const DWELL_SECONDS = 2;
export const SECONDS_PER_CELL = 1.5;
export const GRACE_SECONDS = 10;
/** Whole coins a unit pays, by kind. */
export const PAY_PER_UNIT: Readonly<Record<GoodsKind, number>> = { crates: 20, sacks: 10, timber: 30, milk: 25 };
export const LATE_PAY_FLOOR_DIVISOR = 4;
export const UNIT_CYCLE: readonly number[] = [3, 4, 2];

/** A goods stop; `start`, `end` and `length` are distances along the main route (`MainRoute`). */
export interface Stop {
  id: string;
  name: string;
  start: number;
  end: number;
  length: number;
}

export interface GoodsRun {
  stops: readonly Stop[];
  /** The main route's lap; `Infinity` on a route that is not closed. */
  loopLength: number;
}

export interface Job {
  index: number;
  fromId: string;
  toId: string;
  kind: GoodsKind;
  units: number;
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
  speed: number;
  /** The ids of the stations whose platform holds the centre of any vehicle of the train. */
  beside: readonly string[];
  /** No part of the train stands on a turnout's diverging leg. */
  clearOfBranches: boolean;
}

const centre = (s: Stop): number => s.start + s.length / 2;

/** Cells between two platforms' centres: the short way round a closed route, the plain difference when `loopLength` is `Infinity`. */
export function shortestBetween(a: Stop, b: Stop, loopLength: number): number {
  if (loopLength === Number.POSITIVE_INFINITY) return Math.abs(centre(b) - centre(a));
  return Math.abs(signedStep(centre(a), centre(b), loopLength));
}

/**
 * Every ordered pair of `n` stops, as indices, in a chained order: each pair's
 * `to` is the next pair's `from`, and the last returns to the first, so a job
 * starts where the last ended. It is the Eulerian circuit of the complete
 * directed graph from stop 0, always taking the nearest unused step forward
 * round the list (+1, then +2, ...), spliced Hierholzer-style where a walk gets
 * stuck. For n = 2 it is the plain alternation; for n = 3 it is
 * 0>1, 1>2, 2>0, 0>2, 2>1, 1>0. (Walking each rotation class `[i, i + k]` in
 * turn chains for n = 3 but repeats pairs when k shares a factor with n.)
 */
export function pairCycle(n: number): readonly (readonly [number, number])[] {
  if (!Number.isInteger(n) || n < 2) return [];
  const used = new Set<number>();
  const stack: number[] = [0];
  const visited: number[] = [];
  while (stack.length > 0) {
    const v = stack[stack.length - 1] as number;
    let next = -1;
    for (let k = 1; k < n; k += 1) {
      const to = (v + k) % n;
      if (!used.has(v * n + to)) {
        next = to;
        break;
      }
    }
    if (next < 0) {
      visited.push(v);
      stack.pop();
    } else {
      used.add(v * n + next);
      stack.push(next);
    }
  }
  const tour = visited.reverse();
  const pairs: (readonly [number, number])[] = [];
  for (let i = 0; i + 1 < tour.length; i += 1) pairs.push([tour[i] as number, tour[i + 1] as number]);
  return pairs;
}

export function makeJob(index: number, run: GoodsRun): Job {
  const pairs = pairCycle(run.stops.length);
  const [fromI, toI] = pairs[index % pairs.length] ?? [0, 0];
  const from = run.stops[fromI] as Stop;
  const to = run.stops[toI] as Stop;
  const kind = GOODS_KINDS[index % GOODS_KINDS.length] as GoodsKind;
  const units = UNIT_CYCLE[index % UNIT_CYCLE.length] ?? 1;
  return {
    index,
    fromId: from.id,
    toId: to.id,
    kind,
    units,
    allowedSeconds: Math.ceil(shortestBetween(from, to, run.loopLength) * SECONDS_PER_CELL) + GRACE_SECONDS,
    fullPay: units * PAY_PER_UNIT[kind],
  };
}

/** The run over the given stops in order (`stops[0]` is where job 0 starts); a missing or repeated stop drops out, and fewer than two leaves no run. */
export function createDelivery(stops: readonly (Stop | undefined)[], loopLength: number): DeliveryState | null {
  const seen = new Set<string>();
  const kept: Stop[] = [];
  for (const s of stops) {
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    kept.push(s);
  }
  if (kept.length < 2) return null;
  if (!(loopLength > 0)) return null;
  const run: GoodsRun = { stops: kept, loopLength };
  return { run, job: makeJob(0, run), phase: 'awaiting-pickup', dwell: 0, clock: 0, delivered: 0, total: 0, lastOutcome: null };
}

/** A coin a late second off, never below a quarter of full pay (and never below 1). */
export function latePay(fullPay: number, secondsLate: number): number {
  return Math.max(Math.ceil(fullPay / LATE_PAY_FLOOR_DIVISOR), fullPay - secondsLate);
}

const stopOf = (run: GoodsRun, id: string): Stop => run.stops.find((s) => s.id === id) ?? (run.stops[0] as Stop);

/** The station the job needs the train at next: where the goods load, then where they go. */
export function deliveryTarget(state: DeliveryState): Stop {
  const { run, job } = state;
  const loaded = state.phase === 'carrying' || state.phase === 'unloading';
  return stopOf(run, loaded ? job.toId : job.fromId);
}

/** Advances by `dt` seconds, a long frame counting as `MAX_STEP_SECONDS`. */
export function stepDelivery(state: DeliveryState, frame: DeliveryFrame): DeliveryState {
  const { dt, speed, beside, clearOfBranches } = frame;
  if (!Number.isFinite(dt) || dt <= 0) return state;
  const step = Math.min(dt, MAX_STEP_SECONDS);
  const { run, job } = state;
  const loaded = state.phase === 'carrying' || state.phase === 'unloading';
  const target = deliveryTarget(state);
  const atTarget = clearOfBranches && speed === 0 && beside.includes(target.id);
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
  const from = nameOf(stopOf(run, job.fromId));
  const to = nameOf(stopOf(run, job.toId));
  const load = describeLoad(job.kind, job.units);
  switch (state.phase) {
    case 'loading':
      return `Loading ${load} at ${from}…`;
    case 'unloading':
      return `Unloading at ${to}…`;
    case 'carrying': {
      const timing =
        state.clock > job.allowedSeconds ? `${Math.ceil(state.clock - job.allowedSeconds)} s late` : `${Math.ceil(job.allowedSeconds - state.clock)} s left`;
      return `${load} to ${to} · ${timing} · earned ${state.total}`;
    }
    case 'awaiting-pickup': {
      const last = state.lastOutcome;
      const prefix = last ? (last.secondsLate === 0 ? `Delivered on time, +${last.pay} · ` : `Delivered ${last.secondsLate} s late, +${last.pay} · `) : '';
      return `${prefix}Job ${job.index + 1} · ${load} ${from} → ${to} · stop at ${from} to load · earned ${state.total}`;
    }
  }
}

/** The load aboard: from the end of loading to the end of unloading, the same window the clock runs in. */
export function loadAboard(state: DeliveryState | null): Load | null {
  return state && (state.phase === 'carrying' || state.phase === 'unloading') ? { kind: state.job.kind, units: state.job.units } : null;
}
