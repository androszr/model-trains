/**
 * The road as one open drive: where a point is, and which way it faces, after
 * travelling any distance from the village end. Unlike the loop path it does
 * not wrap: past either end it carries straight on, so a car can drive off the
 * edge of the board and appear from beyond the start. Pure and renderer-free;
 * every position comes from `pointAlong` in `./geometry`.
 */
import { roadRoute } from './connectivity';
import { pieceLength, pointAlong } from './geometry';
import { headingStep, oppositeHeading, portsOf } from './pieces';
import type { Pose } from './path';
import type { Heading, Layout, TrackPiece } from './types';

export interface RoadPath {
  /** Total length of the drive, in board units. */
  readonly length: number;
  /** The road's piece ids in driving order. */
  readonly pieceIds: readonly string[];
  /** `starts[i]` is the distance along the drive at which piece `i` begins. */
  readonly starts: readonly number[];
  /** The pose after `distance`, shifted `lane` to the left of travel; straight on past either end. */
  poseAt(distance: number, lane?: number): Pose;
}

interface Segment {
  piece: TrackPiece;
  reversed: boolean;
  start: number;
  length: number;
}

function stepHeading(prev: TrackPiece, cur: TrackPiece): Heading | null {
  for (const h of ['N', 'E', 'S', 'W'] as const) {
    const step = headingStep(h);
    if (prev.col + step.dcol === cur.col && prev.row + step.drow === cur.row) return h;
  }
  return null;
}

/** The road as one open drive in `roadRoute` order; `null` when there is no road. Never throws. */
export function buildRoadPath(layout: Layout): RoadPath | null {
  const ids = roadRoute(layout);
  if (ids.length === 0) return null;
  const stored: unknown = (layout as { road?: unknown }).road;
  const road = Array.isArray(stored) ? (stored as TrackPiece[]) : [];
  const pieces: TrackPiece[] = [];
  for (const id of ids) {
    const piece = road.find((p) => p.id === id);
    if (!piece) return null;
    pieces.push(piece);
  }

  const segments: Segment[] = [];
  let total = 0;
  for (let i = 0; i < pieces.length; i += 1) {
    const cur = pieces[i] as TrackPiece;
    const [first, second] = portsOf(cur);
    let entry: Heading;
    if (i > 0) {
      const exit = stepHeading(pieces[i - 1] as TrackPiece, cur);
      if (exit === null) return null;
      entry = oppositeHeading(exit);
    } else if (pieces.length > 1) {
      const toNext = stepHeading(cur, pieces[1] as TrackPiece);
      if (toNext === null) return null;
      entry = toNext === first ? second : first;
    } else {
      entry = first;
    }
    if (entry !== first && entry !== second) return null;
    const length = pieceLength(cur);
    segments.push({ piece: cur, reversed: entry === second, start: total, length });
    total += length;
  }

  const length = total;
  const starts = segments.map((s) => s.start);

  const at = (d: number): Pose => {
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

  const poseAt = (distance: number, lane = 0): Pose => {
    const d = Number.isFinite(distance) ? distance : 0;
    const clamped = Math.min(length, Math.max(0, d));
    const base = at(clamped);
    const beyond = d - clamped;
    const sideways = Number.isFinite(lane) ? lane : 0;
    return {
      point: {
        x: base.point.x + beyond * base.tangent.x + sideways * base.tangent.z,
        z: base.point.z + beyond * base.tangent.z - sideways * base.tangent.x,
      },
      tangent: base.tangent,
      heading: base.heading,
    };
  };

  return { length, pieceIds: ids, starts, poseAt };
}
