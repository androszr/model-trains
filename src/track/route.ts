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
import { CROSSING_APPROACH, LEVEL_HEIGHT, STOP_LOOKAHEAD } from './constants';
import { pieceLength, pointAlongRoute, routeLength } from './geometry';
import { heightAlong, pieceRise } from './grade';
import { buildLoopPath, type Pose } from './path';
import { headingStep, isPieceKind, isRotation, oppositeHeading, portsOf } from './pieces';
import { stationRun, stationsOf } from './stations';
import { trackCells, type TrackCells } from './trackCells';
import { defaultSettings, exitFor, routeOf, type TurnoutRoute, type TurnoutSettings } from './turnouts';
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

/**
 * How far past either end of the train the game's window reaches: a crossing within its approach distance is in view,
 * and so is the end of the rails from the longest stop a train can need (`STOP_LOOKAHEAD`; pinned by `driveStep.test.ts`).
 */
export const ROUTE_LOOKAHEAD = Math.max(CROSSING_APPROACH + ROUTE_MARGIN, STOP_LOOKAHEAD);

/** Rise over run along a segment in the direction the train runs it; a turnout or curve is level. Never -0. */
function gradeOf(seg: RouteSegment): number {
  if (seg.piece.kind !== 'straight') return 0;
  return ((seg.reversed ? -1 : 1) * pieceRise(seg.piece) * LEVEL_HEIGHT) / seg.length || 0;
}

/** The piece a train starts on and the edge it enters it through. */
export interface RouteStart {
  readonly pieceId: string;
  readonly entry: Heading;
}

/**
 * The walk a train entering `start` would make, stopping at a dead end or a repeated (piece, entry):
 * its summed length, `closed` when it came back to the start, and the edge it left the start piece by.
 */
function walkFrom(
  cells: TrackCells,
  byId: ReadonlyMap<string, TrackPiece>,
  start: RouteStart,
  settings: TurnoutSettings,
): { length: number; closed: boolean; firstExit: Heading | null } {
  const seen = new Set<string>();
  let piece = byId.get(start.pieceId);
  let entry = start.entry;
  let total = 0;
  let firstExit: Heading | null = null;
  let closed = false;
  while (piece) {
    const mark = `${piece.id}|${entry}`;
    if (seen.has(mark)) {
      closed = mark === `${start.pieceId}|${start.entry}`;
      break;
    }
    seen.add(mark);
    const exit = exitFor(piece, entry, settings);
    if (exit === null) break;
    firstExit ??= exit;
    total += routeLength(piece, routeOf(piece, entry, exit));
    const step = headingStep(exit);
    entry = oppositeHeading(exit);
    piece = cells.facing(piece.col + step.dcol, piece.row + step.drow, entry);
  }
  return { length: total, closed, firstExit };
}

/**
 * How much track the train has to run on from `start`: the loop's length, or the walk forward plus the
 * walk back from the start, the start piece counted once. 0 when the start does not fit the layout.
 */
export function runLength(layout: Layout, start: RouteStart): number {
  const cells = trackCells(layout.pieces);
  const byId = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) if (cells.owns(piece) && !byId.has(piece.id)) byId.set(piece.id, piece);
  const settings = defaultSettings(layout);
  const ahead = walkFrom(cells, byId, start, settings);
  const piece = byId.get(start.pieceId);
  if (ahead.closed || !piece || ahead.firstExit === null) return ahead.length;
  const back = walkFrom(cells, byId, { pieceId: piece.id, entry: ahead.firstExit }, settings);
  return ahead.length + back.length - routeLength(piece, routeOf(piece, start.entry, ahead.firstExit));
}

/**
 * Where the train starts, on any layout; `null` when there is no track to
 * stand on. A layout with a loop starts at the loop's first piece, entered
 * through its first port. Otherwise the seed is the first piece of the first
 * station with a valid run, failing that the first readable piece laid, entered
 * through whichever port gives the longer run forward. This is the only
 * production reader of the loop.
 */
