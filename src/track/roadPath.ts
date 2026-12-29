/**
 * The road as one open drive: where a point is, and which way it faces, after
 * travelling any distance from the village end. Unlike the loop path it does
 * not wrap: past either end it carries straight on, so a car can drive off the
 * edge of the board and appear from beyond the start. Pure and renderer-free;
 * every position comes from `pointAlong` in `./geometry`. A tee is driven as
 * the straight or quarter curve joining the two of its ports the route uses
 * (through and through, or stem and through), the same rule `roadRoute`
 * walks it by. A car park at the end of a drive is crossed along its entrance
 * axis; parking in it is a later card. A car-park annex beside a car park is
 * not driven: it has no port, so `roadRoute` never reaches it.
 */
import { roadRoute } from './connectivity';
import { LEVEL_HEIGHT } from './constants';
import { pieceLength, pointAlong } from './geometry';
import { heightAlong, pieceRise } from './grade';
import { headingStep, oppositeHeading, portsOf, roadPortsOf } from './pieces';
import type { Pose } from './path';
import type { Heading, Layout, RoadPiece, Rotation, TrackPiece } from './types';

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

/** The shape a car drives across a road piece: a straight or curve, or for a tee the leg its route uses. */
type DriveShape = Pick<TrackPiece, 'kind' | 'col' | 'row' | 'rotation' | 'level' | 'rise'>;

interface Segment {
  piece: DriveShape;
  reversed: boolean;
  start: number;
  length: number;
}

function stepHeading(prev: RoadPiece, cur: RoadPiece): Heading | null {
  for (const h of ['N', 'E', 'S', 'W'] as const) {
    const step = headingStep(h);
    if (prev.col + step.dcol === cur.col && prev.row + step.drow === cur.row) return h;
  }
  return null;
}

/** The port a walk leaves `piece` by after arriving through `arriving`, as `roadRoute` does. */
function leaveBy(piece: RoadPiece, arriving: Heading): Heading | null {
  const ports = roadPortsOf(piece);
  const [a, b, stem] = ports;
  // A car park is driven through along its entrance axis: out by the side opposite its entrance.
  if (piece.kind === 'car-park') return arriving === a ? oppositeHeading(a) : null;
  if (a === undefined || b === undefined) return null;
  if (piece.kind === 'tee' && arriving === stem) return a;
  if (arriving === a) return b;
  if (arriving === b) return a;
  return null;
}

/** The straight or curve on `piece`'s cell whose two ports are `entry` and `exit`; `null` for none (a U-turn). */
function driveShape(piece: RoadPiece, entry: Heading, exit: Heading): DriveShape | null {
  if (piece.kind === 'car-park') return { kind: 'straight', col: piece.col, row: piece.row, rotation: piece.rotation };
  if (piece.kind !== 'tee') return piece as DriveShape;
  for (const kind of ['straight', 'curve'] as const) {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      const ports = portsOf({ kind, rotation });
      if (ports.includes(entry) && ports.includes(exit)) return { kind, col: piece.col, row: piece.row, rotation };
    }
  }
  return null;
}

/** The road as one open drive in `roadRoute` order; `null` when there is no road. Never throws. */
export function buildRoadPath(layout: Layout): RoadPath | null {
  const ids = roadRoute(layout);
  if (ids.length === 0) return null;
  const stored: unknown = (layout as { road?: unknown }).road;
  const road = Array.isArray(stored) ? (stored as RoadPiece[]) : [];
  const pieces: RoadPiece[] = [];
  for (const id of ids) {
    const piece = road.find((p) => p.id === id);
    if (!piece) return null;
    pieces.push(piece);
  }

  const segments: Segment[] = [];
  let total = 0;
  for (let i = 0; i < pieces.length; i += 1) {
    const cur = pieces[i] as RoadPiece;
    const ports = roadPortsOf(cur);
    const next = pieces[i + 1];
    const toNext = next ? stepHeading(cur, next) : null;
    if (next && toNext === null) return null;
    let entry: Heading | undefined;
    if (i > 0) {
      const fromPrev = stepHeading(pieces[i - 1] as RoadPiece, cur);
      if (fromPrev === null) return null;
      entry = oppositeHeading(fromPrev);
    } else if (toNext !== null) {
      // The first piece is entered by whichever of its ports leads out to the next.
      entry = ports.find((port) => port !== toNext && leaveBy(cur, port) === toNext);
    } else {
      entry = ports[0];
    }
    if (entry === undefined || !ports.includes(entry)) return null;
    const exit = toNext ?? leaveBy(cur, entry);
    if (exit === null) return null;
    const shape = driveShape(cur, entry, exit);
    if (!shape) return null;
    const [first, second] = portsOf(shape);
    if (entry !== first && entry !== second) return null;
    const length = pieceLength(shape);
    segments.push({ piece: shape, reversed: entry === second, start: total, length });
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
    // A straight's heights are in port order; a reversed segment is driven from its second port to its first.
    const straight = seg.piece.kind === 'straight';
    const y = straight ? heightAlong(seg.piece, seg.reversed ? 1 - t : t) : 0;
    const pitch = straight ? Math.atan(((seg.reversed ? -1 : 1) * pieceRise(seg.piece) * LEVEL_HEIGHT) / seg.length) || 0 : 0;
    return { point: along.point, tangent, heading: Math.atan2(-tangent.z, tangent.x), y, pitch };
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
      y: base.y,
      pitch: base.pitch,
    };
  };

  return { length, pieceIds: ids, starts, poseAt };
}
