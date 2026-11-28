import { LAYOUT_VERSION } from '../track/constants';
import type { Layout, RoadPiece, TrackPiece } from '../track/types';

/** A cell on the board, by column and row. */
export interface Cell {
  col: number;
  row: number;
}

/** The whole numbers from `from` to `to`, both included. */
function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** West–east straights along `row`, one per column, ids `<prefix>-<col>`. */
function straightsAlongRow(row: number, cols: number[], prefix: string): (TrackPiece & RoadPiece)[] {
  return cols.map((col): TrackPiece & RoadPiece => ({ id: `${prefix}-${col}`, kind: 'straight', col, row, rotation: 0 }));
}

/** North–south straights along `col`, one per row, ids `<prefix>-<row>`. */
function straightsAlongCol(col: number, rows: number[], prefix: string): (TrackPiece & RoadPiece)[] {
  return rows.map((row): TrackPiece & RoadPiece => ({ id: `${prefix}-${row}`, kind: 'straight', col, row, rotation: 1 }));
}

/** The same road pieces, each marked as having sidewalks. */
function withSidewalks(pieces: RoadPiece[]): RoadPiece[] {
  return pieces.map((piece): RoadPiece => ({ ...piece, sidewalks: true }));
}

/** Every cell in the rectangle `cols` × `rows`. */
function cells(cols: number[], rows: number[]): Cell[] {
  return cols.flatMap((col) => rows.map((row): Cell => ({ col, row })));
}

/**
 * How far the original 24 × 14 layout is moved into the grown board: the
 * board is 40 × 24, so this leaves eight free columns east and west of it
 * and five free rows north and south — room to grow. Every cell below is
 * written in the original (unshifted) numbering and moved by `shiftCell`,
 * so piece ids such as `s-north-8` and tree ids such as `tree-at-3-3` keep
 * naming their place in the original layout, and each tree keeps its look.
 */
export const LAYOUT_OFFSET: Readonly<Cell> = { col: 8, row: 5 };

/** The grown board. */
const BOARD = { cols: 40, rows: 24 } as const;

/** `cell` moved by `LAYOUT_OFFSET`, every other field unchanged. */
function shiftCell<T extends Cell>(cell: T): T {
  return { ...cell, col: cell.col + LAYOUT_OFFSET.col, row: cell.row + LAYOUT_OFFSET.row };
}

/** A stretch of the loop set aside for a later card, and the cells kept clear of scenery for it. */
export interface ReservedZone {
  pieceIds: readonly string[];
  clearCells: readonly Cell[];
}

/**
 * Stretches of `sampleLayout` reserved for the follow-up cards — "Add a
 * railway station" (`station`), "Add a tunnel through a hill" (`tunnel`),
 * "Add a level crossing with cars driving across" and "Add a road and more
 * trees" (`crossing`). Kept beside the layout, not inside it, so the stored
 * `Layout` shape does not grow. No scenery stands on a `clearCells` cell.
 */
export const reservedZones: Readonly<Record<'station' | 'tunnel' | 'crossing', ReservedZone>> = {
  station: {
    // 's-north-8' … 's-north-15': the platform runs south of them, a strip is kept north.
    pieceIds: straightsAlongRow(1, range(8, 15), 's-north').map((p) => p.id),
    clearCells: [...cells(range(8, 15), [0]), ...cells(range(8, 15), [2])].map(shiftCell),
  },
  tunnel: {
    // 's-west-5' … 's-west-8': the hill's footprint straddles them; the
    // track's own cells (col 1) are not scenery cells, so they are left out.
    pieceIds: straightsAlongCol(1, range(5, 8), 's-west').map((p) => p.id),
    clearCells: cells(range(0, 2), range(4, 9))
      .filter((c) => c.col !== 1)
      .map(shiftCell),
  },
  crossing: {
    // 's-southeast-17' runs west–east, so a north–south road crosses it at right angles.
    pieceIds: ['s-southeast-17'],
    clearCells: cells([17], range(3, 13))
      .filter((c) => c.row !== 8)
      .map(shiftCell),
  },
};

