import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { deadEnds } from '../track/connectivity';
import type { Cell } from '../track/geometry';
import { allPortsOf, headingStep, isTurnout, oppositeHeading, portsOf, roadPortsOf } from '../track/pieces';
import { forecourtCells, forecourtHasStreet, stationsOf } from '../track/stations';
import { endLevels, withEndLevels } from '../track/grade';
import { bridgeEight, makeLayout, must, roadOverRoad } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece, Rotation, TrackPiece } from '../track/types';
import { checkLayout } from './edit';
import { createHistory, pushEdit, undo } from './history';
import {
  BRIDGE_SQUARE_NOTE,
  CAR_PARK_NOTE,
  CROSSING_ROAD_NOTE,
  CURVE_JUNCTION_NOTE,
  eraseStroke,
  extendStroke,
  NOTHING_TO_LIFT_NOTE,
  ONE_WAY_NOTES,
  paintStroke,
  PLATFORM_NOTE,
  RAISED_NOTE,
  RAISED_ROAD_NOTE,
  RAISED_ROAD_PIECE_NOTE,
  RAIL_JUNCTION_NOTE,
  STREET_JUNCTION_NOTE,
  TRACK_ON_RAISED_ROAD_NOTE,
  RAIL_CROSS_NOTE,
  RAIL_SPLIT_NOTE,
  resolveRail,
  resolveRoad,
  ROAD_FOUR_NOTE,
  SCENERY_NOTE,
  TWO_CURVES_NOTE,
  strokeCellAt,
  strokeSides,
} from './paint';

const board = (pieces: TrackPiece[] = [], road?: RoadPiece[], scenery: Layout['scenery'] = []): Layout => makeLayout(pieces, 14, 10, scenery, undefined, road);

/** The cells of a walk from `start` by single steps, e.g. `'EESS'`. */
function walk(start: Cell, moves: string): Cell[] {
  const cells: Cell[] = [start];
  let { col, row } = start;
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    cells.push({ col, row });
  }
  return cells;
}

/** The stroke built the way the app builds it: one pointer square at a time through `extendStroke`. */
function drag(points: Cell[]): readonly Cell[] {
  let stroke: readonly Cell[] = [];
  for (const point of points) stroke = extendStroke(stroke, point);
  return stroke;
}

const pieceAt = (layout: Layout, col: number, row: number): TrackPiece | undefined => layout.pieces.find((p) => p.col === col && p.row === row);
const roadAt = (layout: Layout, col: number, row: number): RoadPiece | undefined => (layout.road ?? []).find((p) => p.col === col && p.row === row);
const portSet = (ports: readonly Heading[]): string[] => [...ports].sort();

/** A straight line of rail along a row (rotation 0) or a column (rotation 1). */
function railLine(from: Cell, length: number, rotation: Rotation, prefix = 's'): TrackPiece[] {
  return Array.from({ length }, (_, i) => ({
    id: `${prefix}-${i}`,
    kind: 'straight' as const,
    col: from.col + (rotation % 2 === 0 ? i : 0),
    row: from.row + (rotation % 2 === 0 ? 0 : i),
    rotation,
  }));
}

describe('extendStroke', () => {
  it('fills a square skipped by a fast drag, side by side', () => {
    expect(drag([{ col: 0, row: 0 }, { col: 3, row: 0 }])).toEqual(walk({ col: 0, row: 0 }, 'EEE'));
  });

  it('fills a diagonal jump with a staircase, never stepping diagonally', () => {
    const stroke = drag([{ col: 0, row: 0 }, { col: 2, row: 2 }]);
    expect(stroke).toHaveLength(5);
    for (let i = 1; i < stroke.length; i++) {
      const a = stroke[i - 1] as Cell;
      const b = stroke[i] as Cell;
      expect(Math.abs(a.col - b.col) + Math.abs(a.row - b.row)).toBe(1);
    }
    expect(stroke[stroke.length - 1]).toEqual({ col: 2, row: 2 });
  });

  it('steps the longer axis first', () => {
    expect(drag([{ col: 0, row: 0 }, { col: 3, row: 1 }])[1]).toEqual({ col: 1, row: 0 });
    expect(drag([{ col: 0, row: 0 }, { col: 1, row: 3 }])[1]).toEqual({ col: 0, row: 1 });
  });

  it('a back-step pops the last square', () => {
    const stroke = drag(walk({ col: 0, row: 0 }, 'EE'));
    expect(extendStroke(stroke, { col: 1, row: 0 })).toEqual(walk({ col: 0, row: 0 }, 'E'));
  });

  it('a wobble on the same square is a no-op that returns the same array', () => {
    const stroke = drag(walk({ col: 0, row: 0 }, 'E'));
    expect(extendStroke(stroke, { col: 1, row: 0 })).toBe(stroke);
  });

  it('a rectangle closes on its first square', () => {
    const stroke = drag(walk({ col: 2, row: 2 }, 'EEESSWWWNN'));
    expect(stroke).toHaveLength(11);
    expect(stroke[0]).toEqual(stroke[stroke.length - 1]);
  });
});

describe('strokeCellAt', () => {
  const size = { cols: 10, rows: 10 };

  it('stays on the last square while the pointer is near the edge it crossed', () => {
    const last = { col: 2, row: 2 };
    expect(strokeCellAt({ x: 3.05, z: 2.5 }, last, size)).toEqual(last);
    expect(strokeCellAt({ x: 3.2, z: 2.5 }, last, size)).toEqual({ col: 3, row: 2 });
    expect(strokeCellAt({ x: 1.95, z: 2.5 }, last, size)).toEqual(last);
    expect(strokeCellAt({ x: 2.5, z: 1.9 }, last, size)).toEqual(last);
    expect(strokeCellAt({ x: 2.5, z: 1.8 }, last, size)).toEqual({ col: 2, row: 1 });
  });

  it('takes the square under a jump at once, and is null off the table', () => {
    expect(strokeCellAt({ x: 6.01, z: 2.5 }, { col: 2, row: 2 }, size)).toEqual({ col: 6, row: 2 });
    expect(strokeCellAt({ x: -0.5, z: 2.5 }, { col: 0, row: 2 }, size)).toBeNull();
  });
});

