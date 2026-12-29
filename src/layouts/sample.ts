import { LAYOUT_VERSION } from '../track/constants';
import { withEndLevels } from '../track/grade';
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
export const reservedZones: Readonly<Record<'station' | 'tunnel' | 'crossing' | 'stationEast' | 'stationSouth' | 'yard', ReservedZone>> = {
  station: {
    // 's-north-8' … 's-north-15': the platform runs south of them, a strip is kept north.
    pieceIds: straightsAlongRow(1, range(8, 15), 's-north').map((p) => p.id),
    clearCells: [...cells(range(8, 15), [0]), ...cells(range(8, 15), [2])].map(shiftCell),
  },
  tunnel: {
    // 's-west-5' … 's-west-8': the hill's footprint straddles them; the
    // track's own cells (col 1) are not scenery cells, so they are left out. The
    // row south of the footprint is not kept: the west link now runs along it.
    pieceIds: straightsAlongCol(1, range(5, 8), 's-west').map((p) => p.id),
    clearCells: cells(range(0, 2), range(4, 8))
      .filter((c) => c.col !== 1)
      .map(shiftCell),
  },
  crossing: {
    // 's-southeast-17' runs west–east, so a north–south road crosses it at right angles.
    // 's-north-7' is the station street's second crossing, on its way north to the board edge;
    // Like the first crossing's column, (7, 0) and (7, 2) — the road squares either side of the
    // track, board (15, 5) and (15, 7) — are kept free of scenery.
    pieceIds: ['s-southeast-17', 's-north-7'],
    clearCells: [
      ...cells([17], range(3, 13)).filter((c) => c.row !== 8),
      ...cells([7], [0, 2]),
    ].map(shiftCell),
  },
  // Eastgate and Southmoor are written in board coordinates (no `shiftCell`).
  stationEast: {
    pieceIds: range(28, 35).map((col) => `s-northeast-${col}`),
    clearCells: cells(range(28, 35), [2, 3]),
  },
  stationSouth: {
    pieceIds: range(6, 13).map((col) => `s-south-${col}`),
    clearCells: cells(range(6, 13), [20, 21]),
  },
  // The goods yard: four cells of the west link just past the tunnel, its platform on the north side, row 13; board coordinates.
  yard: {
    pieceIds: range(3, 6).map((col) => `s-west-link-${col}`),
    clearCells: cells(range(3, 6), [12, 13]),
  },
};

/**
 * The station lane, in BOARD numbering like `northStreet` (never shifted): it
 * leaves the tee `r-north-7` westwards on the station's side of the railway,
 * bends south into the north-west wood and ends at a car park whose entrance
 * faces north. The car park is two squares wide: (13,9) with the entrance and
 * (14,9), its annex, on the open grass towards the station (no tree felled);
 * eight bays in one row along the south edge. Off the drive; nothing drives into it yet.
 */
const stationLane: RoadPiece[] = [
  { id: 'r-lane-14', kind: 'straight', col: 14, row: 7, rotation: 0 },
  { id: 'r-lane-corner', kind: 'curve', col: 13, row: 7, rotation: 1 },
  { id: 'r-lane-13', kind: 'straight', col: 13, row: 8, rotation: 1 },
  { id: 'r-car-park', kind: 'car-park', col: 13, row: 9, rotation: 1 },
  { id: 'r-car-park-east', kind: 'car-park-annex', col: 14, row: 9, rotation: 1 },
];

/**
 * The station street's run on to the north edge, in BOARD numbering (it is
 * never passed through `shiftCell`: most of it lies in the margin, which has
 * no original numbering). Driving order from the edge: seven straights down
 * column 15 (rows 0-6, crossing the track's north straight at row 6), the tee at row 7 (stem west, the lane), then
 * the corner at (15, 8) whose E port meets `r-street-8`. The corner and the tee
 * have sidewalks, so the pavement runs from the station street up to the edge
 * of the crossing square at row 6 and stops there, clear of the ballast; the
 * seven straights north of it, the crossing included, and the station lane are
 * plain road.
 */
