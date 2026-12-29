/**
 * Level crossings as track logic: where a road crosses the track at right
 * angles, how far round the loop that square lies, when the barriers should
 * be down and the little state machine that lowers them and flashes the
 * lamps. Renderer-free; `src/render/crossing.ts` draws what this decides.
 */
import { CROSSING_APPROACH, CROSSING_CLEARANCE } from './constants';
import { isRaised } from './grade';
import { MAX_STEP_SECONDS } from './motion';
import type { Layout, RoadPiece } from './types';

/** Seconds the lamps flash before the arms start to lower. */
export const LIGHTS_LEAD_SECONDS = 1;
/** Seconds the arms take to go from fully up to fully down. */
export const BARRIER_LOWER_SECONDS = 2;
/** Seconds the arms take to go from fully down to fully up. */
export const BARRIER_RAISE_SECONDS = 2.5;
/** Seconds each lamp stays lit (or dark) while flashing. */
export const FLASH_HALF_PERIOD_SECONDS = 0.5;

/** Float slack so ten steps of 0.1 count as reaching 1. */
const EPSILON = 1e-9;

export interface LevelCrossing {
  id: string;
  col: number;
  row: number;
  trackPieceId: string;
  roadPieceId: string;
}

/**
 * Every square where a straight road crosses a straight piece of track at
 * right angles, in `layout.road` order. A raised piece on either layer, or a
 * square holding more than one piece, is a bridge (plans 12 and 13), never a crossing.
 */
export function levelCrossings(layout: Layout): LevelCrossing[] {
  const stored: unknown = (layout as { road?: unknown }).road;
  const road = Array.isArray(stored) ? (stored as RoadPiece[]) : [];
  const found: LevelCrossing[] = [];
  for (const piece of road) {
    if (piece.kind !== 'straight') continue;
    const under = layout.pieces.filter((t) => t.col === piece.col && t.row === piece.row);
    const track = under.length === 1 ? under[0] : undefined;
    if (!track || track.kind !== 'straight') continue;
    if (Math.abs(piece.rotation - track.rotation) % 2 !== 1) continue;
    // A crossing stands on the ground: where either piece is raised the square is a bridge (Milestone 5), not a crossing.
    if (isRaised(track) || isRaised(piece)) continue;
    found.push({ id: `crossing-${piece.id}`, col: piece.col, row: piece.row, trackPieceId: track.id, roadPieceId: piece.id });
  }
  return found;
}

/**
 * The two ends of the train along its route: the engine's front buffer and
 * the last wagon's rear, from the same gap sum `wagonPoses` walks.
 */
export function trainExtent(
  distance: number,
  locomotiveLength: number,
  wagonCount: number,
  wagonLength: number,
  couplingGap: number,
  extraGaps: readonly number[],
): { front: number; rear: number } {
  const front = distance + locomotiveLength / 2;
  let rear = front - locomotiveLength;
  for (let k = 0; k < wagonCount; k += 1) rear -= couplingGap + (extraGaps[k] ?? 0) + wagonLength;
  return { front, rear };
}

/**
 * Whether the barriers should be down: the train claims the stretch from
 * `CROSSING_APPROACH` ahead of its leading end back to `CROSSING_CLEARANCE`
 * behind its trailing end; down when that touches the crossing's span. With a
 * finite `loopLength` the claim is wrapped round the lap and one longer than
 * the lap always touches it; the default, `Infinity`, is no wrap.
 */
export function barriersWanted(
  span: { start: number; end: number },
  extent: { front: number; rear: number },
  direction: 1 | -1,
  loopLength: number = Number.POSITIVE_INFINITY,
): boolean {
  const lo = direction > 0 ? extent.rear - CROSSING_CLEARANCE : extent.rear - CROSSING_APPROACH;
  const hi = direction > 0 ? extent.front + CROSSING_APPROACH : extent.front + CROSSING_CLEARANCE;
  if (loopLength === Number.POSITIVE_INFINITY) return lo <= span.end && hi >= span.start;
  if (!(loopLength > 0) || hi - lo >= loopLength) return true;
  const from = ((lo % loopLength) + loopLength) % loopLength;
  const to = from + (hi - lo);
  for (const k of [-1, 0, 1]) {
    if (from <= span.end + k * loopLength && to >= span.start + k * loopLength) return true;
  }
  return false;
}

export interface CrossingState {
  /** 1 is fully up, 0 fully down. */
  readonly barrier: number;
  /** Seconds since the lamps started; `null` when they are dark. */
  readonly warning: number | null;
  /** Real seconds the lamps have run, kept when the arms are hurried (`pace.ts`): they flash by this, so they never strobe. */
  readonly flash?: number;
}

export function createCrossingState(): CrossingState {
  return { barrier: 1, warning: null };
}

/**
 * One frame: lamps first, then the arms lower; on release the arms rise and
 * the lamps stop the step they are fully up. `dt` is capped like the
 * throttle's so a hidden tab cannot make the arms jump.
 */
export function stepCrossing(state: CrossingState, wanted: boolean, dt: number): CrossingState {
  const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), MAX_STEP_SECONDS);
  if (wanted) {
    const warning = (state.warning ?? 0) + step;
    const barrier = warning >= LIGHTS_LEAD_SECONDS ? Math.max(0, state.barrier - step / BARRIER_LOWER_SECONDS) : state.barrier;
    return { barrier, warning };
  }
  let barrier = Math.min(1, state.barrier + step / BARRIER_RAISE_SECONDS);
  if (barrier >= 1 - EPSILON) barrier = 1;
  return { barrier, warning: barrier < 1 && state.warning !== null ? state.warning + step : null };
}

/** Whether lamp 0 or 1 is lit: they alternate every half period while the lamps are running. */
export function lampLit(state: CrossingState, lamp: 0 | 1): boolean {
  return state.warning !== null && Math.floor((state.flash ?? state.warning) / FLASH_HALF_PERIOD_SECONDS) % 2 === lamp;
}
