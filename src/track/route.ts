/**
 * The train's route: a window of the track the train is on and a little
 * either side, worked out as it goes instead of fixed as a loop. At every
 * piece the turnout settings decide where the train goes next (`exitFor`), so
 * one layout can send the train down a branch. Pure and renderer-free; every
 * position comes from `pointAlongRoute` in `./geometry`.
 *
 * Distances run along the window from its first segment (0) to `length` and
 * never wrap; `advance` re-bases them every frame and hands the engine's new
 * distance back. The part of the window the train occupies is committed; the
 * margin beyond either end is derived again from the current settings each
 * frame, so a turnout flipped before the train reaches it takes effect.
 */
import { pieceLength, pointAlongRoute, routeLength } from './geometry';
import { buildLoopPath, type Pose, type TrackPath } from './path';
import { cellKey, headingStep, oppositeHeading, portsOf } from './pieces';
import { exitFor, routeOf, type TurnoutRoute, type TurnoutSettings } from './turnouts';
import type { Heading, Layout, TrackPiece } from './types';
import type { PathSampler } from './wagons';

/** One piece of the route, entered through `entry` and left through `exit`. */
export interface RouteSegment {
  readonly piece: TrackPiece;
  readonly entry: Heading;
  readonly exit: Heading;
  /** Which leg of a turnout the train runs; `null` for a straight or curve. */
  readonly route: TurnoutRoute | null;
  /** True when the piece is run from its second port to its first (a turnout: from a far port to the toe). */
  readonly reversed: boolean;
  /** Distance at which the segment begins, in the window. */
  start: number;
  readonly length: number;
}

/** How far past either end of the train the window is kept, in cells: a fast frame is half a cell. */
export const ROUTE_MARGIN = 1;

export interface TrainRoute extends PathSampler {
  readonly wraps: false;
  /** The window's length. */
  readonly length: number;
  readonly segments: readonly RouteSegment[];
  /** The pose at `distance`, clamped into the window (never wrapped). */
  poseAt(distance: number): Pose;
  /** The segment holding `distance` (the last one starting at or before it). */
  segmentAt(distance: number): RouteSegment;
  /** The id of the piece holding `distance`. */
  pieceAt(distance: number): string;
  /** The ids of every piece the span `[rear, front]` touches (touching counts), in route order. */
  occupiedPieceIds(rear: number, front: number): string[];
  /**
   * Moves the engine by `step` from `distance`. `behind` and `ahead` are how
   * far the train reaches behind and in front of the engine. Returns the
   * engine's distance in the re-based window and the step it really moved:
   * a train whose leading end meets a dead end stops there.
   */
  advance(distance: number, step: number, settings: TurnoutSettings, behind: number, ahead: number): { distance: number; moved: number };
}

