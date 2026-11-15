import { LAYOUT_VERSION } from './constants';
import type { Layout, RoadPiece, TrackPiece } from './types';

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
export function circle(col: number, row: number, prefix = 'c'): TrackPiece[] {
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
