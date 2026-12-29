/**
 * The one thing asked of the player as it stands, pure: whether the load is aboard, the line on the card,
 * when it counts, and what happened that is worth counting. Which wish it is comes from `wishPlan.ts`;
 * where STOP counts is `stopZone.ts`. Nothing is stored.
 */
import type { DriveEvent } from './driveBar';
import { stopVerdict, type StopVerdict } from './starReasons';
import { NEW_STOP, pressStop, stepStop, type StopFrame, type StopState, type StopZone, sideOf } from './stopZone';
import {
  boards,
  BUILD_LINES,
  carryingText,
  MAX_WISH_WORDS,
  NO_PROGRESS,
  type Plan,
  rideDone,
  type RideProgress,
  stepRide,
  waitingText,
} from './wishPlan';

/** How long "Delivered!" stays on the card. */
export const DELIVERED_SECONDS = 2;
export const MAX_ASK_WORDS = MAX_WISH_WORDS;

export const LINES = {
  stopNow: 'Press STOP now!',
  keepGoing: 'Keep going! The flag is ahead.',
  notThereGo: 'Not there yet. Press GO.',
  notThereBack: 'Not there yet. Press Back.',
  tooFar: 'Too far! Press Back.',
  delivered: 'Delivered!',
  buildOwn: BUILD_LINES.buildOwn,
  stopping: 'Stopping… hold on.',
  notAllRound: 'Not all round yet. Press GO.',
} as const;

export interface AskState {
  readonly plan: Plan;
  readonly stop: StopState;
  readonly phase: 'open' | 'delivered';
  /** Seconds since "Delivered!". */
  readonly waited: number;
  /** The people or crates are on the train. */
  readonly aboard: boolean;
  /** The player has set the train off since they got on. */
  readonly started: boolean;
  /** The train has really moved since they got on. */
  readonly moved: boolean;
  /** Seconds since then. */
  readonly seconds: number;
  readonly usedBack: boolean;
  readonly overshot: boolean;
  /** How far a ride round has really gone. */
  readonly progress: RideProgress;
  /** No vehicle has been beside the destination's platform since the train moved: a visitor may arrive. */
  readonly left: boolean;
  /** Before boarding: the player has set the train off or it has moved. */
  readonly tried: boolean;
  /** Before boarding: STOP was pressed beside the pickup, so the rest boards wherever it ends. */
  readonly held: boolean;
}

export function newAsk(plan: Plan): AskState {
  return {
    plan,
    stop: NEW_STOP,
    phase: 'open',
    waited: 0,
    aboard: plan.type === 'wish' && plan.preloaded,
    started: false,
    moved: false,
    seconds: 0,
    usedBack: false,
    overshot: false,
    progress: NO_PROGRESS,
    left: false,
    tried: false,
    held: false,
  };
}

/**
 * A ride, or a visitor bound for the station the train stood at: it has to leave and come back, and a
 * STOP counts only with the train beside the platform.
 */
export function thereAndBack(plan: Plan): boolean {
  return plan.type === 'wish' && (plan.kind === 'ride' || (plan.visitor !== undefined && plan.near !== true));
}

/** A wish still to be finished: there is somewhere to go. */
export function delivering(state: AskState | null): boolean {
  return state !== null && state.plan.type === 'wish' && state.phase === 'open';
}

/** The station the flag stands at: the pickup, then the destination; on a ride only once the train has left. */
export function flagStation(state: AskState | null): { id: string; shown: boolean } | null {
  if (!state || state.plan.type !== 'wish' || state.phase !== 'open') return null;
  const { plan } = state;
  if (!state.aboard) return { id: plan.fromId, shown: true };
  return { id: plan.toId, shown: plan.kind !== 'ride' || state.progress.away };
}

/**
 * The stretch to mark on the track for the station the flag stands at: only where the front of the engine
 * can rest and be counted. The lead before the platform counts on a journey alone; a ride or a visitor
 * there and back ends beside the platform, as a pickup does. A pickup has no star at stake, so no gold.
 */
export function markedStretch(state: AskState, at: StopZone): { from: number; to: number; gold: boolean } {
  const platformOnly = !state.aboard || thereAndBack(state.plan);
  return { from: platformOnly ? at.start : at.from, to: at.to, gold: state.aboard };
}