describe('strokeSides', () => {
  it('opens a side on each square of a step, and nothing for a single square', () => {
    expect(strokeSides([{ col: 1, row: 1 }]).every((s) => s.sides.size === 0)).toBe(true);
    const [a, b] = strokeSides(walk({ col: 1, row: 1 }, 'E'));
    expect([...(a?.sides ?? [])]).toEqual(['E']);
    expect([...(b?.sides ?? [])]).toEqual(['W']);
  });
});

describe('resolveRail and resolveRoad', () => {
  it('finds a straight, a curve, and refuses four sides', () => {
    expect(resolveRail(new Set<Heading>(['W', 'E']))).toEqual({ kind: 'straight', rotation: 0 });
    expect(resolveRail(new Set<Heading>(['N']))).toEqual({ kind: 'straight', rotation: 1 });
    expect(resolveRail(new Set<Heading>(['S', 'W']))).toEqual({ kind: 'curve', rotation: 2 });
    expect(resolveRail(new Set<Heading>(['N', 'E', 'S', 'W']))).toBeNull();
    expect(resolveRoad(new Set<Heading>(['W', 'E', 'S']))).toEqual({ kind: 'tee', rotation: 0 });
    expect(resolveRoad(new Set<Heading>(['N', 'E', 'S', 'W']))).toBeNull();
  });

  it('needs a toe to choose between the two hands of points', () => {
    expect(resolveRail(new Set<Heading>(['W', 'E', 'N']))).toBeNull();
    expect(resolveRail(new Set<Heading>(['W', 'E', 'N']), undefined, 'W')).toEqual({ kind: 'turnout-left', rotation: 0 });
    expect(resolveRail(new Set<Heading>(['W', 'E', 'N']), undefined, 'E')).toEqual({ kind: 'turnout-right', rotation: 2 });
  });
});