/**
 * The original map, in its own numbering: a 24 × 14 area carrying one
 * 64-piece bent loop — round the edge with a one-cell margin, and a dog-leg in its south side that leaves an open
 * bay of grass in the south-east (cols 13..21, rows 9..13). A twelve-piece
 * road runs from a village street inside the loop, over the track at the
 * reserved crossing, and on south to what is now the board's south edge
 * (row 18 here, row 23 once shifted). A hill with a tunnel stands over the
 * west side's reserved stretch. The east run's two end straights are
 * turnouts, and a six-piece siding (the passing loop) runs one column inside
 * it; the turnouts are fixed, so the train keeps to the main loop.
 * `sampleLayout` is this, moved by `LAYOUT_OFFSET` onto the grown board.
 */
const originalLayout: Layout = {
  version: LAYOUT_VERSION,
  name: 'Bent loop',
  board: { ...BOARD },
  pieces: [
    { id: 'c-nw', kind: 'curve', col: 1, row: 1, rotation: 1 },
    ...straightsAlongRow(1, range(2, 21), 's-north'),
    { id: 'c-ne', kind: 'curve', col: 22, row: 1, rotation: 2 },
    // The east run: a turnout at each end, with the passing loop's siding in column 21 beside it.
    { id: 't-east-n', kind: 'turnout-right', col: 22, row: 2, rotation: 1 },
    ...straightsAlongCol(22, range(3, 6), 's-east'),
    { id: 't-east-s', kind: 'turnout-left', col: 22, row: 7, rotation: 3 },
    { id: 'c-se', kind: 'curve', col: 22, row: 8, rotation: 3 },
    ...straightsAlongRow(8, range(13, 21), 's-southeast'),
    // The dog-leg's north bend turns the other way from every other corner.
    { id: 'c-jog-n', kind: 'curve', col: 12, row: 8, rotation: 1 },
    ...straightsAlongCol(12, range(9, 11), 's-jog'),
    { id: 'c-jog-s', kind: 'curve', col: 12, row: 12, rotation: 3 },
    ...straightsAlongRow(12, range(2, 11), 's-southwest'),
    { id: 'c-sw', kind: 'curve', col: 1, row: 12, rotation: 0 },
    ...straightsAlongCol(1, range(2, 11), 's-west'),
    // The passing loop: a siding off each east turnout, one column inside the main line.
    { id: 'p-loop-ne', kind: 'curve', col: 21, row: 2, rotation: 1 },
    ...straightsAlongCol(21, range(3, 6), 'p-loop'),
    { id: 'p-loop-se', kind: 'curve', col: 21, row: 7, rotation: 0 },
  ],
  scenery: [
    { id: 'tree-1', kind: 'tree', col: 0, row: 0 },
    { id: 'tree-2', kind: 'tree', col: 23, row: 6 },
    { id: 'tree-3', kind: 'tree', col: 4, row: 4 },
    { id: 'tree-4', kind: 'tree', col: 19, row: 10 },
    { id: 'tree-5', kind: 'tree', col: 6, row: 13 },
    { id: 'building-1', kind: 'building', col: 5, row: 9 },
    { id: 'building-2', kind: 'building', col: 20, row: 4 },
    { id: 'building-3', kind: 'building', col: 14, row: 11 },
    // The village street: one house north of it, one south.
    { id: 'building-4', kind: 'building', col: 18, row: 3 },
    { id: 'building-5', kind: 'building', col: 19, row: 5 },
    // New trees are named by their cell; the id also picks each tree's shape,
    // size and offset (see `src/render/scenery.ts`).
    // The north-west wood, around tree-3, inside the loop.
    { id: 'tree-at-3-3', kind: 'tree', col: 3, row: 3 },
    { id: 'tree-at-4-3', kind: 'tree', col: 4, row: 3 },
    { id: 'tree-at-5-3', kind: 'tree', col: 5, row: 3 },
    { id: 'tree-at-3-4', kind: 'tree', col: 3, row: 4 },
    { id: 'tree-at-5-4', kind: 'tree', col: 5, row: 4 },
    { id: 'tree-at-3-5', kind: 'tree', col: 3, row: 5 },
    { id: 'tree-at-4-5', kind: 'tree', col: 4, row: 5 },
    { id: 'tree-at-5-5', kind: 'tree', col: 5, row: 5 },
    // The south-east wood, east of the road beside tree-4.
    { id: 'tree-at-19-11', kind: 'tree', col: 19, row: 11 },
    { id: 'tree-at-20-11', kind: 'tree', col: 20, row: 11 },
    { id: 'tree-at-21-11', kind: 'tree', col: 21, row: 11 },
    { id: 'tree-at-19-12', kind: 'tree', col: 19, row: 12 },
    { id: 'tree-at-20-12', kind: 'tree', col: 20, row: 12 },
    { id: 'tree-at-21-12', kind: 'tree', col: 21, row: 12 },
    { id: 'tree-at-20-13', kind: 'tree', col: 20, row: 13 },
    { id: 'tree-at-21-13', kind: 'tree', col: 21, row: 13 },
    // Single trees round the margins and in the open grass.
    { id: 'tree-at-3-0', kind: 'tree', col: 3, row: 0 },
    { id: 'tree-at-18-0', kind: 'tree', col: 18, row: 0 },
    { id: 'tree-at-21-0', kind: 'tree', col: 21, row: 0 },
    { id: 'tree-at-23-0', kind: 'tree', col: 23, row: 0 },
    { id: 'tree-at-23-10', kind: 'tree', col: 23, row: 10 },
    { id: 'tree-at-23-13', kind: 'tree', col: 23, row: 13 },
    { id: 'tree-at-0-12', kind: 'tree', col: 0, row: 12 },
    { id: 'tree-at-2-13', kind: 'tree', col: 2, row: 13 },
    { id: 'tree-at-10-13', kind: 'tree', col: 10, row: 13 },
    { id: 'tree-at-9-9', kind: 'tree', col: 9, row: 9 },
    { id: 'tree-at-8-11', kind: 'tree', col: 8, row: 11 },
    { id: 'tree-at-15-6', kind: 'tree', col: 15, row: 6 },
    { id: 'tree-at-10-5', kind: 'tree', col: 10, row: 5 },
    { id: 'tree-at-7-7', kind: 'tree', col: 7, row: 7 },
  ],
  // The station street, then the village street and a long straight south, in
  // driving order from the street's west end (col 8, a dead end on purpose; a
  // car drives in from there). The street runs along the station's front
  // (row 3) with sidewalks, turns the corner at (17, 3) and meets the village
  // street at the T-junction (17, 4); the village street (cols 18-19) is a side
  // road off it. The country road runs on south through the reserved crossing
  // corridor (col 17), over the track at (17, 8) and off the board's south
  // edge, with no sidewalks. 27 pieces.
  road: [
    ...withSidewalks(straightsAlongRow(3, range(8, 16), 'r-street')),
    { id: 'r-street-corner', kind: 'curve', col: 17, row: 3, rotation: 2, sidewalks: true },
    { id: 'r-junction', kind: 'tee', col: 17, row: 4, rotation: 3, sidewalks: true },
    { id: 'r-town-18', kind: 'straight', col: 18, row: 4, rotation: 0, sidewalks: true },
    { id: 'r-town-19', kind: 'straight', col: 19, row: 4, rotation: 0, sidewalks: true },
    ...straightsAlongCol(17, range(5, 18), 'r-south'),
  ],
  // The station stands south of the reserved north straight, inside the loop; its door faces row 3.
  structures: [
    { id: 'station-1', kind: 'station', name: 'Northfield', pieceIds: [...reservedZones.station.pieceIds], side: 'S' },
  ],
  // Four squares long over the reserved west stretch, three wide with the
  // track down its middle; the tunnel is the reserved pieces, one value.
  hill: {
    id: 'west-hill',
    footprint: { col: 0, row: 5, cols: 3, rows: 4 },
    height: 1,
    tunnel: { pieceIds: reservedZones.tunnel.pieceIds },
  },
};

/**
 * The map: a 40 × 24 board with the original bent loop, its village, road,
 * station and hill in the middle, and open grass all round it to build on.
 */
export const sampleLayout: Layout = {
  ...originalLayout,
  pieces: originalLayout.pieces.map(shiftCell),
  scenery: originalLayout.scenery.map(shiftCell),
  road: (originalLayout.road ?? []).map(shiftCell),
  ...(originalLayout.hill ? { hill: { ...originalLayout.hill, footprint: shiftCell(originalLayout.hill.footprint) } } : {}),
};

/**
 * The passing loop on the east side: its two turnouts (south then north, the
 * order a train travelling the loop meets them) and the siding's piece ids in
 * the same order. Beside `reservedZones`, not in the layout, for tests and
 * the card that switches the turnouts.
 */
export const passingLoop: Readonly<{ turnoutIds: readonly string[]; sidingIds: readonly string[] }> = {
  turnoutIds: ['t-east-s', 't-east-n'],
  sidingIds: ['p-loop-se', ...straightsAlongCol(21, range(3, 6), 'p-loop').reverse().map((p) => p.id), 'p-loop-ne'],
};
