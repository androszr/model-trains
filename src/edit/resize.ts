/**
 * Resizing a built layout one side at a time. A `Trim` says how many whole squares are added
 * (positive) or taken away (negative) on each edge of the table. Growing or shrinking the north or
 * west edge shifts every item's `col`/`row` (and the hill's footprint) so the track holds still
 * against the edges left alone. What no longer fits is dropped, with what depended on it: a station
 * whose platform pieces went or whose platform would fall off the table, a hill whose ground is cut
 * or whose tunnel run lost a piece, a car-park annex whose car park went. Nothing is repaired — the
 * checker reports the dangling ends a cut leaves. Pure: the input is never mutated, ids never change.
 */
import { carParkSquares } from '../track/connectivity';
import { pruneFurniture } from '../track/furniture';
import { headingStep } from '../track/pieces';
import { stationCells, stationsOf } from '../track/stations';
import type { Hill, Layout, RoadPiece, SceneryItem, Station, TrackPiece } from '../track/types';
import { type BoardAxis, type BoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE } from './boardSize';

export type Side = 'north' | 'south' | 'east' | 'west';
export const SIDES: readonly Side[] = ['north', 'south', 'east', 'west'];

/** Whole squares added (positive) or removed (negative) on each edge. */
export interface Trim {
  north: number;
  south: number;
  east: number;
  west: number;
}

export const NO_TRIM: Trim = { north: 0, south: 0, east: 0, west: 0 };

/** The table the trim gives; always a fresh object. */
export function trimmedBoard(board: BoardSize, trim: Trim): BoardSize {
  return { cols: board.cols + trim.west + trim.east, rows: board.rows + trim.north + trim.south };
}

/**
 * One square more or fewer on one side, stopping at the editor's size limits. At a limit the very
 * same object comes back. Each axis is judged on its own: a step is taken when that axis lands
 * inside the range, or nearer to it — a saved table may be any size, and one already outside the
 * range must still be able to step back towards it rather than have every button greyed.
 */
export function stepTrim(board: BoardSize, trim: Trim, side: Side, delta: -1 | 1): Trim {
  const next: Trim = { ...trim, [side]: trim[side] + delta };
  const axis: BoardAxis = side === 'north' || side === 'south' ? 'rows' : 'cols';
  const after = trimmedBoard(board, next)[axis];
  const before = trimmedBoard(board, trim)[axis];
  const outside = (value: number): number => Math.max(0, MIN_BOARD_SIZE[axis] - value, value - MAX_BOARD_SIZE[axis]);
  return Number.isInteger(after) && (outside(after) === 0 || outside(after) < outside(before)) ? next : trim;
}

export function sameTrim(a: Trim, b: Trim): boolean {
  return a.north === b.north && a.south === b.south && a.east === b.east && a.west === b.west;
}

export function isNoTrim(trim: Trim): boolean {
  return sameTrim(trim, NO_TRIM);
}

/** How many of each kind a resize removes. */
export interface Removed {
  track: number;
  trees: number;
  buildings: number;
  road: number;
  stations: number;
  hill: 0 | 1;
}

const NOTHING_REMOVED: Removed = { track: 0, trees: 0, buildings: 0, road: 0, stations: 0, hill: 0 };

/**
 * The layout on the trimmed table and what went. A zero trim returns the input layout itself. The
 * result is of the stored shape; `structures` and `road` keep their key (possibly `[]`) when the
 * input had it, and the `hill` key is left out when the hill went.
 */
