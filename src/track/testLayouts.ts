import { LAYOUT_VERSION } from './constants';
import { withEndLevels } from './grade';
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

/**
 * A straight line with no loop on a 12 × 4 board: ten straights `l-0` … `l-9`
 * (rotation 0) along row 1, a station `st-open` on `l-3` … `l-6` with its
 * platform to the south, and a road straight `r-x` over `l-8` making one level
 * crossing. It has no loop: the checker accepts it as an open line.
 */
export function openLine(): Layout {
  const pieces: TrackPiece[] = Array.from({ length: 10 }, (_, i) => ({ id: `l-${i}`, kind: 'straight' as const, col: i, row: 1, rotation: 0 as const }));
  const station = { id: 'st-open', kind: 'station' as const, name: 'Open', pieceIds: ['l-3', 'l-4', 'l-5', 'l-6'], side: 'S' as const };
  const road: RoadPiece[] = [{ id: 'r-x', kind: 'straight', col: 8, row: 1, rotation: 1 }];
  return makeLayout(pieces, 12, 4, [], [station], road);
}

/**
 * The pieces of a Y on a 10 × 5 board: a stem of four straights `y-s-0` … `y-s-3`
 * (row 2, its west end at the board's edge), a `turnout-right` `y-t` at (4, 2), a through line
 * `y-m-5` … `y-m-8` ending at a dead end facing (9, 2), and a branch off its south port: a curve `y-b-c`
 * at (4, 3) then `y-b-5` … `y-b-7` ending at a dead end facing (8, 3).
 */
export function yJunction(): TrackPiece[] {
  const along = (prefix: string, cols: number[], row: number): TrackPiece[] =>
    cols.map((col): TrackPiece => ({ id: `${prefix}-${col}`, kind: 'straight', col, row, rotation: 0 }));
  return [
    ...along('y-s', [0, 1, 2, 3], 2),
    { id: 'y-t', kind: 'turnout-right', col: 4, row: 2, rotation: 0 },
    ...along('y-m', [5, 6, 7, 8], 2),
    { id: 'y-b-c', kind: 'curve', col: 4, row: 3, rotation: 0 },
    ...along('y-b', [5, 6, 7], 3),
  ];
}

/** `yJunction()` as a layout, with a station `st-y` on the stem (platform to the north). */
export function yJunctionLayout(): Layout {
  const station = { id: 'st-y', kind: 'station' as const, name: 'Why', pieceIds: ['y-s-0', 'y-s-1', 'y-s-2', 'y-s-3'], side: 'N' as const };
  return makeLayout(yJunction(), 10, 5, [], [station]);
}

/**
 * Two ovals joined by points on a 10 × 5 board: `oval(0, 0, 3, 'a')` with a `turnout-right` `a-t` at (3, 1)
 * and `oval(5, 3, 3, 'b')` with a `turnout-left` `b-t` at (6, 3), their branches linked by curve `x-c-1`,
 * straights `x-1`, `x-2` and curve `x-c-2`.
 */
export function twoLoops(): TrackPiece[] {
  const a = oval(0, 0, 3, 'a').map((p): TrackPiece => (p.id === 'a-bottom-3' ? { id: 'a-t', kind: 'turnout-right', col: 3, row: 1, rotation: 0 } : p));
  const b = oval(5, 3, 3, 'b').map((p): TrackPiece => (p.id === 'b-top-6' ? { id: 'b-t', kind: 'turnout-left', col: 6, row: 3, rotation: 0 } : p));
  return [
    ...a,
    ...b,
    { id: 'x-c-1', kind: 'curve', col: 3, row: 2, rotation: 0 },
    { id: 'x-1', kind: 'straight', col: 4, row: 2, rotation: 0 },
    { id: 'x-2', kind: 'straight', col: 5, row: 2, rotation: 0 },
    { id: 'x-c-2', kind: 'curve', col: 6, row: 2, rotation: 2 },
  ];
}

/**
 * A line that ends in a loose end at both ends, on a 20 × 4 board: eighteen
 * straights `tl-0` … `tl-17` (rotation 0) along row 1, columns 1 to 18, with a
 * station at each end and one in the middle (`st-west` on `tl-0..3`, `st-mid`
 * on `tl-7..10`, `st-east` on `tl-14..17`, all platforms to the south). Its
 * loose ends are `tl-0` west and `tl-17` east.
 */