export function routeStart(layout: Layout): RouteStart | null {
  const pieces: TrackPiece[] = Array.isArray(layout?.pieces) ? layout.pieces : [];
  const loop = buildLoopPath(layout);
  const loopId = loop?.pieceIds[0];
  const loopPiece = loopId === undefined ? undefined : pieces.find((p) => p.id === loopId);
  if (loopPiece) return { pieceId: loopPiece.id, entry: portsOf(loopPiece)[0] };

  const readable = pieces.filter(
    (p) => typeof p === 'object' && p !== null && isPieceKind(p.kind) && isRotation(p.rotation) && Number.isInteger(p.col) && Number.isInteger(p.row),
  );
  const cells = trackCells(readable);
  const byId = new Map<string, TrackPiece>();
  for (const piece of readable) if (cells.owns(piece) && !byId.has(piece.id)) byId.set(piece.id, piece);

  let seed: TrackPiece | undefined;
  for (const station of stationsOf(layout)) {
    const first = stationRun(layout, station)?.[0];
    const found = first ? byId.get(first.id) : undefined;
    if (found) {
      seed = found;
      break;
    }
  }
  seed ??= readable.find((p) => cells.owns(p));
  if (!seed) return null;

  const settings = defaultSettings(layout);
  const [a, b] = portsOf(seed);
  const runA = walkFrom(cells, byId, { pieceId: seed.id, entry: a }, settings).length;
  const runB = walkFrom(cells, byId, { pieceId: seed.id, entry: b }, settings).length;
  return { pieceId: seed.id, entry: runB > runA + 1e-9 ? b : a };
}

/** The pose of the train's start (distance 0 of a fresh route); `null` without a start. */
export function routeStartPose(layout: Layout): Pose | null {
  const route = createRoute(layout, defaultSettings(layout));
  return route ? route.poseAt(0) : null;
}

export interface TrainRoute extends PathSampler {
  readonly wraps: false;
  /** The window's length. */
  readonly length: number;
  readonly segments: readonly RouteSegment[];
  /** True when, under the settings of the last `advance`, nothing joins beyond the window's last segment (the rails end there). */
  readonly endsAhead: boolean;
  /** True when nothing joins before the window's first segment. */
  readonly endsBehind: boolean;
  /** The pose at `distance`, clamped into the window (never wrapped). */
  poseAt(distance: number): Pose;
  /** Rise over run under `distance`, in the direction of increasing window distance (0 on a turnout or curve). */
  gradeAt(distance: number): number;
  /** The segment holding `distance` (the last one starting at or before it). */
  segmentAt(distance: number): RouteSegment;
  /** The id of the piece holding `distance`. */
  pieceAt(distance: number): string;
  /** The ids of every piece the span `[rear, front]` touches (touching counts), in route order. */
  occupiedPieceIds(rear: number, front: number): string[];
  /**
   * Moves the engine by `step` from `distance`. `behind` and `ahead` are how
   * far the train reaches behind and in front of the engine. Returns the
   * engine's distance in the re-based window and the step it really moved.
   * A train whose leading end meets the end of the rails is stopped there:
   * a safety net only, since the throttle is capped to ease the train to a
   * halt short of a buffer stop first.
   */
  advance(distance: number, step: number, settings: TurnoutSettings, behind: number, ahead: number): { distance: number; moved: number };
}

/**
 * A route over `layout`'s pieces starting from `options.start` or, by default,
 * `routeStart(layout)`; `null` when there is neither or it does not fit the
 * piece. `options.margin` is how far past either end of the train the window
 * reaches (default `ROUTE_MARGIN`).
 */