describe('paintStroke on the track', () => {
  it('a 5-square straight drag lays 5 straights along the drag', () => {
    const across = paintStroke(board(), drag(walk({ col: 2, row: 3 }, 'EEEE')), 'track');
    expect(across.layout.pieces).toHaveLength(5);
    expect(across.layout.pieces.every((p) => p.kind === 'straight' && portSet(portsOf(p)).join() === 'E,W')).toBe(true);
    const down = paintStroke(board(), drag(walk({ col: 2, row: 3 }, 'SSSS')), 'track');
    expect(down.layout.pieces.every((p) => p.kind === 'straight' && portSet(portsOf(p)).join() === 'N,S')).toBe(true);
    expect(across.refused).toEqual([]);
    expect(across.note).toBeNull();
  });

  it('an L lays straights and one curve at the corner joining the two opened sides', () => {
    const result = paintStroke(board(), drag(walk({ col: 2, row: 2 }, 'EESS')), 'track');
    const corner = pieceAt(result.layout, 4, 2);
    expect(corner?.kind).toBe('curve');
    expect(portSet(portsOf(corner as TrackPiece))).toEqual(['S', 'W']);
    expect(result.layout.pieces.filter((p) => p.kind === 'curve')).toHaveLength(1);
    expect(result.layout.pieces.filter((p) => p.kind === 'straight')).toHaveLength(4);
  });

  it('(success criterion) a rectangle stroke on an empty board closes into one clean loop, and one undo takes it all away', () => {
    const start = board();
    const stroke = drag(walk({ col: 2, row: 2 }, 'EEEEEEESSSSWWWWWWWNNNN'));
    const result = paintStroke(start, stroke, 'track');
    expect(result.layout.pieces).toHaveLength(22);
    expect(result.layout.pieces.filter((p) => p.kind === 'curve')).toHaveLength(4);
    const check = checkLayout(result.layout);
    expect(check.issues).toEqual([]);
    expect(check.startable).toBe(true);
    const history = pushEdit(createHistory(start), result.layout);
    expect(undo(history).present).toBe(start);
  });

  it('a fast drag that skips squares still lays a joined line', () => {
    const result = paintStroke(board(), drag([{ col: 1, row: 1 }, { col: 5, row: 1 }, { col: 5, row: 4 }]), 'track');
    expect(result.layout.pieces).toHaveLength(8);
    expect(checkLayout(result.layout).issues).toEqual([]);
    expect(deadEnds(result.layout)).toHaveLength(2); // only the two ends of the line
  });

  it('a back-step takes the last square off again', () => {
    const forward = drag(walk({ col: 1, row: 1 }, 'EEE'));
    const back = extendStroke(forward, { col: 3, row: 1 });
    const result = paintStroke(board(), back, 'track');
    expect(result.layout.pieces).toHaveLength(3);
    expect(pieceAt(result.layout, 4, 1)).toBeUndefined();
  });

  it('a branch drag from the middle of a straight makes a two-way junction where there is room, every way round', () => {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      const line = railLine(rotation % 2 === 0 ? { col: 3, row: 4 } : { col: 4, row: 3 }, 3, rotation);
      const middle = line[1] as TrackPiece;
      const along = portsOf(middle);
      const sides = (['N', 'E', 'S', 'W'] as Heading[]).filter((h) => !along.includes(h));
      for (const side of sides) {
        const start = board(line);
        const result = paintStroke(start, drag(walk({ col: middle.col, row: middle.row }, side + side)), 'track');
        const points = pieceAt(result.layout, middle.col, middle.row);
        expect(points && isTurnout(points.kind), `rotation ${rotation} side ${side}`).toBe(true);
        expect(portSet(allPortsOf(points as TrackPiece))).toEqual(portSet([...along, side]));
        expect(result.layout.pieces.filter((p) => isTurnout(p.kind))).toHaveLength(3);
        expect(result.layout.pieces.filter((p) => p.kind === 'curve')).toHaveLength(1);
        expect(result.refused).toEqual([]);
        expect(result.note).toBeNull();
        expect(result.junction).toMatchObject({ twoWay: true, upgrade: false });
        expect(checkLayout(result.layout).issues, `rotation ${rotation} side ${side}`).toEqual([]);
      }
    }
  });

  it('a tree on the corner square is replaced by the curve', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const corner = { id: 'tree-1', kind: 'tree' as const, col: 5, row: 3 };
    const away = { id: 'tree-2', kind: 'tree' as const, col: 9, row: 8 };
    const result = paintStroke(board(line, undefined, [corner, away]), drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(result.junction).toMatchObject({ twoWay: true, upgrade: false });
    expect(pieceAt(result.layout, 5, 3)?.kind).toBe('curve');
    expect(result.layout.scenery).toEqual([away]);
  });

  it('with the corner square blocked the same drag keeps the one turnout and says there is no room', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const house = { id: 'building-1', kind: 'building' as const, col: 5, row: 3 };
    const house2 = { id: 'building-2', kind: 'building' as const, col: 3, row: 3 };
    const result = paintStroke(board(line, undefined, [house, house2]), drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(result.layout.pieces.filter((p) => isTurnout(p.kind))).toHaveLength(1);
    expect(result.refused).toEqual([]);
    expect(result.note).toBe(ONE_WAY_NOTES.building);
    expect(result.junction).toMatchObject({ twoWay: false, upgrade: false });
  });

  it('points face back from the way the branch bends', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const result = paintStroke(board(line), drag(walk({ col: 4, row: 4 }, 'NNEE')), 'track');
    const points = pieceAt(result.layout, 4, 4) as TrackPiece;
    expect(portsOf(points)[0]).toBe('W');
    const back = paintStroke(board(line), drag(walk({ col: 4, row: 4 }, 'NNWW')), 'track');
    expect(portsOf(pieceAt(back.layout, 4, 4) as TrackPiece)[0]).toBe('E');
  });

  it('drawn on from a loose end, the end piece turns rather than splitting', () => {
    const line = railLine({ col: 1, row: 4 }, 3, 0);
    const result = paintStroke(board(line), drag(walk({ col: 3, row: 4 }, 'NN')), 'track');
    const end = pieceAt(result.layout, 3, 4) as TrackPiece;
    expect(end.kind).toBe('curve');
    expect(portSet(portsOf(end))).toEqual(['N', 'W']);
  });

  it('rail across a perpendicular rail lays a second straight on the ground and leaves the first alone', () => {
    const line = railLine({ col: 3, row: 1 }, 5, 1);
    const start = board(line);
    const result = paintStroke(start, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track');
    expect(result.refused).toEqual([]);
    expect(result.note).toBeNull();
    const here = result.layout.pieces.filter((p) => p.col === 3 && p.row === 3);
    expect(here).toHaveLength(2);
    expect(here[0]).toBe(pieceAt(start, 3, 3));
    expect(here[1]).toMatchObject({ kind: 'straight', rotation: 0 });
    expect(here[1]).not.toHaveProperty('level');
    expect(here[1]).not.toHaveProperty('rise');
    expect(result.layout.pieces).toHaveLength(10);
  });

  it('refuses two curves in one square and a line splitting on an empty square', () => {
    // N–E then later S–W through (3,3): four sides.
    const twice = paintStroke(board(), drag(walk({ col: 3, row: 2 }, 'SESWNW')), 'track');
    expect(twice.refused).toContainEqual({ col: 3, row: 3 });
    const split = paintStroke(board(), drag(walk({ col: 1, row: 3 }, 'EENWS')), 'track');
    expect(split.refused).toEqual([{ col: 2, row: 3 }]);
    expect(split.note).toBe(RAIL_SPLIT_NOTE);
  });

  it('a stroke through a joined curve as a second curve sharing one side is refused and left alone', () => {
    // W–N curve at (4,4), joined to a straight on each side.
    const pieces: TrackPiece[] = [
      { id: 'w', kind: 'straight', col: 3, row: 4, rotation: 0 },
      { id: 'c', kind: 'curve', col: 4, row: 4, rotation: 3 },
      { id: 'n', kind: 'straight', col: 4, row: 3, rotation: 1 },
    ];
    const start = board(pieces);
    // In from the west through (3,4), on through (4,4) and out of its south side.
    const result = paintStroke(start, drag(walk({ col: 2, row: 4 }, 'EESS')), 'track');
    expect(result.refused).toEqual([{ col: 4, row: 4 }]);
    expect(result.note).toBe(TWO_CURVES_NOTE);
    expect(pieceAt(result.layout, 4, 4)).toEqual(pieces[1]);
  });

  it('a stroke through existing points from the through side to the branch side widens them, or says what is in the way', () => {
    // Left-hand points at (4,4): toe W, through E, branch N. The two routes are W–E and W–N; E–N is neither.
    const points: TrackPiece = { id: 't', kind: 'turnout-left', col: 4, row: 4, rotation: 0 };
    const start = board([points]);
    const widened = paintStroke(start, drag(walk({ col: 5, row: 4 }, 'WN')), 'track');
    expect(widened.refused).toEqual([]);
    expect(widened.junction).toMatchObject({ twoWay: true, upgrade: true, how: 'curve' });
    expect(widened.layout.pieces.filter((p) => isTurnout(p.kind))).toHaveLength(3);
    const house = { id: 'building-1', kind: 'building' as const, col: 5, row: 3 };
    const result = paintStroke(board([points], undefined, [house]), drag(walk({ col: 5, row: 4 }, 'WN')), 'track');
    expect(result.refused).toContainEqual({ col: 4, row: 4 });
    expect(result.note).toBe(ONE_WAY_NOTES.building);
    expect(pieceAt(result.layout, 4, 4)).toEqual(points);
    // Along a route the points do carry, the square is fine as it is.
    const along = paintStroke(start, drag(walk({ col: 3, row: 4 }, 'EN')), 'track');
    expect(along.refused).not.toContainEqual({ col: 4, row: 4 });
  });

  it('a station straight painted across at right angles is never turned, joined or alone', () => {
    const station = (sampleLayout.structures ?? [])[0];
    if (!station) throw new Error('the sample has a station');
    const own = sampleLayout.pieces.filter((p) => station.pieceIds.includes(p.id)).sort((a, b) => a.col - b.col || a.row - b.row);
    const middle = own[Math.floor(own.length / 2)] as TrackPiece;
    const [a] = portsOf(middle);
    const across = (['N', 'E', 'S', 'W'] as Heading[]).filter((h) => h !== a && h !== portsOf(middle)[1]);
    const [from, to] = across as [Heading, Heading];
    const { dcol, drow } = headingStep(from);
    const joined = paintStroke(sampleLayout, drag(walk({ col: middle.col + dcol, row: middle.row + drow }, to + to)), 'track');
    expect(joined.refused).toContainEqual({ col: middle.col, row: middle.row });
    expect(pieceAt(joined.layout, middle.col, middle.row)).toEqual(middle);
    // A one-piece station whose straight has nothing joined to it: still left as it is.
    const lone: TrackPiece = { id: 'p-1', kind: 'straight', col: 4, row: 4, rotation: 0 };
    const start = makeLayout([lone], 14, 10, [], [{ id: 'st', kind: 'station', name: 'Halt', pieceIds: ['p-1'], side: 'N' }]);
    const result = paintStroke(start, drag(walk({ col: 4, row: 3 }, 'SS')), 'track');
    expect(result.refused).toEqual([{ col: 4, row: 4 }]);
    expect(result.note).toBe(PLATFORM_NOTE);
    expect(pieceAt(result.layout, 4, 4)).toEqual(lone);
  });

  it('a tree in the path is refused and stays', () => {
    const start = board([], undefined, [{ id: 'tree-1', kind: 'tree', col: 3, row: 2 }]);
    const result = paintStroke(start, drag(walk({ col: 1, row: 2 }, 'EEEE')), 'track');
    expect(result.refused).toEqual([{ col: 3, row: 2 }]);
    expect(result.note).toBe(SCENERY_NOTE);
    expect(pieceAt(result.layout, 3, 2)).toBeUndefined();
    expect(result.layout.scenery).toBe(start.scenery);
  });

  it('a station straight repainted along its line keeps its name; branched, it is refused with the platform note', () => {
    const station = (sampleLayout.structures ?? [])[0];
    if (!station) throw new Error('the sample has a station');
    const own = sampleLayout.pieces.filter((p) => station.pieceIds.includes(p.id)).sort((a, b) => a.col - b.col || a.row - b.row);
    const middle = own[Math.floor(own.length / 2)] as TrackPiece;
    const [a, b] = portsOf(middle);
    const { dcol, drow } = headingStep(a);
    const along = paintStroke(sampleLayout, drag([{ col: middle.col + dcol, row: middle.row + drow }, { col: middle.col, row: middle.row }, ...walk({ col: middle.col, row: middle.row }, b).slice(1)]), 'track');
    expect(along.layout).toBe(sampleLayout);
    expect(pieceAt(along.layout, middle.col, middle.row)?.id).toBe(middle.id);
    const away = (['N', 'E', 'S', 'W'] as Heading[]).find((h) => h !== a && h !== b && h !== station.side) as Heading;
    const branched = paintStroke(sampleLayout, drag(walk({ col: middle.col, row: middle.row }, away)), 'track');
    expect(branched.refused[0]).toEqual({ col: middle.col, row: middle.row });
    expect(branched.note).toBe(PLATFORM_NOTE);
    expect(pieceAt(branched.layout, middle.col, middle.row)).toEqual(middle);
  });

  it('rail across a straight road at right angles lays a level crossing', () => {
    const road: RoadPiece[] = Array.from({ length: 5 }, (_, i) => ({ id: `r-${i}`, kind: 'straight' as const, col: 3, row: 1 + i, rotation: 1 as Rotation }));
    const result = paintStroke(board([], road), drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track');
    expect(result.refused).toEqual([]);
    expect(pieceAt(result.layout, 3, 3)?.kind).toBe('straight');
    expect(checkLayout(result.layout).issues.filter((i) => i.code === 'road-on-track')).toEqual([]);
  });

  it('returns the same object when nothing changes, and a one-square stroke lays nothing', () => {
    const start = board(railLine({ col: 1, row: 1 }, 4, 0));
    expect(paintStroke(start, drag(walk({ col: 1, row: 1 }, 'EEE')), 'track').layout).toBe(start);
    expect(paintStroke(start, [{ col: 6, row: 6 }], 'track').layout).toBe(start);
    expect(paintStroke(start, [{ col: 6, row: 6 }], 'road').layout).toBe(start);
  });

  it('never mutates its input', () => {
    const start = board(railLine({ col: 3, row: 4 }, 3, 0));
    const before = JSON.stringify(start);
    paintStroke(start, drag(walk({ col: 4, row: 4 }, 'SSEE')), 'track');
    expect(JSON.stringify(start)).toBe(before);
  });
});