export function terminusLine(): Layout {
  const pieces: TrackPiece[] = Array.from({ length: 18 }, (_, i) => ({ id: `tl-${i}`, kind: 'straight' as const, col: i + 1, row: 1, rotation: 0 as const }));
  const run = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `tl-${from + i}`);
  const structures = [
    { id: 'st-west', kind: 'station' as const, name: 'West', pieceIds: run(0, 3), side: 'S' as const },
    { id: 'st-mid', kind: 'station' as const, name: 'Mid', pieceIds: run(7, 10), side: 'S' as const },
    { id: 'st-east', kind: 'station' as const, name: 'East', pieceIds: run(14, 17), side: 'S' as const },
  ];
  return makeLayout(pieces, 20, 4, [], structures);
}

/**
 * A line with a dead-end siding off a set of points, on a 14 × 6 board:
 * straights `ys-0` … `ys-3` (row 1, columns 1 to 4), a `turnout-right` `ys-t`
 * at (5, 1) (toe west, through east, branch south), straights `ys-5` … `ys-11`
 * (row 1, columns 6 to 12) and a siding `ys-s-1` … `ys-s-3` (rotation 1) down
 * column 5, rows 2 to 4. Its loose ends are `ys-0` west, `ys-11` east and
 * `ys-s-3` south.
 */
export function ySiding(): Layout {
  const along = (ids: number[], first: number): TrackPiece[] =>
    ids.map((id, i): TrackPiece => ({ id: `ys-${id}`, kind: 'straight', col: first + i, row: 1, rotation: 0 }));
  const pieces: TrackPiece[] = [
    ...along([0, 1, 2, 3], 1),
    { id: 'ys-t', kind: 'turnout-right', col: 5, row: 1, rotation: 0 },
    ...along([5, 6, 7, 8, 9, 10, 11], 6),
    ...[1, 2, 3].map((n): TrackPiece => ({ id: `ys-s-${n}`, kind: 'straight', col: 5, row: n + 1, rotation: 1 })),
  ];
  return makeLayout(pieces, 14, 6);
}

/**
 * A 29 × 3 board with straights `gl-0` … `gl-26` along row 1 (columns 1 to 27, rotation 0): `gl-10` … `gl-17` climb a
 * step each (0 to 8), `gl-18` … `gl-25` fall a step each (8 to 0), the rest are flat. Both loose ends, west of `gl-0`
 * and east of `gl-26`, are at ground level: the layout for a train descending to a buffer stop.
 */
export function gradeLine(): Layout {
  const pieces: TrackPiece[] = Array.from({ length: 27 }, (_, i): TrackPiece => {
    const piece: TrackPiece = { id: `gl-${i}`, kind: 'straight', col: i + 1, row: 1, rotation: 0 };
    if (i >= 10 && i <= 17) return withEndLevels(piece, i - 10, i - 9);
    if (i >= 18 && i <= 25) return withEndLevels(piece, 8 - (i - 18), 8 - (i - 17));
    return piece;
  });
  return makeLayout(pieces, 29, 3);
}

/**
 * `oval(0, 0, 6)` with its six top-row straights `o-top-1` … `o-top-6` given end heights, west to east, 0 to 1, 1 to 2,
 * 2 to 2, 2 to 2, 2 to 1, 1 to 0. Travel runs anticlockwise, so a train runs them from their second port to their
 * first: the reversed case.
 */
export function gradeOval(): Layout {
  const ends: Record<string, [number, number]> = {
    'o-top-1': [0, 1],
    'o-top-2': [1, 2],
    'o-top-3': [2, 2],
    'o-top-4': [2, 2],
    'o-top-5': [2, 1],
    'o-top-6': [1, 0],
  };
  const pieces = oval(0, 0, 6).map((piece) => {
    const e = ends[piece.id];
    return e ? withEndLevels(piece, e[0], e[1]) : piece;
  });
  return makeLayout(pieces, 8, 3);
}

/** `ySiding()` with `ys-6` … `ys-10` over a hump: 0 to 1, 1 to 2, 2 to 2, 2 to 1, 1 to 0; `ys-11` is flat to its dead end. */
export function gradedSiding(): Layout {
  const ends: Record<string, [number, number]> = {
    'ys-6': [0, 1],
    'ys-7': [1, 2],
    'ys-8': [2, 2],
    'ys-9': [2, 1],
    'ys-10': [1, 0],
  };
  const base = ySiding();
  return {
    ...base,
    pieces: base.pieces.map((piece) => {
      const e = ends[piece.id];
      return e ? withEndLevels(piece, e[0], e[1]) : piece;
    }),
  };
}

