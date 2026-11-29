import { LAYOUT_VERSION } from './constants';
import type { Hill, Layout, RoadPiece, TrackPiece } from './types';

/**
 * A layout on a `cols` × `rows` board, for tests. The `structures` and `road`
 * keys are set only when passed, so a layout without them stays testable.
 */
export function makeLayout(
  pieces: TrackPiece[],
  cols = 4,
  rows = 4,
  scenery: Layout['scenery'] = [],
  structures?: Layout['structures'],
  road?: RoadPiece[],
): Layout {
  const layout: Layout = { version: LAYOUT_VERSION, name: 'test', board: { cols, rows }, pieces, scenery };
  // Each optional key is left out when not given, so the fixture still builds a layout without it.
  if (structures !== undefined) layout.structures = structures;
  if (road !== undefined) layout.road = road;
  return layout;
}

/** The smallest closed loop: four curves in a 2 × 2 block whose top-left is (col, row). */
export function circle(col: number, row: number, prefix = 'c'): (TrackPiece & RoadPiece)[] {
  return [
    { id: `${prefix}-nw`, kind: 'curve', col, row, rotation: 1 },
    { id: `${prefix}-ne`, kind: 'curve', col: col + 1, row, rotation: 2 },
    { id: `${prefix}-se`, kind: 'curve', col: col + 1, row: row + 1, rotation: 3 },
    { id: `${prefix}-sw`, kind: 'curve', col, row: row + 1, rotation: 0 },
  ];
}

/**
 * A rounded rectangle `straights + 2` cells wide and 2 deep whose top-left is
 * (col, row): `straights` straights (rotation 0) along the top and bottom rows
 * and a curve in each corner. Its loop is `2 · straights + π` long. Travel
 * runs anticlockwise from above, so the top straights are entered through
 * their second port — the reversed case a path must handle.
 */
export function oval(col: number, row: number, straights = 1, prefix = 'o'): TrackPiece[] {
  const run = (r: number, side: string): TrackPiece[] =>
    Array.from({ length: straights }, (_, i) => ({
      id: `${prefix}-${side}-${col + 1 + i}`,
      kind: 'straight' as const,
      col: col + 1 + i,
      row: r,
      rotation: 0 as const,
    }));
  const east = col + straights + 1;
  return [
    { id: `${prefix}-nw`, kind: 'curve', col, row, rotation: 1 },
    ...run(row, 'top'),
    { id: `${prefix}-ne`, kind: 'curve', col: east, row, rotation: 2 },
    { id: `${prefix}-se`, kind: 'curve', col: east, row: row + 1, rotation: 3 },
    ...run(row + 1, 'bottom'),
    { id: `${prefix}-sw`, kind: 'curve', col, row: row + 1, rotation: 0 },
  ];
}

/**
 * A closed loop on a 6 × 11 board whose west side is four north–south
 * straights `w-5` … `w-8` in column 1, rows 5..8 — the same stretch as the
 * sample layout's tunnel — with nothing else in columns 0..2 of those rows.
 */
export function westLoop(): TrackPiece[] {
  const rows = [5, 6, 7, 8];
  return [
    { id: 'nw', kind: 'curve', col: 1, row: 4, rotation: 1 },
    { id: 'n-2', kind: 'straight', col: 2, row: 4, rotation: 0 },
    { id: 'n-3', kind: 'straight', col: 3, row: 4, rotation: 0 },
    { id: 'ne', kind: 'curve', col: 4, row: 4, rotation: 2 },
    ...rows.map((row): TrackPiece => ({ id: `e-${row}`, kind: 'straight', col: 4, row, rotation: 1 })),
    { id: 'se', kind: 'curve', col: 4, row: 9, rotation: 3 },
    { id: 's-3', kind: 'straight', col: 3, row: 9, rotation: 0 },
    { id: 's-2', kind: 'straight', col: 2, row: 9, rotation: 0 },
    { id: 'sw', kind: 'curve', col: 1, row: 9, rotation: 0 },
    ...rows.map((row): TrackPiece => ({ id: `w-${row}`, kind: 'straight', col: 1, row, rotation: 1 })),
  ];
}