const northStreet: RoadPiece[] = [
  ...straightsAlongCol(15, range(0, 6), 'r-north'),
  // The junction the station lane leaves by: ports N, S and the stem W. It
  // carries the pavement; its stubs stop where the lane's plain tarmac begins.
  { id: 'r-north-7', kind: 'tee', col: 15, row: 7, rotation: 1, sidewalks: true },
  { id: 'r-north-corner', kind: 'curve', col: 15, row: 8, rotation: 0, sidewalks: true },
];

/**
 * The original block, in its own numbering (24 × 14, moved by `LAYOUT_OFFSET`):
 * the bent loop's north, east, middle and west stretches, the village and its back-street block (with its fences and lamp posts), the
 * station street, the country road down column 17 (cut short at row 13 where
 * it now turns west), the hill and tunnel on the west side and the passing
 * loop. Its pieces were trimmed where the loop now leaves for the two lobes
 * the `extension` block adds, in board coordinates. The east run's two end
 * straights are turnouts, and a six-piece siding runs one column inside it;
 * the player switches them by tapping a turnout, and a train from the
 * single end goes the way it is set (straight ahead until switched).
 */
const originalLayout: Layout = {
  version: LAYOUT_VERSION,
  name: 'Bent loop',
  board: { ...BOARD },
  pieces: [
    { id: 'c-nw', kind: 'curve', col: 1, row: 1, rotation: 1 },
    ...straightsAlongRow(1, range(2, 16), 's-north'),
    { id: 'c-ne', kind: 'curve', col: 22, row: 1, rotation: 1 },
    // The east run: a turnout at each end, with the passing loop's siding in column 21 beside it.
    { id: 't-east-n', kind: 'turnout-right', col: 22, row: 2, rotation: 1 },
    ...straightsAlongCol(22, range(3, 6), 's-east'),
    { id: 't-east-s', kind: 'turnout-left', col: 22, row: 7, rotation: 3 },
    { id: 'c-se', kind: 'curve', col: 22, row: 8, rotation: 3 },
    ...straightsAlongRow(8, range(13, 21), 's-southeast'),
    // The dog-leg's north bend turns the other way from every other corner.
    { id: 'c-jog-n', kind: 'curve', col: 12, row: 8, rotation: 1 },
    ...straightsAlongCol(12, range(9, 16), 's-jog'),
    { id: 'c-jog-s', kind: 'curve', col: 12, row: 17, rotation: 3 },
    ...straightsAlongCol(1, range(2, 8), 's-west'),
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
    // The village: a house south of the village street, one east of the block
    // loop (moved from inside it), and four around the loop's other sides.
    { id: 'building-4', kind: 'building', col: 20, row: 3 },
    { id: 'building-5', kind: 'building', col: 19, row: 5 },
    { id: 'building-10', kind: 'building', col: 17, row: 2 },
    { id: 'building-11', kind: 'building', col: 20, row: 2 },
    { id: 'building-12', kind: 'building', col: 18, row: 1 },
    { id: 'building-13', kind: 'building', col: 19, row: 1 },
    // New trees are named by their cell; the id also picks each tree's shape,
    // size and offset (see `src/render/scenery.ts`).
    // The north-west wood, around tree-3, inside the loop.
    { id: 'tree-at-3-3', kind: 'tree', col: 3, row: 3 },
    { id: 'tree-at-4-3', kind: 'tree', col: 4, row: 3 },
    // Two trees of this wood were felled (cells (5,3) and (5,4)): the station lane and its car park stand there.
    { id: 'tree-at-3-4', kind: 'tree', col: 3, row: 4 },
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
  // The back street's details: a low garden fence on the street side of each block house, along the back of the two north houses, and three lamp posts on the loop's pavements.
  furniture: [
    { id: 'fence-10-e', kind: 'fence', col: 17, row: 2, side: 'E' },
    { id: 'fence-11-w', kind: 'fence', col: 20, row: 2, side: 'W' },
    { id: 'fence-12-s', kind: 'fence', col: 18, row: 1, side: 'S' },
    { id: 'fence-13-s', kind: 'fence', col: 19, row: 1, side: 'S' },
    { id: 'fence-4-w', kind: 'fence', col: 20, row: 3, side: 'W' },
    { id: 'fence-12-n', kind: 'fence', col: 18, row: 1, side: 'N' },
    { id: 'fence-13-n', kind: 'fence', col: 19, row: 1, side: 'N' },
    { id: 'lamp-block-w', kind: 'lamp', col: 18, row: 3, side: 'W' },
    { id: 'lamp-block-e', kind: 'lamp', col: 19, row: 3, side: 'E' },
    { id: 'lamp-town-18', kind: 'lamp', col: 18, row: 4, side: 'S' },
  ],
  // The station street, then the village street and a long straight south, in
  // driving order from the street's west end (col 8, where the north leg in
  // `northStreet` joins it). The street runs along the station's front
  // (row 3) with sidewalks, turns the corner at (17, 3) and meets the village
  // street at the T-junction (17, 4); the village street (cols 18-19) is a side
  // road off it, with two tees and a second block loop north of it. The country road runs on south through the reserved crossing
  // corridor (col 17), over the track at (17, 8) and off the board's south
  // edge, with no sidewalks. 31 pieces.
  road: [
    ...withSidewalks(straightsAlongRow(3, range(8, 16), 'r-street')),
    { id: 'r-street-corner', kind: 'curve', col: 17, row: 3, rotation: 2, sidewalks: true },
    { id: 'r-junction', kind: 'tee', col: 17, row: 4, rotation: 3, sidewalks: true },
    { id: 'r-town-18', kind: 'tee', col: 18, row: 4, rotation: 2, sidewalks: true },
    { id: 'r-town-19', kind: 'tee', col: 19, row: 4, rotation: 2, sidewalks: true },
    // The back street: a closed block loop north of the village street, joined to it by the two tees.
    { id: 'r-block-w', kind: 'straight', col: 18, row: 3, rotation: 1, sidewalks: true },
    { id: 'r-block-e', kind: 'straight', col: 19, row: 3, rotation: 1, sidewalks: true },
    { id: 'r-block-nw', kind: 'curve', col: 18, row: 2, rotation: 1, sidewalks: true },
    { id: 'r-block-ne', kind: 'curve', col: 19, row: 2, rotation: 2, sidewalks: true },
    ...straightsAlongCol(17, range(5, 13), 'r-south'),
    { id: 'r-corner-south', kind: 'curve', col: 17, row: 14, rotation: 3 },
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
 * The gentle hump on the south line east of Southmoor: six straights, rotation 0 (west to east is first port to
 * second), their heights at each end in steps of `LEVEL_HEIGHT` (0.05): up one a square, over a crest of 3 steps
 * (0.15), down one a square. The platform pieces before it stay flat.
 */
const southRiseEnds: Readonly<Record<string, readonly [number, number]>> = {
  's-south-14': [0, 1],
  's-south-15': [1, 2],
  's-south-16': [2, 3],
  's-south-17': [3, 2],
  's-south-18': [2, 1],
  's-south-19': [1, 0],
};

/**
 * The two lobes grown onto the original loop, the road's west leg, two more
 * stations, the goods yard and their scenery. Unlike `originalLayout` this block is written
 * in BOARD coordinates and is never shifted by `LAYOUT_OFFSET`.
 */
const extension: Pick<Layout, 'pieces' | 'scenery' | 'road' | 'structures'> = {
  pieces: [
    // Up into the north-east lobe, along the top, down the east side and back west to `c-ne`.
    { id: 'c-lobe-sw', kind: 'curve', col: 25, row: 6, rotation: 3 },
    ...straightsAlongCol(25, range(2, 5), 's-lobe-w'),
    { id: 'c-lobe-nw', kind: 'curve', col: 25, row: 1, rotation: 1 },
    ...straightsAlongRow(1, range(26, 37), 's-northeast'),
    { id: 'c-lobe-ne', kind: 'curve', col: 38, row: 1, rotation: 2 },
    ...straightsAlongCol(38, range(2, 5), 's-lobe-e'),
    { id: 'c-lobe-se', kind: 'curve', col: 38, row: 6, rotation: 3 },
    ...straightsAlongRow(6, range(31, 37), 's-lobe-s'),
    // The south-west lobe: along the bottom, up the west side, back east to the tunnel.
    ...straightsAlongRow(22, range(3, 19), 's-south').map((piece) => {
      const ends = southRiseEnds[piece.id];
      return ends ? withEndLevels(piece, ends[0], ends[1]) : piece;
    }),
    { id: 'c-south-w', kind: 'curve', col: 2, row: 22, rotation: 0 },
    ...straightsAlongCol(2, range(15, 21), 's-far-west'),
    { id: 'c-west-n', kind: 'curve', col: 2, row: 14, rotation: 1 },
    ...straightsAlongRow(14, range(3, 8), 's-west-link'),
    { id: 'c-west-s', kind: 'curve', col: 9, row: 14, rotation: 3 },
  ],
  scenery: [
    { id: 'building-6', kind: 'building', col: 29, row: 4 },
    { id: 'building-7', kind: 'building', col: 33, row: 4 },
    { id: 'building-8', kind: 'building', col: 11, row: 18 },
    { id: 'building-9', kind: 'building', col: 15, row: 18 },
    { id: 'tree-board-27-4', kind: 'tree', col: 27, row: 4 },
    { id: 'tree-board-36-4', kind: 'tree', col: 36, row: 4 },
    { id: 'tree-board-36-5', kind: 'tree', col: 36, row: 5 },
    { id: 'tree-board-0-3', kind: 'tree', col: 0, row: 3 },
    { id: 'tree-board-1-8', kind: 'tree', col: 1, row: 8 },
    { id: 'tree-board-0-12', kind: 'tree', col: 0, row: 12 },
    { id: 'tree-board-1-16', kind: 'tree', col: 1, row: 16 },
    { id: 'tree-board-0-21', kind: 'tree', col: 0, row: 21 },
    { id: 'tree-board-5-16', kind: 'tree', col: 5, row: 16 },
    { id: 'tree-board-4-20', kind: 'tree', col: 4, row: 20 },
    { id: 'tree-board-17-21', kind: 'tree', col: 17, row: 21 },
    { id: 'tree-board-34-15', kind: 'tree', col: 34, row: 15 },
    { id: 'tree-board-37-20', kind: 'tree', col: 37, row: 20 },
  ],
  // The road's west leg: from the corner at (25, 19) west along row 19 and off the board's west edge, in driving order.
  road: straightsAlongRow(19, range(0, 24), 'r-west').reverse(),
  structures: [
    { id: 'station-2', kind: 'station', name: 'Eastgate', pieceIds: [...reservedZones.stationEast.pieceIds], side: 'S' },
    { id: 'station-3', kind: 'station', name: 'Southmoor', pieceIds: [...reservedZones.stationSouth.pieceIds], side: 'N' },
    { id: 'station-4', kind: 'station', name: 'Goods Yard', pieceIds: [...reservedZones.yard.pieceIds], side: 'N' },
  ],
};

/**
 * The map: a 40 × 24 board with one long loop reaching almost every edge,
 * four stations (Northfield, Eastgate, Southmoor and the Goods Yard), four level crossings,
 * the village, the passing loop and the hill. The original block is shifted
 * by `LAYOUT_OFFSET`; the extension block is already in board coordinates.
 */
export const sampleLayout: Layout = {
  ...originalLayout,
  pieces: [...originalLayout.pieces.map(shiftCell), ...extension.pieces],
  scenery: [...originalLayout.scenery.map(shiftCell), ...(extension.scenery ?? [])],
  furniture: (originalLayout.furniture ?? []).map(shiftCell),
  // The north leg goes first so the drive starts at the north edge.
  road: [...northStreet, ...stationLane, ...(originalLayout.road ?? []).map(shiftCell), ...(extension.road ?? [])],
  structures: [...(originalLayout.structures ?? []), ...(extension.structures ?? [])],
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

/**
 * The goods run: the stations the delivery jobs run between, in job order (job
 * 0 starts at the first). Kept beside the layout, like `passingLoop`, so the
 * stored `Layout` shape does not grow; the yard is also the one station the
 * passenger timetable leaves out.
 */
export const goodsRun: Readonly<{ stopIds: readonly string[]; yardId: string }> = {
  stopIds: ['station-1', 'station-4', 'station-2'],
  yardId: 'station-4',
};

/**
 * The hump on the south line east of Southmoor, west to east, for the tests: the six straights whose end heights
 * `southRiseEnds` sets (0 to 1, 1 to 2, 2 to 3, 3 to 2, 2 to 1, 1 to 0).
 */
export const southRise: Readonly<{ pieceIds: readonly string[] }> = {
  pieceIds: Object.keys(southRiseEnds),
};
