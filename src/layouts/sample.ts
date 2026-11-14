import { LAYOUT_VERSION } from '../track/constants';
import type { Layout, TrackPiece } from '../track/types';

const topAndBottom: TrackPiece[] = [2, 3, 4, 5].flatMap((col): TrackPiece[] => [
  { id: `s-top-${col}`, kind: 'straight', col, row: 1, rotation: 0 },
  { id: `s-bottom-${col}`, kind: 'straight', col, row: 4, rotation: 0 },
]);

const sides: TrackPiece[] = [2, 3].flatMap((row): TrackPiece[] => [
  { id: `s-west-${row}`, kind: 'straight', col: 1, row, rotation: 1 },
  { id: `s-east-${row}`, kind: 'straight', col: 6, row, rotation: 1 },
]);

/** The first map: an 8 × 6 board carrying one 16-piece rounded rectangle. */
export const sampleLayout: Layout = {
  version: LAYOUT_VERSION,
  name: 'Sample oval',
  board: { cols: 8, rows: 6 },
  pieces: [
    { id: 'c-nw', kind: 'curve', col: 1, row: 1, rotation: 1 },
    { id: 'c-ne', kind: 'curve', col: 6, row: 1, rotation: 2 },
    { id: 'c-se', kind: 'curve', col: 6, row: 4, rotation: 3 },
    { id: 'c-sw', kind: 'curve', col: 1, row: 4, rotation: 0 },
    ...topAndBottom,
    ...sides,
  ],
  scenery: [
    { id: 'tree-1', kind: 'tree', col: 0, row: 0 },
    { id: 'tree-2', kind: 'tree', col: 7, row: 2 },
    { id: 'tree-3', kind: 'tree', col: 2, row: 2 },
    { id: 'tree-4', kind: 'tree', col: 5, row: 3 },
    { id: 'tree-5', kind: 'tree', col: 3, row: 5 },
    { id: 'building-1', kind: 'building', col: 3, row: 2 },
    { id: 'building-2', kind: 'building', col: 4, row: 3 },
    { id: 'building-3', kind: 'building', col: 6, row: 0 },
  ],
};