/** A route over `layout`'s pieces starting from the piece, and in the direction, the loop path starts with; `null` when there is no loop. */
export function createRoute(layout: Layout, settings: TurnoutSettings): TrainRoute | null {
  const loop = buildLoopPath(layout);
  const seedId = loop?.pieceIds[0];
  const byCell = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) {
    const key = cellKey(piece.col, piece.row);
    if (!byCell.has(key)) byCell.set(key, piece);
  }
  const seedPiece = layout.pieces.find((piece) => piece.id === seedId);
  if (!seedPiece) return null;

  const segmentOf = (piece: TrackPiece, entry: Heading, exit: Heading, start: number): RouteSegment => {
    const route = routeOf(piece, entry, exit);
    return { piece, entry, exit, route, reversed: entry !== portsOf(piece)[0], start, length: routeLength(piece, route) };
  };

  const seedEntry = portsOf(seedPiece)[0];
  const seedExit = exitFor(seedPiece, seedEntry, settings);
  if (seedExit === null) return null;
  const segments: RouteSegment[] = [segmentOf(seedPiece, seedEntry, seedExit, 0)];

  const windowEnd = (): number => {
    const last = segments[segments.length - 1] as RouteSegment;
    return last.start + last.length;
  };

  /** Appends the piece after the last segment; false at a dead end. */
  const extendAhead = (settingsNow: TurnoutSettings): boolean => {
    const last = segments[segments.length - 1] as RouteSegment;
    const step = headingStep(last.exit);
    const next = byCell.get(cellKey(last.piece.col + step.dcol, last.piece.row + step.drow));
    if (!next) return false;
    const entry = oppositeHeading(last.exit);
    const exit = exitFor(next, entry, settingsNow);
    if (exit === null) return false;
    segments.push(segmentOf(next, entry, exit, windowEnd()));
    return true;
  };

  /** Prepends the piece before the first segment; false at a dead end. */
  const extendBehind = (settingsNow: TurnoutSettings): boolean => {
    const first = segments[0] as RouteSegment;
    const step = headingStep(first.entry);
    const prev = byCell.get(cellKey(first.piece.col + step.dcol, first.piece.row + step.drow));
    if (!prev) return false;
    // The edge shared with the first segment, seen from the previous piece: it is where that piece was left going forward.
    const exit = oppositeHeading(first.entry);
    // Walked backwards the same rule applies: the way in is where a train running backwards would leave.
    const entry = exitFor(prev, exit, settingsNow);
    if (entry === null) return false;
    const made = segmentOf(prev, entry, exit, first.start - routeLength(prev, routeOf(prev, entry, exit)));
    segments.unshift(made);
    return true;
  };

  const find = (distance: number): RouteSegment => {
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((segments[mid] as RouteSegment).start <= distance) lo = mid;
      else hi = mid - 1;
    }
    return segments[lo] as RouteSegment;
  };

  const route: TrainRoute = {
    wraps: false,
    get length(): number {
      return windowEnd() - (segments[0] as RouteSegment).start;
    },
    get segments(): readonly RouteSegment[] {
      return segments;
    },
    poseAt(distance: number): Pose {
      const first = (segments[0] as RouteSegment).start;
      const d = Number.isFinite(distance) ? Math.min(windowEnd(), Math.max(first, distance)) : first;
      const seg = find(d);
      const t = Math.min(1, Math.max(0, (d - seg.start) / seg.length));
      const along = pointAlongRoute(seg.piece, seg.route, seg.reversed, t);
      return { point: along.point, tangent: along.tangent, heading: Math.atan2(-along.tangent.z, along.tangent.x) };
    },
    segmentAt: (distance) => find(distance),
    pieceAt: (distance) => find(distance).piece.id,
    occupiedPieceIds(rear: number, front: number): string[] {
      const ids: string[] = [];
      for (const seg of segments) {
        if (seg.start <= front + 1e-9 && seg.start + seg.length >= rear - 1e-9 && !ids.includes(seg.piece.id)) ids.push(seg.piece.id);
      }
      return ids;
    },
    advance(distance, step, settingsNow, behind, ahead) {
      const from = Number.isFinite(distance) ? distance : 0;
      const move = Number.isFinite(step) ? step : 0;
      // What the train covers now is committed; the rest of the window is worked out again from the settings as they stand.
      const lo = from - behind;
      const hi = from + ahead;
      while (segments.length > 1 && (segments[0] as RouteSegment).start + (segments[0] as RouteSegment).length < lo - 1e-9) segments.shift();
      while (segments.length > 1 && (segments[segments.length - 1] as RouteSegment).start > hi + 1e-9) segments.pop();

      let target = from + move;
      let deadAhead = false;
      let deadBehind = false;
      while (windowEnd() < target + ahead + ROUTE_MARGIN && !deadAhead) deadAhead = !extendAhead(settingsNow);
      while ((segments[0] as RouteSegment).start > target - behind - ROUTE_MARGIN && !deadBehind) deadBehind = !extendBehind(settingsNow);
      // The leading end stops at the end of the rails.
      if (move > 0 && deadAhead) target = Math.min(target, windowEnd() - ahead);
      if (move < 0 && deadBehind) target = Math.max(target, (segments[0] as RouteSegment).start + behind);
      if (move > 0 && target < from) target = from;
      if (move < 0 && target > from) target = from;

      const shift = -(segments[0] as RouteSegment).start;
      for (const seg of segments) seg.start += shift;
      return { distance: target + shift, moved: target - from };
    },
  };
  return route;
}

/**
 * Where the engine is on the main loop, for the parts of the game that read
 * the loop (crossings, the station): the piece it stands on, and how far along
 * it, mapped to `loop`'s distance. `null` when the engine is on a branch or a
 * piece the loop does not hold.
 */
export function loopDistanceAt(route: TrainRoute, loop: TrackPath, distance: number): number | null {
  const seg = route.segmentAt(distance);
  if (seg.route === 'diverging') return null;
  const index = loop.pieceIds.indexOf(seg.piece.id);
  if (index < 0) return null;
  const t = Math.min(1, Math.max(0, (distance - seg.start) / seg.length));
  const start = loop.starts[index] as number;
  const length = pieceLength(seg.piece);
  // Which way the loop runs through this piece, read off its own pose a little way in.
  const here = loop.poseAt(start + length * 0.25).tangent;
  const mine = route.poseAt(seg.start + seg.length * 0.25).tangent;
  const same = here.x * mine.x + here.z * mine.z >= 0;
  return start + (same ? t : 1 - t) * length;
}

/**
 * True when the whole train, `rear` to `front` along the route, stands on the
 * main loop: no part of it on a branch's diverging leg or a piece the loop
 * does not hold. The stop score, the timetable and the barriers read the loop,
 * so they count a train only while this holds.
 */
export function trainOnLoop(route: TrainRoute, loop: TrackPath, rear: number, front: number): boolean {
  const onLoop = new Set(loop.pieceIds);
  return route.segments.every(
    (seg) => seg.start > front + 1e-9 || seg.start + seg.length < rear - 1e-9 || (seg.route !== 'diverging' && onLoop.has(seg.piece.id)),
  );
}