describe('paintStroke on the road', () => {
  it('an L lays road straights and a curve, and leaves the track alone', () => {
    const start = board();
    const result = paintStroke(start, drag(walk({ col: 2, row: 2 }, 'EESS')), 'road');
    expect(result.layout.pieces).toBe(start.pieces);
    expect(roadAt(result.layout, 4, 2)?.kind).toBe('curve');
    expect(portSet(roadPortsOf(roadAt(result.layout, 4, 2) as RoadPiece))).toEqual(['S', 'W']);
    expect((result.layout.road ?? []).filter((r) => r.kind === 'straight')).toHaveLength(4);
  });

  it('a branch off a road forms a tee, keeping the sidewalks mark', () => {
    const road: RoadPiece[] = [0, 1, 2].map((i) => ({ id: `r-${i}`, kind: 'straight', col: 3 + i, row: 4, rotation: 0, sidewalks: true }));
    const result = paintStroke(board([], road), drag(walk({ col: 4, row: 4 }, 'SS')), 'road');
    const tee = roadAt(result.layout, 4, 4) as RoadPiece;
    expect(tee.kind).toBe('tee');
    expect(portSet(roadPortsOf(tee))).toEqual(['E', 'S', 'W']);
    expect(tee.sidewalks).toBe(true);
  });

  it('a stroke across a straight joined at both ends lays a second straight on the ground (the road crossing rule)', () => {
    const road: RoadPiece[] = Array.from({ length: 5 }, (_, i) => ({ id: `r-${i}`, kind: 'straight' as const, col: 3, row: 1 + i, rotation: 1 as Rotation }));
    const result = paintStroke(board([], road), drag(walk({ col: 1, row: 3 }, 'EEEE')), 'road');
    expect(result.refused).toEqual([]);
    const here = (result.layout.road ?? []).filter((r) => r.col === 3 && r.row === 3);
    expect(here.map((r) => [r.kind, r.rotation])).toEqual([['straight', 1], ['straight', 0]]);
    expect(here[0]).toBe(road[2]);
  });

  it('four sides with no straight to cross are still refused: there is no four-way road junction', () => {
    const tee = resolveRoad(new Set<Heading>(['W', 'E', 'S']));
    const stub: RoadPiece[] = [
      { id: 't', kind: tee?.kind ?? 'tee', col: 3, row: 3, rotation: tee?.rotation ?? 0 },
      { id: 'w', kind: 'straight', col: 2, row: 3, rotation: 0 },
      { id: 'e', kind: 'straight', col: 4, row: 3, rotation: 0 },
      { id: 's', kind: 'straight', col: 3, row: 4, rotation: 1 },
    ];
    const result = paintStroke(board([], stub), drag(walk({ col: 3, row: 2 }, 'SS')), 'road');
    expect(result.refused).toEqual([{ col: 3, row: 3 }]);
    expect(result.note).toBe(ROAD_FOUR_NOTE);
  });

  it('a road across a straight rail at right angles is laid, and the checker finds no road on the track', () => {
    const line = railLine({ col: 3, row: 1 }, 5, 1);
    const result = paintStroke(board(line), drag(walk({ col: 1, row: 3 }, 'EEEE')), 'road');
    expect(result.refused).toEqual([]);
    expect(roadAt(result.layout, 3, 3)?.kind).toBe('straight');
    expect(checkLayout(result.layout).issues.filter((i) => i.code === 'road-on-track')).toEqual([]);
  });

  it('a car-park square is refused', () => {
    const road: RoadPiece[] = [{ id: 'park', kind: 'car-park', col: 3, row: 3, rotation: 0 }];
    const result = paintStroke(board([], road), drag(walk({ col: 1, row: 3 }, 'EEEE')), 'road');
    expect(result.refused).toEqual([{ col: 3, row: 3 }]);
    expect(result.note).toBe(CAR_PARK_NOTE);
    expect(roadAt(result.layout, 3, 3)).toEqual(road[0]);
  });
});