export function resizeLayout(layout: Layout, trim: Trim): { layout: Layout; removed: Removed } {
  if (isNoTrim(trim)) return { layout, removed: { ...NOTHING_REMOVED } };
  const board = trimmedBoard(layout.board, trim);
  const dcol = trim.west;
  const drow = trim.north;
  const fits = (col: number, row: number): boolean => col >= 0 && row >= 0 && col < board.cols && row < board.rows;
  const removed: Removed = { ...NOTHING_REMOVED };

  const pieces: TrackPiece[] = [];
  for (const piece of layout.pieces) {
    const moved = { ...piece, col: piece.col + dcol, row: piece.row + drow };
    if (fits(moved.col, moved.row)) pieces.push(moved);
    else removed.track += 1;
  }
  const kept = new Map(pieces.map((piece) => [piece.id, piece]));
  // Only a piece the cut took counts against a dependant; an id that was already missing is the checker's complaint, not the resize's.
  const had = new Set(layout.pieces.map((piece) => piece.id));
  const cut = (id: string): boolean => had.has(id) && !kept.has(id);

  const scenery: SceneryItem[] = [];
  for (const item of layout.scenery) {
    const moved = { ...item, col: item.col + dcol, row: item.row + drow };
    if (fits(moved.col, moved.row)) scenery.push(moved);
    else if (item.kind === 'tree') removed.trees += 1;
    else removed.buildings += 1;
  }

  const result: Layout = { version: layout.version, name: layout.name, board, pieces, scenery };

  if (layout.structures !== undefined) {
    const structures: Station[] = [];
    for (const station of layout.structures) {
      // Judged on two facts only: every platform piece survived, and every platform square is on the table.
      const step = headingStep(station.side);
      const sound = station.pieceIds.every((id) => {
        if (cut(id)) return false;
        const piece = kept.get(id);
        return piece === undefined || fits(piece.col + step.dcol, piece.row + step.drow);
      });
      if (sound) structures.push(station);
      else removed.stations += 1;
    }
    result.structures = structures;
  }

  if (layout.road !== undefined) {
    const cut: RoadPiece[] = [];
    for (const piece of layout.road) {
      const moved = { ...piece, col: piece.col + dcol, row: piece.row + drow };
      if (fits(moved.col, moved.row)) cut.push(moved);
      else removed.road += 1;
    }
    const shifted: Layout = { ...result, road: cut };
    const hasCarPark = (squares: RoadPiece[]): boolean => squares.some((square) => square.kind === 'car-park');
    // An annex whose car park went in the cut goes with it.
    const road = cut.filter((piece) => {
      if (piece.kind !== 'car-park-annex') return true;
      const orphaned = hasCarPark(carParkSquares(layout, piece.id)) && !hasCarPark(carParkSquares(shifted, piece.id));
      if (orphaned) removed.road += 1;
      return !orphaned;
    });
    result.road = road;
  }

  if (layout.hill !== undefined) {
    const fp = layout.hill.footprint;
    const footprint = { ...fp, col: fp.col + dcol, row: fp.row + drow };
    const grounded = footprint.col >= 0 && footprint.row >= 0 && footprint.col + footprint.cols <= board.cols && footprint.row + footprint.rows <= board.rows;
    const tunnelled = !layout.hill.tunnel.pieceIds.some(cut);
    if (grounded && tunnelled) {
      const hill: Hill = { ...layout.hill, footprint };
      result.hill = hill;
    } else removed.hill = 1;
  }

  // Fences and lamp posts travel with the squares they stand on; any that no longer fit or lost their ground go.
  if (Array.isArray(layout.furniture)) {
    result.furniture = layout.furniture.flatMap((item) => {
      const moved = { ...item, col: item.col + dcol, row: item.row + drow };
      return fits(moved.col, moved.row) ? [moved] : [];
    });
  }

  return { layout: pruneFurniture(result), removed };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The one sentence that says what a resize will remove. */
export function describeRemoval(removed: Removed): string {
  const parts: string[] = [];
  if (removed.track > 0) parts.push(plural(removed.track, 'track piece', 'track pieces'));
  if (removed.trees > 0) parts.push(plural(removed.trees, 'tree', 'trees'));
  if (removed.buildings > 0) parts.push(plural(removed.buildings, 'building', 'buildings'));
  if (removed.road > 0) parts.push(plural(removed.road, 'road piece', 'road pieces'));
  if (removed.stations > 0) parts.push(plural(removed.stations, 'station', 'stations'));
  if (removed.hill > 0) parts.push('the hill');
  if (parts.length === 0) return 'Nothing will be removed.';
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.slice(-1).join('')}` : parts.join('');
  return `${list} will be removed.`;
}

/**
 * True when `after` has exactly the stations `before` had, each standing on the same platform
 * squares. The people drawn at start-up belong to `before`'s stations; once a resize shifts or
 * drops a station they would stand on the old squares, so they are shown only while this holds.
 */
export function sameStationSquares(before: Layout, after: Layout): boolean {
  const was = stationsOf(before);
  const now = stationsOf(after);
  if (was.length !== now.length) return false;
  return now.every((station) => {
    const old = was.find((other) => other.id === station.id);
    if (!old) return false;
    const a = stationCells(before, old);
    const b = stationCells(after, station);
    return a.length === b.length && a.every((cell, index) => cell.col === b[index]?.col && cell.row === b[index]?.row);
  });
}
