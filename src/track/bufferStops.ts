/**
 * Buffer stops: one stands at every loose end of track (a port that joins
 * nothing), derived from the layout and never stored. Also the room a train
 * has left before the buffer stop at the end of its route window, which the
 * throttle uses to ease the train to a halt short of it. Pure and
 * renderer-free.
 */
import { BUFFER_STOP_STAND_OFF } from './constants';
import { deadEnds } from './connectivity';
import { bufferStopPlacement } from './geometry';
import type { TrainRoute } from './route';
import type { Heading, Layout, Point2 } from './types';

/** A buffer stop at a loose end: where its beam stands and the heading of a train running into it. */
export interface BufferStop {
  readonly pieceId: string;
  readonly port: Heading;
  readonly point: Point2;
  /** Yaw about +y that turns +x onto the way a train runs into the buffer stop, `atan2(−tangent.z, tangent.x)`. */
  readonly heading: number;
}

/** The buffer stops of `layout`, one per loose end, in `deadEnds` order. */
export function bufferStops(layout: Layout): BufferStop[] {
  const stops: BufferStop[] = [];
  const pieces = Array.isArray(layout?.pieces) ? layout.pieces : [];
  for (const end of deadEnds(layout)) {
    const piece = pieces.find((p) => p.id === end.pieceId);
    const placed = piece ? bufferStopPlacement(piece, end.port) : null;
    if (!placed) continue;
    stops.push({
      pieceId: end.pieceId,
      port: end.port,
      point: placed.point,
      heading: Math.atan2(-placed.tangent.z, placed.tangent.x),
    });
  }
  return stops;
}

/**
 * How far the train's leading end may still run towards the buffer stop at
 * the end of the window in `heading` (1: the window's far end, −1: its near
 * end), `Infinity` when the rails do not end there. `distance` is the engine's
 * place in the window, `behind` and `ahead` how far the train reaches either
 * side of it. Negative when the train is already inside the stand-off.
 */
export function roomToBuffer(route: TrainRoute, distance: number, behind: number, ahead: number, heading: 1 | -1): number {
  if (![distance, behind, ahead].every(Number.isFinite)) return Infinity;
  const segments = route.segments;
  if (heading === 1) {
    if (!route.endsAhead) return Infinity;
    const last = segments[segments.length - 1];
    if (!last) return Infinity;
    return last.start + last.length - BUFFER_STOP_STAND_OFF - (distance + ahead);
  }
  if (!route.endsBehind) return Infinity;
  const first = segments[0];
  if (!first) return Infinity;
  return distance - behind - (first.start + BUFFER_STOP_STAND_OFF);
}

/**
 * The steepest descent the train meets between the engine and the end of its
 * window in `heading` (1: towards the far end, −1: towards the near end): the
 * most negative travel-direction grade over the segments from `distance` on,
 * never above 0. The weakest brakes the train will have on the way follow
 * from it.
 */
export function descentAhead(route: TrainRoute, distance: number, heading: 1 | -1): number {
  if (!Number.isFinite(distance)) return 0;
  let steepest = 0;
  for (const seg of route.segments) {
    const end = seg.start + seg.length;
    const ahead = heading === 1 ? end > distance : seg.start < distance;
    if (!ahead) continue;
    steepest = Math.min(steepest, heading * route.gradeAt(seg.start + seg.length / 2));
  }
  return steepest || 0;
}