describe('eraseStroke', () => {
  const tree = { id: 'tree-1', kind: 'tree' as const, col: 2, row: 1 };
  const rails = railLine({ col: 1, row: 1 }, 4, 0);
  const road: RoadPiece[] = [{ id: 'r-1', kind: 'straight', col: 3, row: 1, rotation: 1 }];

  it('lifts the layer’s pieces it passes over and leaves scenery and the other layer', () => {
    const start = board(rails, road, [tree]);
    const track = eraseStroke(start, drag(walk({ col: 1, row: 1 }, 'EE')), 'track');
    expect(track.layout.pieces.map((p) => p.col)).toEqual([4]);
    expect(track.layout.road).toBe(start.road);
    expect(track.layout.scenery).toBe(start.scenery);
    const roadOnly = eraseStroke(start, drag(walk({ col: 1, row: 1 }, 'EEE')), 'road');
    expect(roadOnly.layout.road).toEqual([]);
    expect(roadOnly.layout.pieces).toBe(start.pieces);
  });

  it('one square lifts that one piece, and the same object comes back when there is nothing', () => {
    const start = board(rails);
    expect(eraseStroke(start, [{ col: 2, row: 1 }], 'track').layout.pieces).toHaveLength(3);
    const none = eraseStroke(start, [{ col: 8, row: 8 }], 'track');
    expect(none.layout).toBe(start);
    expect(none.note).toBe(NOTHING_TO_LIFT_NOTE);
  });
});