/**
 * A 12 × 8 board: `oval(0, 0, 2)` of track so the layout starts, and below it on row 4 a road of ten straights `rh-0` …
 * `rh-9` (columns 1 to 10, rotation 0, loose at both ends) whose `rh-3` … `rh-6` stand over a hump, west to east:
 * 0 to 1, 1 to 1, 1 to 1, 1 to 0.
 */
export function roadHumpLayout(): Layout {
  const ends: Record<string, [number, number]> = { 'rh-3': [0, 1], 'rh-4': [1, 1], 'rh-5': [1, 1], 'rh-6': [1, 0] };
  const road: RoadPiece[] = Array.from({ length: 10 }, (_, i): RoadPiece => {
    const piece: RoadPiece = { id: `rh-${i}`, kind: 'straight', col: i + 1, row: 4, rotation: 0 };
    const e = ends[piece.id];
    return e ? withEndLevels(piece, e[0], e[1]) : piece;
  });
  return makeLayout(oval(0, 0, 2), 12, 8, [], undefined, road);
}

/**
 * A 23 × 23 board holding a figure-of-eight, one closed loop of 88 pieces that crosses itself at (11, 11) on a bridge.
 * The lower line `b8-low-1` … `b8-low-21` runs west to east along row 11 on the ground and comes first in the list, so
 * the train starts on flat ground. The upper line `b8-up-1` … `b8-up-21` runs north to south down column 11: it climbs a
 * step a square (0 to 10) over rows 1 to 10, is level at 10 over the lower line on row 11 (the deck `b8-up-11`) and falls
 * a step a square over rows 12 to 21. Six curves and four flat runs round the edges join them up.
 */
export function bridgeEight(): Layout {
  const low: TrackPiece[] = Array.from({ length: 21 }, (_, i): TrackPiece => ({ id: `b8-low-${i + 1}`, kind: 'straight', col: i + 1, row: 11, rotation: 0 }));
  const up: TrackPiece[] = Array.from({ length: 21 }, (_, i): TrackPiece => {
    const row = i + 1;
    const piece: TrackPiece = { id: `b8-up-${row}`, kind: 'straight', col: 11, row, rotation: 1 };
    if (row <= 10) return withEndLevels(piece, row - 1, row);
    if (row === 11) return withEndLevels(piece, 10, 10);
    return withEndLevels(piece, 22 - row, 21 - row);
  });
  const curve = (id: string, col: number, row: number, rotation: 0 | 1 | 2 | 3): TrackPiece => ({ id, kind: 'curve', col, row, rotation });
  const run = (prefix: string, count: number, at: (i: number) => { col: number; row: number }, rotation: 0 | 1): TrackPiece[] =>
    Array.from({ length: count }, (_, i): TrackPiece => ({ id: `${prefix}-${i + 1}`, kind: 'straight', ...at(i), rotation }));
  const pieces: TrackPiece[] = [
    ...low,
    ...up,
    curve('b8-c-w', 0, 11, 0),
    curve('b8-c-nw', 0, 0, 1),
    curve('b8-c-n', 11, 0, 2),
    curve('b8-c-s', 11, 22, 0),
    curve('b8-c-se', 22, 22, 3),
    curve('b8-c-e', 22, 11, 2),
    ...run('b8-west', 10, (i) => ({ col: 0, row: i + 1 }), 1),
    ...run('b8-north', 10, (i) => ({ col: i + 1, row: 0 }), 0),
    ...run('b8-south', 10, (i) => ({ col: i + 12, row: 22 }), 0),
    ...run('b8-east', 10, (i) => ({ col: 22, row: i + 12 }), 1),
  ];
  return makeLayout(pieces, 23, 23);
}

/**
 * A 15 × 6 board: `oval(0, 0, 13)` of track on rows 0 and 1 and a road of six straights `ro-0` … `ro-5` down column 7.
 * The top straights climb a step a square from `o-top-2` (0 to 1) to `o-top-6` (4 to 5), `o-top-7` is the level deck at 5
 * over `ro-0` at (7, 0), and `o-top-8` … `o-top-12` fall back to the ground; the bottom row stays flat, so (7, 1) is a
 * level crossing and (7, 0) a bridge.
 */
