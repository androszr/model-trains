/**
 * The editor's rule for how big a bare table may be: 8 × 6 up to 80 × 48 squares, one square a
 * step. This is the editor's range only; the checker's `board-size` rule still accepts any
 * positive whole size, so a saved or hand-written layout of any size loads and draws.
 */
import type { Layout } from '../track/types';

export type BoardSize = Layout['board'];
export type BoardAxis = 'cols' | 'rows';

export const MIN_BOARD_SIZE: BoardSize = { cols: 8, rows: 6 };
export const MAX_BOARD_SIZE: BoardSize = { cols: 80, rows: 48 };

const hold = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, Math.round(value)));

/** Each axis rounded to a whole square and held inside the range; always a fresh object. */
export function clampBoardSize(size: BoardSize): BoardSize {
  return {
    cols: hold(size.cols, MIN_BOARD_SIZE.cols, MAX_BOARD_SIZE.cols),
    rows: hold(size.rows, MIN_BOARD_SIZE.rows, MAX_BOARD_SIZE.rows),
  };
}

export function sameBoardSize(a: BoardSize, b: BoardSize): boolean {
  return a.cols === b.cols && a.rows === b.rows;
}

/** Whole numbers on both axes, inside the range. */
export function isAllowedBoardSize(size: BoardSize): boolean {
  return (
    Number.isInteger(size.cols) &&
    Number.isInteger(size.rows) &&
    size.cols >= MIN_BOARD_SIZE.cols &&
    size.cols <= MAX_BOARD_SIZE.cols &&
    size.rows >= MIN_BOARD_SIZE.rows &&
    size.rows <= MAX_BOARD_SIZE.rows
  );
}

/** One square along one axis, stopping at the limits. At a limit the very same object comes back. */
export function stepBoardSize(size: BoardSize, axis: BoardAxis, delta: -1 | 1): BoardSize {
  const next = clampBoardSize({ ...size, [axis]: size[axis] + delta });
  return sameBoardSize(next, size) ? size : next;
}