describe('raised track under the paint and erase strokes', () => {
  const raised = (): Layout => {
    const pieces: TrackPiece[] = [2, 3, 4].map((col): TrackPiece => ({ id: `s-${col}`, kind: 'straight', col, row: 3, rotation: 0 }));
    return board(pieces.map((p) => (p.col === 3 ? withEndLevels(p, 1, 1) : p)));
  };

  it('Paint turning a raised straight into a curve or points is refused and its heights are kept', () => {
    const layout = raised();
    // Down from the middle square: the line leaves the straight's side.
    const out = paintStroke(layout, walk({ col: 3, row: 3 }, 'S'), 'track');
    expect(out.layout.pieces.find((p) => p.id === 's-3')).toBe(layout.pieces[1]);
    expect(out.refused).toContainEqual({ col: 3, row: 3 });
    expect(out.note).toBe(RAISED_NOTE);
    expect(endLevels(layout.pieces[1] as TrackPiece)).toEqual([1, 1]);
  });

  it('Paint along a raised straight, the same piece, is unchanged with no refusal', () => {
    const layout = raised();
    const out = paintStroke(layout, walk({ col: 2, row: 3 }, 'EE'), 'track');
    expect(out.layout).toBe(layout);
    expect(out.refused).toEqual([]);
  });

  it('Paint road across a level raised straight is allowed (a bridge deck over the road)', () => {
    const layout = raised();
    const out = paintStroke(layout, walk({ col: 3, row: 2 }, 'SS'), 'road');
    expect(out.refused).toEqual([]);
    expect(out.layout.road?.some((r) => r.col === 3 && r.row === 3)).toBe(true);
  });

  it('Paint road across a sloping raised straight is refused', () => {
    const layout = board(
      [2, 3, 4].map((col): TrackPiece => {
        const p: TrackPiece = { id: `s-${col}`, kind: 'straight', col, row: 3, rotation: 0 };
        return col === 3 ? withEndLevels(p, 1, 2) : p;
      }),
    );
    const out = paintStroke(layout, walk({ col: 3, row: 2 }, 'SS'), 'road');
    expect(out.layout.road?.some((r) => r.col === 3 && r.row === 3)).toBe(false);
    expect(out.refused).toContainEqual({ col: 3, row: 3 });
    expect(out.note).toBe(RAISED_ROAD_NOTE);
  });

  it('Erase over a raised piece lifts it and leaves its neighbours as they were', () => {
    const layout = raised();
    const out = eraseStroke(layout, [{ col: 3, row: 3 }], 'track');
    expect(out.layout.pieces).toEqual([layout.pieces[0], layout.pieces[2]]);
    expect(out.layout.pieces[0]).toBe(layout.pieces[0]);
  });
});

describe('raised road under the paint and erase strokes', () => {
  const raisedRoad = (): Layout => {
    const road: RoadPiece[] = [1, 2, 3, 4, 5].map((col): RoadPiece => ({ id: `rr-${col}`, kind: 'straight', col, row: 3, rotation: 0 }));
    return board([], road.map((p) => (p.col === 3 ? withEndLevels(p, 1, 1) : p)));
  };

  it('Paint road turning a raised road straight into a curve or tee is refused and its heights are kept', () => {
    const layout = raisedRoad();
    const out = paintStroke(layout, walk({ col: 3, row: 3 }, 'S'), 'road');
    expect(out.layout.road?.find((p) => p.id === 'rr-3')).toBe(layout.road?.[2]);
    expect(out.refused).toContainEqual({ col: 3, row: 3 });
    expect(out.note).toBe(RAISED_ROAD_PIECE_NOTE);
    expect(endLevels(layout.road?.[2] as RoadPiece)).toEqual([1, 1]);
  });

  it('Paint road along a raised road straight, the same piece, is unchanged with no refusal', () => {
    const layout = raisedRoad();
    const out = paintStroke(layout, walk({ col: 2, row: 3 }, 'EE'), 'road');
    expect(out.layout).toBe(layout);
    expect(out.refused).toEqual([]);
  });

  it('Paint track straight across a level raised road lays a line under the deck', () => {
    const layout = raisedRoad();
    const out = paintStroke(layout, walk({ col: 3, row: 2 }, 'SS'), 'track');
    expect(out.refused).toEqual([]);
    expect(out.layout.pieces.some((p) => p.col === 3 && p.row === 3 && p.kind === 'straight')).toBe(true);
  });

  it('Paint track across a sloping raised road is refused', () => {
    const layout = raisedRoad();
    const sloped = { ...layout, road: (layout.road ?? []).map((p) => (p.col === 3 ? withEndLevels(p, 1, 2) : p)) };
    const out = paintStroke(sloped, walk({ col: 3, row: 2 }, 'SS'), 'track');
    expect(out.layout.pieces.some((p) => p.col === 3 && p.row === 3)).toBe(false);
    expect(out.refused).toContainEqual({ col: 3, row: 3 });
    expect(out.note).toBe(TRACK_ON_RAISED_ROAD_NOTE);
  });

  it('Erase on the road layer lifts a raised road piece and leaves its neighbours as they were', () => {
    const layout = raisedRoad();
    const out = eraseStroke(layout, [{ col: 3, row: 3 }], 'road');
    expect(out.layout.road?.map((p) => p.id)).toEqual(['rr-1', 'rr-2', 'rr-4', 'rr-5']);
    expect(out.layout.road?.[1]).toBe(layout.road?.[1]);
    expect(out.layout.road?.[2]).toBe(layout.road?.[3]);
  });
});