export function trackOverRoad(): Layout {
  const pieces = oval(0, 0, 13).map((piece): TrackPiece => {
    const match = /^o-top-(\d+)$/.exec(piece.id);
    if (!match) return piece;
    const col = Number(match[1]);
    if (col >= 2 && col <= 6) return withEndLevels(piece, col - 2, col - 1);
    if (col === 7) return withEndLevels(piece, 5, 5);
    if (col >= 8 && col <= 12) return withEndLevels(piece, 13 - col, 12 - col);
    return piece;
  });
  const road: RoadPiece[] = Array.from({ length: 6 }, (_, i): RoadPiece => ({ id: `ro-${i}`, kind: 'straight', col: 7, row: i, rotation: 1 }));
  return makeLayout(pieces, 15, 6, [], undefined, road);
}

/**
 * A 23 × 22 board: `oval(1, 10, 19, 'rt')` of track on rows 10 and 11 and a road of 22 straights `rot-0` … `rot-21` down
 * column 11, loose at both ends on the ground. The road climbs a step a square over rows 0 to 9, is level at 10 on
 * rows 10 and 11 (the two decks `rot-10` and `rot-11`, over `rt-top-11` and `rt-bottom-11`) and falls a step a square
 * over rows 12 to 21: a road bridge over the line.
 */
export function roadOverTrack(): Layout {
  const road: RoadPiece[] = Array.from({ length: 22 }, (_, row): RoadPiece => {
    const piece: RoadPiece = { id: `rot-${row}`, kind: 'straight', col: 11, row, rotation: 1 };
    if (row <= 9) return withEndLevels(piece, row, row + 1);
    if (row <= 11) return withEndLevels(piece, 10, 10);
    return withEndLevels(piece, 22 - row, 21 - row);
  });
  return makeLayout(oval(1, 10, 19, 'rt'), 23, 22, [], undefined, road);
}

/**
 * A 13 × 16 board: `oval(0, 14, 11)` of track so the layout starts, and a road figure-of-eight of 48 pieces, one closed
 * ring crossing itself at (6, 6). The lower road `rr-low-1` … `rr-low-11` runs west to east along row 6 on the ground
 * and comes first in the list. The upper road `rr-up-1` … `rr-up-11` runs north to south down column 6: it climbs a step
 * a square over rows 1 to 5, is level at 5 on row 6 (the deck `rr-up-6`) and falls a step a square over rows 7 to 11.
 * Six curves and four flat runs round the edges join them up.
 */
export function roadOverRoad(): Layout {
  const low: RoadPiece[] = Array.from({ length: 11 }, (_, i): RoadPiece => ({ id: `rr-low-${i + 1}`, kind: 'straight', col: i + 1, row: 6, rotation: 0 }));
  const up: RoadPiece[] = Array.from({ length: 11 }, (_, i): RoadPiece => {
    const row = i + 1;
    const piece: RoadPiece = { id: `rr-up-${row}`, kind: 'straight', col: 6, row, rotation: 1 };
    if (row <= 5) return withEndLevels(piece, row - 1, row);
    if (row === 6) return withEndLevels(piece, 5, 5);
    return withEndLevels(piece, 12 - row, 11 - row);
  });
  const curve = (id: string, col: number, row: number, rotation: 0 | 1 | 2 | 3): RoadPiece => ({ id, kind: 'curve', col, row, rotation });
  const run = (prefix: string, count: number, at: (i: number) => { col: number; row: number }, rotation: 0 | 1): RoadPiece[] =>
    Array.from({ length: count }, (_, i): RoadPiece => ({ id: `${prefix}-${i + 1}`, kind: 'straight', ...at(i), rotation }));
  const road: RoadPiece[] = [
    ...low,
    ...up,
    curve('rr-c-w', 0, 6, 0),
    curve('rr-c-nw', 0, 0, 1),
    curve('rr-c-n', 6, 0, 2),
    curve('rr-c-s', 6, 12, 0),
    curve('rr-c-se', 12, 12, 3),
    curve('rr-c-e', 12, 6, 2),
    ...run('rr-west', 5, (i) => ({ col: 0, row: i + 1 }), 1),
    ...run('rr-north', 5, (i) => ({ col: i + 1, row: 0 }), 0),
    ...run('rr-south', 5, (i) => ({ col: i + 7, row: 12 }), 0),
    ...run('rr-east', 5, (i) => ({ col: 12, row: i + 7 }), 1),
  ];
  return makeLayout(oval(0, 14, 11), 13, 16, [], undefined, road);
}

/** `value`, or a thrown error when a test finds nothing there; the lint rules forbid `!`. */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}
