import { LAYOUT_VERSION } from './constants';
import type { Layout, TrackPiece } from './types';

/** A layout on a `cols` × `rows` board, for tests. */
export function makeLayout(
  pieces: TrackPiece[],
  cols = 4,
  rows = 4,
  scenery: Layout['scenery'] = [],
  structures?: Layout['structures'],
): Layout {
  const layout: Layout = { version: LAYOUT_VERSION, name: 'test', board: { cols, rows }, pieces, scenery };
  // The key is left out when not given, so the fixture still builds a layout without it.
  if (structures !== undefined) layout.structures = structures;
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