describe('rail across rail: the crossing line and a bridge square', () => {
  const crossLine = (): Layout => board(railLine({ col: 3, row: 1 }, 5, 1));

  it('still turns or splits at a loose end instead of crossing', () => {
    const start = board(railLine({ col: 3, row: 3 }, 3, 0));
    const turned = paintStroke(start, drag(walk({ col: 5, row: 3 }, 'SS')), 'track');
    expect(turned.refused).toEqual([]);
    expect(pieceAt(turned.layout, 5, 3)?.kind).toBe('curve');
    const split = paintStroke(start, drag(walk({ col: 4, row: 3 }, 'NN')), 'track');
    expect(pieceAt(split.layout, 4, 3)?.kind).toMatch(/turnout/);
  });

  it('lays both straights when one stroke crosses itself on an empty square', () => {
    // East along row 3 through (3, 3), round the corner and back up column 3 through the same square.
    const loopStroke = drag([...walk({ col: 1, row: 3 }, 'EEE'), { col: 4, row: 4 }, { col: 3, row: 4 }, { col: 3, row: 3 }, { col: 3, row: 2 }]);
    const out = paintStroke(board(), loopStroke, 'track');
    const here = out.layout.pieces.filter((p) => p.col === 3 && p.row === 3);
    expect(out.refused).toEqual([]);
    expect(here.map((p) => [p.kind, p.rotation % 2])).toEqual([['straight', 0], ['straight', 1]]);
    expect(here[0]?.id).not.toBe(here[1]?.id);
  });

  it('refuses a sloping existing straight, a platform straight, a level crossing and a hill', () => {
    const sloped = board(railLine({ col: 3, row: 1 }, 5, 1).map((p) => (p.row === 3 ? withEndLevels(p, 1, 2) : p)));
    expect(paintStroke(sloped, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track').note).toBe(RAISED_NOTE);
    const platform: Layout = { ...crossLine(), structures: [{ id: 'st', kind: 'station', name: 'S', pieceIds: ['s-2'], side: 'E' }] };
    expect(paintStroke(platform, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track').note).toBe(PLATFORM_NOTE);
    const crossing: Layout = { ...crossLine(), road: [{ id: 'r', kind: 'straight', col: 3, row: 3, rotation: 0 }] };
    const refused = paintStroke(crossing, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track');
    expect(refused.note).toBe(CROSSING_ROAD_NOTE);
    expect(refused.refused).toEqual([{ col: 3, row: 3 }]);
    const hill: Layout = { ...crossLine(), hill: { id: 'h', footprint: { col: 3, row: 3, cols: 1, rows: 1 }, height: 1, tunnel: { pieceIds: [] } } };
    expect(paintStroke(hill, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track').refused).toEqual([{ col: 3, row: 3 }]);
  });

  it('lays the lower line under an existing level raised straight', () => {
    const high = board(railLine({ col: 3, row: 1 }, 5, 1).map((p) => (p.row === 3 ? withEndLevels(p, 10, 10) : p)));
    const out = paintStroke(high, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track');
    expect(out.refused).toEqual([]);
    expect(out.layout.pieces.filter((p) => p.col === 3 && p.row === 3)).toHaveLength(2);
  });

  it('says other four-side crossings still have no piece', () => {
    const curveAcross = board(railLine({ col: 3, row: 1 }, 5, 1));
    const out = paintStroke(curveAcross, drag(walk({ col: 2, row: 2 }, 'ES')), 'track');
    expect(out.layout.pieces.filter((p) => p.col === 3 && p.row === 3)).toHaveLength(1);
    expect(RAIL_CROSS_NOTE).toMatch(/right angles/);
  });

  it('leaves a bridge square alone for a stroke along it and refuses any other stroke', () => {
    const eight = bridgeEight();
    const along = paintStroke(eight, drag(walk({ col: 10, row: 11 }, 'EE')), 'track');
    expect(along.layout).toBe(eight);
    const across = paintStroke(eight, drag(walk({ col: 12, row: 10 }, 'WS')), 'track');
    expect(across.refused).toEqual([{ col: 11, row: 10 }]);
    const onto = paintStroke(bridgeEight(), drag(walk({ col: 10, row: 11 }, 'ES')), 'track');
    expect(onto.note).toBe(BRIDGE_SQUARE_NOTE);
    expect(onto.refused).toEqual([{ col: 11, row: 11 }]);
  });

  it('paints a road under a level raised straight and refuses one under a sloping straight', () => {
    const level = board(railLine({ col: 2, row: 3 }, 3, 0).map((p) => (p.col === 3 ? withEndLevels(p, 5, 5) : p)));
    const under = paintStroke(level, walk({ col: 3, row: 2 }, 'SS'), 'road');
    expect(under.refused).toEqual([]);
    expect(roadAt(under.layout, 3, 3)).toBeDefined();
    const sloping = board(railLine({ col: 2, row: 3 }, 3, 0).map((p) => (p.col === 3 ? withEndLevels(p, 5, 6) : p)));
    expect(paintStroke(sloping, walk({ col: 3, row: 2 }, 'SS'), 'road').note).toBe(RAISED_ROAD_NOTE);
    const eight = bridgeEight();
    expect(paintStroke(eight, walk({ col: 11, row: 10 }, 'SS'), 'road').refused).toContainEqual({ col: 11, row: 11 });
  });

  it('erases only the line the stroke runs along on a bridge square, and the upper one for a tap', () => {
    const eight = bridgeEight();
    const along = eraseStroke(eight, walk({ col: 11, row: 10 }, 'SS'), 'track');
    const left = along.layout.pieces.filter((p) => p.col === 11 && p.row === 11).map((p) => p.id);
    expect(left).toEqual(['b8-low-11']);
    expect(along.layout.pieces.some((p) => p.id === 'b8-up-10')).toBe(false);
    const row = eraseStroke(eight, walk({ col: 10, row: 11 }, 'EE'), 'track');
    expect(row.layout.pieces.filter((p) => p.col === 11 && p.row === 11).map((p) => p.id)).toEqual(['b8-up-11']);
    const tap = eraseStroke(eight, [{ col: 11, row: 11 }], 'track');
    expect(tap.layout.pieces.filter((p) => p.col === 11 && p.row === 11).map((p) => p.id)).toEqual(['b8-low-11']);
    expect(must(tap.layout.pieces.find((p) => p.id === 'b8-low-10'))).toBeDefined();
  });
});

describe('Erase on a square where two roads cross', () => {
  it('a stroke along the upper road lifts only the upper road there', () => {
    const eight = roadOverRoad();
    const out = eraseStroke(eight, walk({ col: 6, row: 5 }, 'SS'), 'road');
    const at66 = (out.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6).map((p) => p.id);
    expect(at66).toEqual(['rr-low-6']);
    expect((out.layout.road ?? []).some((p) => p.id === 'rr-up-5')).toBe(false);
  });

  it('a tap lifts the upper road, and a stroke along the lower road lifts only that one', () => {
    const eight = roadOverRoad();
    const tap = eraseStroke(eight, [{ col: 6, row: 6 }], 'road');
    expect((tap.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6).map((p) => p.id)).toEqual(['rr-low-6']);
    const along = eraseStroke(eight, walk({ col: 5, row: 6 }, 'EE'), 'road');
    expect((along.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6).map((p) => p.id)).toEqual(['rr-up-6']);
  });
});

describe('road junctions', () => {
  const mainRoad = (): Layout => board([], Array.from({ length: 14 }, (_, i) => ({ id: `m-${i}`, kind: 'straight' as const, col: i, row: 4, rotation: 0 as Rotation })));
  const sideRoad = [{ col: 6, row: 5 }, { col: 6, row: 6 }, { col: 6, row: 7 }];

  it('a junction is refused off a curve, which stays as it was', () => {
    const road: RoadPiece[] = [
      { id: 'a', kind: 'straight', col: 3, row: 4, rotation: 0 },
      { id: 'b', kind: 'straight', col: 4, row: 3, rotation: 1 },
      { id: 'c', kind: 'curve', col: 4, row: 4, rotation: 3 },
    ];
    const start = board([], road);
    const result = paintStroke(start, drag(walk({ col: 6, row: 4 }, 'WW')), 'road');
    expect(result.refused).toEqual([{ col: 4, row: 4 }]);
    expect(result.note).toBe(CURVE_JUNCTION_NOTE);
    expect(roadAt(result.layout, 4, 4)).toBe(road[2]);
  });

  const crossing = (raised: boolean): Layout => {
    const road: RoadPiece[] = Array.from({ length: 6 }, (_, i) => ({ id: `v-${i}`, kind: 'straight' as const, col: 3, row: i, rotation: 1 as Rotation }));
    const track: TrackPiece = { id: 'rail', kind: 'straight', col: 3, row: 2, rotation: 0 };
    return board([raised ? withEndLevels(track, 5, 5) : track], road);
  };

  it('a junction is refused on a level crossing', () => {
    const result = paintStroke(crossing(false), drag(walk({ col: 1, row: 2 }, 'EE')), 'road');
    expect(result.refused).toEqual([{ col: 3, row: 2 }]);
    expect(result.note).toBe(RAIL_JUNCTION_NOTE);
  });

  it('a junction is refused under a raised level track deck', () => {
    const result = paintStroke(crossing(true), drag(walk({ col: 1, row: 2 }, 'EE')), 'road');
    expect(result.refused).toEqual([{ col: 3, row: 2 }]);
    expect(result.note).toBe(RAIL_JUNCTION_NOTE);
  });

  it('a junction is refused on a station street', () => {
    const station = must(stationsOf(sampleLayout).find((s) => forecourtHasStreet(sampleLayout, s)));
    const out = headingStep(station.side);
    const free = (c: Cell): boolean => c.col >= 0 && c.row >= 0 && c.col < sampleLayout.board.cols && c.row < sampleLayout.board.rows
      && !sampleLayout.pieces.some((p) => p.col === c.col && p.row === c.row)
      && !(sampleLayout.road ?? []).some((p) => p.col === c.col && p.row === c.row)
      && !sampleLayout.scenery.some((p) => p.col === c.col && p.row === c.row);
    const target = must(forecourtCells(sampleLayout, station).find((c) => free({ col: c.col + out.dcol, row: c.row + out.drow })));
    const from = { col: target.col + out.dcol, row: target.row + out.drow };
    const result = paintStroke(sampleLayout, drag(walk(from, oppositeHeading(station.side))), 'road');
    expect(result.refused).toContainEqual(target);
    expect(result.note).toBe(STREET_JUNCTION_NOTE);
  });

  it('erasing the side road of a junction turns the junction back into a straight', () => {
    const junction = paintStroke(mainRoad(), drag(walk({ col: 6, row: 7 }, 'NNN')), 'road').layout;
    expect(roadAt(junction, 6, 4)?.kind).toBe('tee');
    const erased = eraseStroke(junction, sideRoad, 'road').layout;
    expect(roadAt(erased, 6, 4)?.kind).toBe('straight');
    expect(portSet(roadPortsOf(must(roadAt(erased, 6, 4))))).toEqual(['E', 'W']);
  });

  it('an Erase tap on the side road\'s first square heals the junction too', () => {
    const junction = paintStroke(mainRoad(), drag(walk({ col: 6, row: 7 }, 'NNN')), 'road').layout;
    const erased = eraseStroke(junction, [{ col: 6, row: 5 }], 'road').layout;
    expect(roadAt(erased, 6, 4)?.kind).toBe('straight');
  });
});

