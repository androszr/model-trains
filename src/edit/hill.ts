/**
 * Shaping the hill in the editor, pure: which part of the hill a square is,
 * how a drag moves or resizes the footprint, how the tunnel list is derived
 * again, and the height clamp. Everything works in whole squares and returns
 * new values; nothing mutates. The checker (`validateLayout`) is the judge of
 * the result.
 */
import { MAX_HILL_HEIGHT, MIN_HILL_HEIGHT } from '../track/constants';
import type { Cell } from '../track/geometry';
import { footprintAxis } from '../track/hill';
import { cellKey } from '../track/pieces';
import type { CellRect, Hill, Layout, TrackPiece } from '../track/types';

export type HillHandle = { kind: 'move' } | { kind: 'edge'; north: boolean; south: boolean; east: boolean; west: boolean };

/** One slider or key step of the height. */
export const HILL_HEIGHT_STEP = 0.1;

/**
 * `null` outside the footprint. An end square along a side three or more squares long is an edge
 * handle (it stretches or shrinks that side; a corner does both); every other square moves the whole
 * hill, so a thin hill moves from its middle too. Only a hill no more than two squares each way has
 * no move square — it is stretched first, then moved — and there every square is an edge handle.
 */
export function hillHandleAt(hill: Pick<Hill, 'footprint'>, cell: Cell): HillHandle | null {
  const { col, row, cols, rows } = hill.footprint;
  if (cell.col < col || cell.col >= col + cols || cell.row < row || cell.row >= row + rows) return null;
  const west = cell.col === col;
  const east = cell.col === col + cols - 1;
  const north = cell.row === row;
  const south = cell.row === row + rows - 1;
  const longCols = cols >= 3;
  const longRows = rows >= 3;
  const atLongEnd = (longCols && (west || east)) || (longRows && (north || south));
  const nothingLong = !longCols && !longRows;
  return atLongEnd || (nothingLong && (west || east || north || south)) ? { kind: 'edge', north, south, east, west } : { kind: 'move' };
}

export interface HillDrag {
  origin: Hill;
  handle: HillHandle;
  from: Cell;
}

