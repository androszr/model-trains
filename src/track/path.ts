/**
 * The loop of track as one continuous path: where a point is, and which way
 * it faces, after travelling any distance from the start. Pure and
 * renderer-free; every position comes from `pointAlong` in `./geometry`.
 *
 * Heading convention: `heading` is the yaw in radians about +y, right-handed
 * as three.js applies it, that turns the +x axis onto the direction of travel.
 * Rotating +x by θ about +y gives (cos θ, 0, −sin θ), so
 * `heading = atan2(−tangent.z, tangent.x)`. Models are built nose along +x, so
 * `rotation.y = heading` points them down the track.
 */
import { traceLoops } from './connectivity';
import { pieceLength, pointAlong } from './geometry';
import { headingStep, oppositeHeading, portsOf } from './pieces';
import type { Heading, Layout, Point2, TrackPiece } from './types';

export interface Pose {
  /** Board-space position on the centreline. */
  point: Point2;
  /** Unit direction of travel in board space (x east, z south). */
  tangent: Point2;
  /** Yaw about +y that turns +x onto `tangent`. */
  heading: number;
  /** Height of the rail centre above the grass, in board units; absent = 0. */
  y?: number;
  /** Tilt in radians, nose-up positive along the heading; absent = 0. */
  pitch?: number;
}

/** A spot beside the loop, in board space, and the direction of travel there. */
export interface SidePlacement {
  x: number;
  z: number;
  heading: number;
}

export interface TrackPath {
  /** Total length of one lap, in board units. */
  readonly length: number;
  /** The loop's piece ids in travel order. */
  readonly pieceIds: readonly string[];
  /** `starts[i]` is the distance along the lap at which piece `i` begins. */
  readonly starts: readonly number[];
  /** The pose after travelling `distance`, wrapped to the lap (negative allowed). */
  poseAt(distance: number): Pose;
}

interface Segment {
  piece: TrackPiece;
  reversed: boolean;
  start: number;
  length: number;
}

/** The heading `h` whose grid step goes from `prev` to `cur`, if they are neighbours. */
function stepHeading(prev: TrackPiece, cur: TrackPiece): Heading | null {
  for (const h of ['N', 'E', 'S', 'W'] as const) {
    const step = headingStep(h);
    if (prev.col + step.dcol === cur.col && prev.row + step.drow === cur.row) return h;
  }
  return null;
}

/**
 * The first closed loop `traceLoops` finds, as a continuous path in its
 * travel order; `null` when the layout has no loop. Never throws.
 */
export function buildLoopPath(layout: Layout): TrackPath | null {
  const ids = traceLoops(layout)[0];
  if (!ids || ids.length === 0) return null;

  const pieces: TrackPiece[] = [];
  for (const id of ids) {
    const piece = layout.pieces.find((p) => p.id === id);
    if (!piece) return null;
    pieces.push(piece);
  }

  const segments: Segment[] = [];
  let total = 0;
  for (let i = 0; i < pieces.length; i += 1) {
    const cur = pieces[i] as TrackPiece;
    const prev = pieces[(i - 1 + pieces.length) % pieces.length] as TrackPiece;
    const exit = stepHeading(prev, cur);
    if (exit === null) return null;
    const entry = oppositeHeading(exit);
    const [first, second] = portsOf(cur);
    if (entry !== first && entry !== second) return null;
    const length = pieceLength(cur);
    segments.push({ piece: cur, reversed: entry === second, start: total, length });
    total += length;
  }

  const length = total;
  const starts = segments.map((s) => s.start);

  const poseAt = (distance: number): Pose => {
    const d = Number.isFinite(distance) ? ((distance % length) + length) % length : 0;
    // Binary search for the last segment starting at or before d.
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((segments[mid] as Segment).start <= d) lo = mid;
      else hi = mid - 1;
    }
    const seg = segments[lo] as Segment;
    const t = Math.min(1, Math.max(0, (d - seg.start) / seg.length));
    const along = pointAlong(seg.piece, seg.reversed ? 1 - t : t);
    const tangent = seg.reversed ? { x: -along.tangent.x, z: -along.tangent.z } : along.tangent;
    return { point: along.point, tangent, heading: Math.atan2(-tangent.z, tangent.x) };
  };

  return { length, pieceIds: ids, starts, poseAt };
}

/**
 * A point `offset` to the `side` of the centreline after travelling `distance`
 * round the loop, facing the direction of travel there; `offset` 0 is the
 * centreline.
 */
export function besidePath(path: TrackPath, distance: number, side: Heading, offset: number): SidePlacement {
  const pose = path.poseAt(distance);
  const step = headingStep(side);
  return { x: pose.point.x + step.dcol * offset, z: pose.point.z + step.drow * offset, heading: pose.heading };
}

/**
 * An open path through `pieces` in the order given, for a straight stretch
 * such as a platform: the first piece is entered through the port facing away
 * from the second (for one piece, `entry` when given, else its first port) and
 * each next piece from the one before. `poseAt` clamps to `[0, length]` instead of wrapping. `null` for
 * no pieces or two consecutive pieces that are not joined.
 */
export function buildRunPath(pieces: readonly TrackPiece[], entry?: Heading): TrackPath | null {
  const first = pieces[0];
  if (!first) return null;
  const segments: Segment[] = [];
  let total = 0;
  let into: Heading;
  const second = pieces[1];
  if (second) {
    const toward = stepHeading(first, second);
    if (toward === null) return null;
    into = oppositeHeading(toward);
  } else {
    into = entry !== undefined && portsOf(first).includes(entry) ? entry : portsOf(first)[0];
  }
  for (let i = 0; i < pieces.length; i += 1) {
    const cur = pieces[i] as TrackPiece;
    const [a, b] = portsOf(cur);
    if (into !== a && into !== b) return null;
    const exit = into === a ? b : a;
    const length = pieceLength(cur);
    segments.push({ piece: cur, reversed: into === b, start: total, length });
    total += length;
    const next = pieces[i + 1];
    if (next) {
      if (stepHeading(cur, next) !== exit) return null;
      into = oppositeHeading(exit);
    }
  }
  const length = total;
  const poseAt = (distance: number): Pose => {
    const d = Number.isFinite(distance) ? Math.min(length, Math.max(0, distance)) : 0;
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((segments[mid] as Segment).start <= d) lo = mid;
      else hi = mid - 1;
    }
    const seg = segments[lo] as Segment;
    const t = Math.min(1, Math.max(0, (d - seg.start) / seg.length));
    const along = pointAlong(seg.piece, seg.reversed ? 1 - t : t);
    const tangent = seg.reversed ? { x: -along.tangent.x, z: -along.tangent.z } : along.tangent;
    return { point: along.point, tangent, heading: Math.atan2(-tangent.z, tangent.x) };
  };
  return { length, pieceIds: pieces.map((p) => p.id), starts: segments.map((s) => s.start), poseAt };
}