/** The ids of `westLoop`'s west side, north to south. */
export const WEST_RUN = ['w-5', 'w-6', 'w-7', 'w-8'];

/** A sound hill over `westLoop`'s west side: three wide, four long, the run down its middle. */
export function westHill(overrides: Partial<Hill> = {}): Hill {
  return { id: 'hill', footprint: { col: 0, row: 5, cols: 3, rows: 4 }, height: 1, tunnel: { pieceIds: WEST_RUN }, ...overrides };
}

/**
 * A closed loop with a passing loop on its east side, top-left cell
 * (col, row), `4` cells wide and `straights + 4` deep (so a 2-straight one
 * fits a 4 × 6 board). Travel is anticlockwise. Main line ids: `pl-nw`,
 * `pl-top-<col>`, `pl-ne`, `pl-t-n` (a `turnout-right`, rotation 1), `pl-e-<row>`
 * (`straights` of them), `pl-t-s` (a `turnout-left`, rotation 3), `pl-se`,
 * `pl-bot-<col>`, `pl-sw`, `pl-w-<row>`. Siding, one column inside the east
 * side: `pl-p-ne`, `pl-p-<row>` (`straights` of them), `pl-p-se`. The main
 * line is `2 · straights + 12` pieces and `2 · straights + 8 + π` long; the siding is not part of it.
 */
export function passingLoop(col = 0, row = 0, straights = 2): TrackPiece[] {
  const east = col + 3;
  const last = row + straights + 3;
  const rowsOf = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const along = (prefix: string, cols: number[], r: number): TrackPiece[] =>
    cols.map((c): TrackPiece => ({ id: `${prefix}-${c}`, kind: 'straight', col: c, row: r, rotation: 0 }));
  const down = (prefix: string, c: number, rows: number[]): TrackPiece[] =>
    rows.map((r): TrackPiece => ({ id: `${prefix}-${r}`, kind: 'straight', col: c, row: r, rotation: 1 }));
  return [
    { id: 'pl-nw', kind: 'curve', col, row, rotation: 1 },
    ...along('pl-top', [col + 1, col + 2], row),
    { id: 'pl-ne', kind: 'curve', col: east, row, rotation: 2 },
    { id: 'pl-t-n', kind: 'turnout-right', col: east, row: row + 1, rotation: 1 },
    ...down('pl-e', east, rowsOf(row + 2, row + 1 + straights)),
    { id: 'pl-t-s', kind: 'turnout-left', col: east, row: row + straights + 2, rotation: 3 },
    { id: 'pl-se', kind: 'curve', col: east, row: last, rotation: 3 },
    ...along('pl-bot', [col + 2, col + 1], last),
    { id: 'pl-sw', kind: 'curve', col, row: last, rotation: 0 },
    ...down('pl-w', col, rowsOf(row + 1, row + straights + 2)),
    { id: 'pl-p-ne', kind: 'curve', col: east - 1, row: row + 1, rotation: 1 },
    ...down('pl-p', east - 1, rowsOf(row + 2, row + 1 + straights)),
    { id: 'pl-p-se', kind: 'curve', col: east - 1, row: row + straights + 2, rotation: 0 },
  ];
}

/**
 * `oval(0, 0, 3)` with a turnout in place of its first bottom straight: a
 * `turnout-right` `j-t` at (1, 1), toe west, through east, whose branch goes
 * south into a two-piece siding `j-s-1`, `j-s-2` that ends at a dead end on
 * the board's edge. Travel on the oval is anticlockwise, so the bottom run
 * reaches `j-t` at its toe from `o-sw`. Fits a 5 × 4 board.
 */
export function junction(): TrackPiece[] {
  const base = oval(0, 0, 3).filter((piece) => piece.id !== 'o-bottom-1');
  return [
    ...base,
    { id: 'j-t', kind: 'turnout-right', col: 1, row: 1, rotation: 0 },
    { id: 'j-s-1', kind: 'straight', col: 1, row: 2, rotation: 1 },
    { id: 'j-s-2', kind: 'straight', col: 1, row: 3, rotation: 1 },
  ];
}

/** `value`, or a thrown error when a test finds nothing there; the lint rules forbid `!`. */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}