/**
 * `beside`: some vehicle is beside the platform the train is wanted at, the pickup's until the load is
 * aboard. A STOP there and back counts only there.
 */
export function pressAsk(state: AskState, press: DriveEvent, at: StopZone | null, nose: number, beside = false): AskState {
  if (!delivering(state)) return state;
  const setsOff = press === 'go' || press === 'back' || press === 'notch-up';
  if (!state.aboard) {
    if (setsOff) return { ...state, held: false, tried: true };
    return press === 'stop' && beside ? { ...state, held: true } : state;
  }
  const stop = pressStop(state.stop, press, thereAndBack(state.plan) && !beside ? null : at, nose, beside);
  return { ...state, stop, started: state.started || setsOff, usedBack: state.usedBack || press === 'back' };
}

export type AskEvent =
  | { readonly type: 'boarded' }
  | { readonly type: 'delivered'; readonly offsetFromMark: number; readonly verdict: StopVerdict; readonly usedBack: boolean; readonly seconds: number }
  | { readonly type: 'overshot' };

export interface AskFrame extends Omit<StopFrame, 'beside'> {
  readonly dt: number;
  /** False on a line with two ends: past the flag, driving on never comes round to it. */
  readonly closed: boolean;
  /** The wish's stations that have any vehicle beside their platform. */
  readonly besideIds: readonly string[];
  /** No part of the train is on a branch. */
  readonly clear: boolean;
  /** Signed squares moved this frame. */
  readonly moved: number;
  /** Squares from the train's nearer end to the far end of an open line. */
  readonly toFarEnd: number;
  readonly lap: number;
  /** Platform length plus train length. */
  readonly reach: number;
  /** The pickup's stretch, as `zone` is the destination's; only read before the load is aboard. */
  readonly pickup?: StopZone | null;
  /**
   * The train is keeping itself going: a rest where the rails end is its own and it sets off again, so
   * nothing is pressed for it and the card never asks for GO or Back.
   */
  readonly selfDriving?: boolean;
}

export interface AskStep {
  readonly state: AskState;
  readonly line: string;
  readonly stopNow: boolean;
  /** The station where a stop counts now; `null` while none does. The train slows for it (`pace.ts`). */
  readonly stopAt: string | null;
  /** "Delivered!" has been read: choose the next thing. */
  readonly next: boolean;
  readonly event?: AskEvent;
}

/**
 * The station the train slows for: where a stop counts, and also a ride's own station once the train has
 * left it, so it is already slow when the last squares of the lap make the stop count.
 */
export function slowFor(state: AskState, stopAt: string | null): string | null {
  const { plan } = state;
  if (stopAt !== null || !state.aboard || state.phase !== 'open') return stopAt;
  return plan.type === 'wish' && plan.kind === 'ride' && state.progress.away ? plan.toId : null;
}

/** Facing away from the flag: from before it, or from past it on a line. Only Back gets there soon. */
function facingAway(at: StopZone | null, frame: AskFrame): boolean {
  const side = at ? sideOf(at, frame.nose) : null;
  return frame.direction === 'reverse' ? side === 'before' : !frame.closed && side === 'after';
}

