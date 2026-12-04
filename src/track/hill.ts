/**
 * Hill and tunnel logic in board space: which track runs through the tunnel,
 * in what order, and how high the hill stands at any point. No rendering types.
 */
import { CELL_SIZE, HILL_CAMERA_MARGIN, HILL_END_FACTOR } from './constants';
import { cellKey, headingStep, oppositeHeading, portsOf } from './pieces';
import type { CellRect, Heading, Hill, Layout, TrackPiece } from './types';

export type TunnelAxis = 'ns' | 'ew';

export interface HillBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The span pieces joined to `piece` through one of its ports, each with the port that leads to it. */
function spanNeighbours(piece: TrackPiece, byCell: Map<string, TrackPiece>): { port: Heading; next: TrackPiece }[] {
  const found: { port: Heading; next: TrackPiece }[] = [];
  for (const port of portsOf(piece)) {
    const step = headingStep(port);
    const next = byCell.get(cellKey(piece.col + step.dcol, piece.row + step.drow));
    if (next && portsOf(next).includes(oppositeHeading(port))) found.push({ port, next });
  }
  return found;
}

/**
 * The tunnel's pieces in travel order, or `null` when `ids` is not one
 * unbroken run of straight track: an empty list, an unknown or repeated id, a
 * curve, two separate runs, a gap or a closed ring all give `null`. The walk
 * starts at the end whose loose port is its first port (so the order follows
 * the pieces' own direction), falling back to whichever end comes first in
 * `pieces`; it is bounded by `ids.length` and never recurses.
 */
export function orderedTunnelSpan(pieces: readonly TrackPiece[], ids: readonly string[]): TrackPiece[] | null {
  if (ids.length === 0) return null;
  const byId = new Map<string, TrackPiece>();
  for (const piece of pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);

  const span = new Set<TrackPiece>();
  const byCell = new Map<string, TrackPiece>();
  for (const id of ids) {
    const piece = byId.get(id);
    if (!piece || piece.kind !== 'straight' || span.has(piece)) return null;
    const key = cellKey(piece.col, piece.row);
    if (byCell.has(key)) return null;
    span.add(piece);
    byCell.set(key, piece);
  }

  const ordered = pieces.filter((p) => span.has(p));
  const ends = ordered.filter((p) => spanNeighbours(p, byCell).length <= 1);
  const start =
    ends.find((p) => {
      const linked = spanNeighbours(p, byCell).map((n) => n.port);
      return !linked.includes(portsOf(p)[0]);
    }) ?? ends[0];
  if (!start) return null;

  const path: TrackPiece[] = [start];
  const visited = new Set<TrackPiece>(path);
  let current = start;
  for (let steps = 0; steps < ids.length; steps += 1) {
    const next = spanNeighbours(current, byCell)
      .map((n) => n.next)
      .find((p) => !visited.has(p));
    if (!next) break;
    path.push(next);
    visited.add(next);
    current = next;
  }
  return path.length === ids.length ? path : null;
}

/** The direction the tunnel runs: north–south or east–west. */
export function tunnelAxis(span: readonly TrackPiece[]): TunnelAxis {
  const first = span[0];
  return first && portsOf(first).includes('N') ? 'ns' : 'ew';
}

/** The way a mound runs when its tunnel cannot say: along its longer side (a square runs north–south). */
export function footprintAxis(footprint: Pick<CellRect, 'cols' | 'rows'>): TunnelAxis {
  return footprint.rows >= footprint.cols ? 'ns' : 'ew';
}

/** The hill's footprint in board units. */
export function hillBounds(hill: Pick<Hill, 'footprint'>): HillBounds {
  const { col, row, cols, rows } = hill.footprint;
  return { minX: col * CELL_SIZE, maxX: (col + cols) * CELL_SIZE, minZ: row * CELL_SIZE, maxZ: (row + rows) * CELL_SIZE };
}

/**
 * The hill's height above the grass at board point `(x, z)`:
 * `height · sin²(π u) · (END_FACTOR + (1 − END_FACTOR) · sin(π v))`, where `u`
 * runs 0…1 across the tunnel's axis and `v` 0…1 along it. It is 0 on the two
 * long edges, highest over the track, `HILL_END_FACTOR · height` over the
 * track at each tunnel end, and 0 outside the footprint.
 */
export function hillHeightAt(hill: Hill, axis: TunnelAxis, x: number, z: number): number {
  const b = hillBounds(hill);
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return 0;
  const fx = (x - b.minX) / (b.maxX - b.minX);
  const fz = (z - b.minZ) / (b.maxZ - b.minZ);
  const u = axis === 'ns' ? fx : fz;
  const v = axis === 'ns' ? fz : fx;
  const bump = Math.sin(Math.PI * u) ** 2;
  const shoulder = HILL_END_FACTOR + (1 - HILL_END_FACTOR) * Math.sin(Math.PI * v);
  return hill.height * bump * shoulder;
}

/** The lowest the camera may go: just above the hill's peak, or 0 without a hill. */
export function hillClearance(layout: Pick<Layout, 'hill'>): number {
  return layout.hill ? layout.hill.height + HILL_CAMERA_MARGIN : 0;
}