export function createRoute(
  layout: Layout,
  settings: TurnoutSettings,
  options: { start?: RouteStart; margin?: number } = {},
): TrainRoute | null {
  const start = options.start ?? routeStart(layout);
  if (!start) return null;
  const margin = options.margin ?? ROUTE_MARGIN;
  const seedId = start.pieceId;
  const cells = trackCells(layout.pieces);
  const seedPiece = layout.pieces.find((piece) => piece.id === seedId);
  if (!seedPiece) return null;
  if (!portsOf(seedPiece).includes(start.entry)) return null;

  const segmentOf = (piece: TrackPiece, entry: Heading, exit: Heading, start: number): RouteSegment => {
    const route = routeOf(piece, entry, exit);
    return { piece, entry, exit, route, reversed: entry !== portsOf(piece)[0], start, length: routeLength(piece, route) };
  };

  const seedEntry = start.entry;
  const seedExit = exitFor(seedPiece, seedEntry, settings);
  if (seedExit === null) return null;
  const segments: RouteSegment[] = [segmentOf(seedPiece, seedEntry, seedExit, 0)];

  const windowEnd = (): number => {
    const last = segments[segments.length - 1] as RouteSegment;
    return last.start + last.length;
  };

  /** The next segment after the last one, without adding it; `null` at the end of the rails. */
  const peekAhead = (settingsNow: TurnoutSettings): RouteSegment | null => {
    const last = segments[segments.length - 1] as RouteSegment;
    const step = headingStep(last.exit);
    const entry = oppositeHeading(last.exit);
    const next = cells.facing(last.piece.col + step.dcol, last.piece.row + step.drow, entry);
    if (!next) return null;
    const exit = exitFor(next, entry, settingsNow);
    if (exit === null) return null;
    return segmentOf(next, entry, exit, windowEnd());
  };

  /** The segment before the first one, without adding it; `null` at the end of the rails. */
  const peekBehind = (settingsNow: TurnoutSettings): RouteSegment | null => {
    const first = segments[0] as RouteSegment;
    const step = headingStep(first.entry);
    // The edge shared with the first segment, seen from the previous piece: it is where that piece was left going forward.
    const exit = oppositeHeading(first.entry);
    const prev = cells.facing(first.piece.col + step.dcol, first.piece.row + step.drow, exit);
    if (!prev) return null;
    // Walked backwards the same rule applies: the way in is where a train running backwards would leave.
    const entry = exitFor(prev, exit, settingsNow);
    if (entry === null) return null;
    return segmentOf(prev, entry, exit, first.start - routeLength(prev, routeOf(prev, entry, exit)));
  };

  /** Appends the piece after the last segment; false at a dead end. */
  const extendAhead = (settingsNow: TurnoutSettings): boolean => {
    const made = peekAhead(settingsNow);
    if (!made) return false;
    segments.push(made);
    return true;
  };

  /** Prepends the piece before the first segment; false at a dead end. */
  const extendBehind = (settingsNow: TurnoutSettings): boolean => {
    const made = peekBehind(settingsNow);
    if (!made) return false;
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

  let endsAhead = peekAhead(settings) === null;
  let endsBehind = peekBehind(settings) === null;

  const route: TrainRoute = {
    wraps: false,
    get endsAhead(): boolean {
      return endsAhead;
    },
    get endsBehind(): boolean {
      return endsBehind;
    },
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
      const y = seg.piece.kind === 'straight' ? heightAlong(seg.piece, seg.reversed ? 1 - t : t) : 0;
      return {
        point: along.point,
        tangent: along.tangent,
        heading: Math.atan2(-along.tangent.z, along.tangent.x),
        y,
        pitch: Math.atan(gradeOf(seg)) || 0,
      };
    },
    gradeAt: (distance) => gradeOf(find(Number.isFinite(distance) ? distance : 0)),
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
      while (windowEnd() < target + ahead + margin && !deadAhead) deadAhead = !extendAhead(settingsNow);
      while ((segments[0] as RouteSegment).start > target - behind - margin && !deadBehind) deadBehind = !extendBehind(settingsNow);
      // Safety net: the throttle normally holds the train short of the buffer stop (see `roomToBuffer`), so this never engages in a normal approach.
      if (move > 0 && deadAhead) target = Math.min(target, windowEnd() - ahead);
      if (move < 0 && deadBehind) target = Math.max(target, (segments[0] as RouteSegment).start + behind);
      if (move > 0 && target < from) target = from;
      if (move < 0 && target > from) target = from;

      const shift = -(segments[0] as RouteSegment).start;
      for (const seg of segments) seg.start += shift;
      endsAhead = peekAhead(settingsNow) === null;
      endsBehind = peekBehind(settingsNow) === null;
      return { distance: target + shift, moved: target - from };
    },
  };
  return route;
}