export function stepAsk(state: AskState, frame: AskFrame): AskStep {
  const { plan } = state;
  const dt = Number.isFinite(frame.dt) && frame.dt > 0 ? frame.dt : 0;
  if (plan.type !== 'wish') return { state, line: plan.line, stopNow: false, stopAt: null, next: false };
  if (state.phase === 'delivered') {
    const waited = state.waited + dt;
    return { state: { ...state, waited }, line: LINES.delivered, stopNow: false, stopAt: null, next: waited >= DELIVERED_SECONDS };
  }

  const moving = frame.speed !== 0;
  const selfDriving = frame.selfDriving === true;
  if (!state.aboard) {
    const tried = state.tried || frame.moved !== 0;
    // A STOP pressed while the card asked for it takes the load aboard, even rolled past the platform.
    if (boards(frame.speed, frame.besideIds, plan.fromId, frame.clear) || (state.held && !moving && frame.clear)) {
      const stopAt = thereAndBack(plan) ? null : plan.toId;
      return { state: { ...state, aboard: true, tried }, line: carryingText(plan), stopNow: false, stopAt, next: false, event: { type: 'boarded' } };
    }
    const stopNow = moving && frame.notch > 0 && frame.clear && frame.besideIds.includes(plan.fromId);
    let line: string;
    if (moving && frame.notch === 0) line = LINES.stopping;
    else if (stopNow) line = LINES.stopNow;
    else if (!tried) line = waitingText(plan);
    else {
      const away = facingAway(frame.pickup ?? null, frame);
      if (selfDriving) line = moving && !away ? LINES.keepGoing : waitingText(plan);
      else if (away) line = LINES.notThereBack;
      else line = moving ? LINES.keepGoing : LINES.notThereGo;
    }
    return { state: { ...state, tried }, line, stopNow, stopAt: plan.fromId, next: false };
  }

  const ride = plan.kind === 'ride';
  const beside = frame.clear && frame.besideIds.includes(plan.toId);
  const progress = ride ? stepRide(state.progress, { moved: frame.moved, beside: frame.besideIds.includes(plan.toId), toFarEnd: frame.toFarEnd }) : state.progress;
  // A ride has to have gone round before any stop counts; from then on the stop rule is the same.
  const eligible = !ride || rideDone(progress, { closed: frame.closed, lap: frame.lap, reach: frame.reach });
  const at = eligible && frame.clear ? frame.zone : null;
  // A journey of the player's own may be picked up already inside its destination's stretch, on a short
  // line or between stations side by side: having moved, a train beside the destination arms it too, so a
  // nudge at the pickup counts nothing unless the train is beside both.
  const moved = state.moved || frame.moved !== 0;
  const journey = !ride && (!plan.preloaded || plan.near === true);
  // A visitor for the station it started at arrives on coming back beside it. The train's length, not its
  // nose, says it has left: a short line has no room to take the nose out of the stretch before the platform.
  const back = !ride && thereAndBack(plan);
  const left = state.left || (back && moved && !frame.besideIds.includes(plan.toId));
  const before = (ride && eligible) || (journey && moved && beside) || (back && left && beside) ? { ...state.stop, armed: true } : state.stop;
  const made = stepStop(before, { ...frame, zone: at, beside });
  // There and back ends with the train beside the platform, not merely in the stretch before it.
  const short = thereAndBack(plan) && !beside;
  const step = short
    ? { ...made, delivered: false, inNow: false, state: { ...made.state, pressed: made.state.pressed && moving } }
    : made;
  const started = state.started || moving;
  const seconds = started ? state.seconds + dt : 0;
  const base = { ...state, stop: step.state, progress, left, started, moved, seconds };
  if (step.delivered) {
    const offsetFromMark = frame.zone ? frame.nose - frame.zone.mark : 0;
    return {
      state: { ...base, phase: 'delivered' },
      line: LINES.delivered,
      stopNow: false,
      stopAt: null,
      next: false,
      event: { type: 'delivered', offsetFromMark, verdict: stopVerdict(frame.nose, frame.zone, frame.direction, frame.closed ? frame.lap : 0), usedBack: state.usedBack, seconds },
    };
  }

  const side = at ? sideOf(at, frame.nose) : null;
  const away = facingAway(at, frame);
  const carrying = carryingText(plan);
  let line: string;
  if (!started) line = carrying;
  else if (step.tooFar) line = LINES.tooFar;
  else if (moving && frame.notch === 0) line = LINES.stopping;
  else if (step.inNow) line = LINES.stopNow;
  // There and back goes the long way: only a train at rest short of the platform is told anything more.
  else if (thereAndBack(plan)) line = moving || beside || selfDriving ? carrying : eligible ? LINES.notThereGo : frame.closed ? LINES.notAllRound : carrying;
  else if (away) line = selfDriving ? carrying : LINES.notThereBack;
  else if (moving) line = LINES.keepGoing;
  else line = side === 'in' || beside || selfDriving ? carrying : LINES.notThereGo;

  const first = step.tooFar && !state.overshot;
  return {
    state: { ...base, overshot: state.overshot || step.tooFar },
    line,
    stopNow: step.inNow && !step.state.pressed && frame.notch > 0,
    stopAt: eligible && (!back || left) ? plan.toId : null,
    next: false,
    ...(first ? { event: { type: 'overshot' as const } } : {}),
  };
}
