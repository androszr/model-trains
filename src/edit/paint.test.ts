import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import type { Cell } from '../track/geometry';
import { allPortsOf, headingStep, isTurnout, portsOf, roadPortsOf } from '../track/pieces';
import { makeLayout } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece, Rotation, TrackPiece } from '../track/types';
import { checkLayout } from './edit';
import { createHistory, pushEdit, undo } from './history';
import {
  CAR_PARK_NOTE,
  eraseStroke,
  extendStroke,
  NOTHING_TO_LIFT_NOTE,
  paintStroke,
  PLATFORM_NOTE,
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
    expect(check.singleLoop).toBe(true);
    const history = pushEdit(createHistory(start), result.layout);
    expect(undo(history).present).toBe(start);
  });

  it('a fast drag that skips squares still lays a joined line', () => {
    const result = paintStroke(board(), drag([{ col: 1, row: 1 }, { col: 5, row: 1 }, { col: 5, row: 4 }]), 'track');
    expect(result.layout.pieces).toHaveLength(8);
    const loose = checkLayout(result.layout).issues.filter((i) => i.code === 'dangling-port');
    expect(loose).toHaveLength(2); // only the two ends of the line
  });

  it('a back-step takes the last square off again', () => {
    const forward = drag(walk({ col: 1, row: 1 }, 'EEE'));
    const back = extendStroke(forward, { col: 3, row: 1 });
    const result = paintStroke(board(), back, 'track');
    expect(result.layout.pieces).toHaveLength(3);
    expect(pieceAt(result.layout, 4, 1)).toBeUndefined();
  });

  it('a branch drag from the middle of a straight makes the one turnout joining all three sides, every way round', () => {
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
        expect(result.layout.pieces.filter((p) => isTurnout(p.kind))).toHaveLength(1);
        expect(result.refused).toEqual([]);
      }
    }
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

  it('rail across a perpendicular rail is refused on that square, left alone, and the stroke carries on', () => {
    const line = railLine({ col: 3, row: 1 }, 5, 1);
    const start = board(line);
    const result = paintStroke(start, drag(walk({ col: 1, row: 3 }, 'EEEE')), 'track');
    expect(result.refused).toEqual([{ col: 3, row: 3 }]);
    expect(pieceAt(result.layout, 3, 3)).toEqual(pieceAt(start, 3, 3));
    expect(result.note).toBe(RAIL_CROSS_NOTE);
    expect(result.layout.pieces).toHaveLength(9);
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

  it('a stroke through existing points from the through side to the branch side is refused and left alone', () => {
    // Left-hand points at (4,4): toe W, through E, branch N. The two routes are W–E and W–N; E–N is neither.
    const points: TrackPiece = { id: 't', kind: 'turnout-left', col: 4, row: 4, rotation: 0 };
    const start = board([points]);
    const result = paintStroke(start, drag(walk({ col: 5, row: 4 }, 'WN')), 'track');
    expect(result.refused).toContainEqual({ col: 4, row: 4 });
    expect(result.note).toBe(TWO_CURVES_NOTE);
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

  it('four sides are refused: there is no four-way road', () => {
    const road: RoadPiece[] = Array.from({ length: 5 }, (_, i) => ({ id: `r-${i}`, kind: 'straight' as const, col: 3, row: 1 + i, rotation: 1 as Rotation }));
    const result = paintStroke(board([], road), drag(walk({ col: 1, row: 3 }, 'EEEE')), 'road');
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