/** A drag begun on `handleCell` (a square of the hill) with the pointer first over `from`; `null` when that square is not on the hill. */
export function startHillDrag(hill: Hill, handleCell: Cell, from: Cell): HillDrag | null {
  const handle = hillHandleAt(hill, handleCell);
  return handle ? { origin: hill, handle, from } : null;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/**
 * One axis of a drag: the new start and end of `[lo, lo + size)` for a move `d` squares along it.
 * A flagged side follows the drag, outward to stretch and inward to shrink, never below one
 * square; on a one-square axis both sides are flagged and the drag's sign picks the side.
 */
function dragAxis(lo: number, size: number, low: boolean, high: boolean, d: number, max: number): [number, number] {
  let start = lo;
  let end = lo + size;
  if (low && high) {
    if (d < 0) start = clamp(lo + d, 0, end - 1);
    else if (d > 0) end = clamp(end + d, start + 1, max);
  } else {
    if (low) start = clamp(lo + d, 0, end - 1);
    if (high) end = clamp(end + d, start + 1, max);
  }
  return [start, end];
}

/**
 * The footprint the drag gives with the pointer now over `to`: the whole-square
 * distance from where it began, applied to the footprint as it was then (so the
 * result depends on where the pointer is, not the path it took). A move stays on
 * the table; a stretch stops at the table's edge and a shrink at one square.
 */
export function dragHill(drag: HillDrag, to: Cell, board: Layout['board']): CellRect {
  const dcol = to.col - drag.from.col;
  const drow = to.row - drag.from.row;
  const { col, row, cols, rows } = drag.origin.footprint;
  const handle = drag.handle;
  if (handle.kind === 'move') {
    return { col: clamp(col + dcol, 0, Math.max(0, board.cols - cols)), row: clamp(row + drow, 0, Math.max(0, board.rows - rows)), cols, rows };
  }
  const [left, right] = dragAxis(col, cols, handle.west, handle.east, dcol, board.cols);
  const [top, bottom] = dragAxis(row, rows, handle.north, handle.south, drow, board.rows);
  return { col: left, row: top, cols: right - left, rows: bottom - top };
}

/** Whether two hills (or two absences) are the same in footprint, height and tunnel list. */
export function sameHill(a: Hill | undefined, b: Hill | undefined): boolean {
  if (!a || !b) return a === b;
  const fa = a.footprint;
  const fb = b.footprint;
  const ia = a.tunnel.pieceIds;
  const ib = b.tunnel.pieceIds;
  return a.id === b.id && a.height === b.height && fa.col === fb.col && fa.row === fb.row && fa.cols === fb.cols && fa.rows === fb.rows && ia.length === ib.length && ia.every((id, i) => id === ib[i]);
}

/**
 * The ids of the straight run down the footprint's middle along its length, or
 * `null` when none fits. The longer side is tried first, then the other; a side
 * fits only when the footprint is an odd number of squares across it and every
 * square of the middle line holds exactly one straight piece lying that way.
 */
export function retunnel(layout: Layout, footprint: CellRect): readonly string[] | null {
  const byCell = new Map<string, TrackPiece[]>();
  for (const piece of layout.pieces) {
    const key = cellKey(piece.col, piece.row);
    const here = byCell.get(key);
    if (here) here.push(piece);
    else byCell.set(key, [piece]);
  }
  const run = (cells: Cell[], rotationParity: 0 | 1): string[] | null => {
    const ids: string[] = [];
    for (const cell of cells) {
      const here = byCell.get(cellKey(cell.col, cell.row));
      const piece = here?.length === 1 ? here[0] : undefined;
      if (!piece || piece.kind !== 'straight' || piece.rotation % 2 !== rotationParity) return null;
      ids.push(piece.id);
    }
    return ids;
  };
  const down = (): string[] | null => {
    if (footprint.cols % 2 === 0) return null;
    const mid = footprint.col + (footprint.cols - 1) / 2;
    return run(Array.from({ length: footprint.rows }, (_, i) => ({ col: mid, row: footprint.row + i })), 1);
  };
  const across = (): string[] | null => {
    if (footprint.rows % 2 === 0) return null;
    const mid = footprint.row + (footprint.rows - 1) / 2;
    return run(Array.from({ length: footprint.cols }, (_, i) => ({ col: footprint.col + i, row: mid })), 0);
  };
  const order = footprintAxis(footprint) === 'ns' ? [down, across] : [across, down];
  for (const attempt of order) {
    const ids = attempt();
    if (ids) return ids;
  }
  return null;
}

/**
 * The layout with its hill on `footprint` and the tunnel derived again. The
 * same object when there is no hill or the footprint is unchanged. When no run
 * fits the old list is kept on purpose, so the checker explains what is wrong
 * and the mound still draws.
 */
export function shapeHill(layout: Layout, footprint: CellRect): Layout {
  const hill = layout.hill;
  if (!hill) return layout;
  const now = hill.footprint;
  if (now.col === footprint.col && now.row === footprint.row && now.cols === footprint.cols && now.rows === footprint.rows) return layout;
  return { ...layout, hill: { ...hill, footprint, tunnel: { pieceIds: retunnel(layout, footprint) ?? hill.tunnel.pieceIds } } };
}

/** A height rounded to a tenth and held within the range the checker allows; never refused. */
export function clampHillHeight(height: number): number {
  if (!Number.isFinite(height)) return MIN_HILL_HEIGHT;
  return clamp(Math.round(height * 10) / 10, MIN_HILL_HEIGHT, MAX_HILL_HEIGHT);
}

/** The layout with the hill at `height` (clamped); the same object without a hill or when nothing changes. */
export function setHillHeight(layout: Layout, height: number): Layout {
  const hill = layout.hill;
  if (!hill) return layout;
  const next = clampHillHeight(height);
  return next === hill.height ? layout : { ...layout, hill: { ...hill, height: next } };
}