/**
 * Puts the whole train on the rails and returns the engine's distance: the
 * window is extended `behind` the engine standing at `from` (the route's
 * start by default), and when the rails end behind the train it is rolled
 * forward by the overhang (the leading end stops at a dead end). Used at the
 * start and again when the train grows longer while it stands near the end of
 * the rails. A loop never rolls.
 */
export function placeTrain(route: TrainRoute, settings: TurnoutSettings, behind: number, ahead: number, from = 0): number {
  let d = route.advance(from, 0, settings, behind, ahead).distance;
  const overhang = behind - d;
  if (overhang > 1e-9) d = route.advance(d, overhang, settings, behind, ahead).distance;
  return d;
}

/** One stretch of a station run or crossing piece as the route sees it. */
export interface RouteSpan {
  start: number;
  end: number;
  length: number;
}

/**
 * Where the pieces of a straight run (`pieceIds` in run order: a station's
 * platform or `[crossing.trackPieceId]`) lie in the route window. Each maximal
 * block of consecutive window segments, none on a diverging leg, whose pieces
 * are consecutive members of the run gives one span. A train cannot leave a
 * straight run part-way, so when a block touches an end of the window and has
 * not reached the run's end in that direction, the pieces still missing are
 * added on by their length. Spans come back ordered by `start`; a run seen
 * twice (a tiny loop) gives two spans.
 */
export function spansOnRoute(route: TrainRoute, pieceIds: readonly string[]): RouteSpan[] {
  const segments = route.segments;
  const index = new Map<string, number>();
  pieceIds.forEach((id, i) => {
    if (!index.has(id)) index.set(id, i);
  });
  const runIndex = (seg: RouteSegment | undefined): number | undefined =>
    seg && seg.route !== 'diverging' ? index.get(seg.piece.id) : undefined;
  const straight = pieceLength({ kind: 'straight' });
  const n = pieceIds.length;
  const spans: RouteSpan[] = [];
  let i = 0;
  while (i < segments.length) {
    const first = runIndex(segments[i]);
    if (first === undefined) {
      i += 1;
      continue;
    }
    let j = i;
    let dir = 0;
    let last = first;
    while (j + 1 < segments.length) {
      const next = runIndex(segments[j + 1]);
      if (next === undefined) break;
      const delta = next - last;
      if (Math.abs(delta) !== 1 || (dir !== 0 && delta !== dir)) break;
      dir = delta;
      last = next;
      j += 1;
    }
    const a = segments[i] as RouteSegment;
    const b = segments[j] as RouteSegment;
    if (dir === 0) {
      // One piece in view: runs are ordered west to east or north to south, so the way the train leaves it says which way the run counts.
      dir = b.exit === 'E' || b.exit === 'S' ? 1 : -1;
    }
    let start = a.start;
    let end = b.start + b.length;
    if (i === 0) {
      for (let k = first - dir; k >= 0 && k < n; k -= dir) start -= straight;
    }
    if (j === segments.length - 1) {
      for (let k = last + dir; k >= 0 && k < n; k += dir) end += straight;
    }
    spans.push({ start, end, length: end - start });
    i = j + 1;
  }
  return spans.sort((x, y) => x.start - y.start);
}

/**
 * True when no part of the train, `rear` to `front` along the route, stands on
 * a turnout's diverging leg. The stop score, the timetable and the goods
 * loading count a train only while this holds.
 */
export function trainClearOfBranches(route: TrainRoute, rear: number, front: number): boolean {
  return route.segments.every((seg) => seg.start > front + 1e-9 || seg.start + seg.length < rear - 1e-9 || seg.route !== 'diverging');
}
