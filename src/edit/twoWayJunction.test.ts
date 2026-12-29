import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { traceLoops } from '../track/connectivity';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { planTown } from '../track/town';
import type { Cell } from '../track/geometry';
import { allPortsOf, cellKey, headingStep, isTurnout, oppositeHeading, portsOf } from '../track/pieces';
import { makeLayout } from '../track/testLayouts';
import { exitFor, type TurnoutSettings } from '../track/turnouts';
import type { Heading, Layout, Rotation, TrackPiece } from '../track/types';
import { bridgeStroke } from './bridgeStroke';
import { shortMessage } from './buildRow';
import { checkLayout } from './edit';
import { createHistory, pushEdit, undo } from './history';
import { previewHover } from './hoverPreview';
import { previewKindStroke } from './kindPreview';
import { refusalCode } from './noteCodes';
import { extendStroke, ONE_WAY_NOTES, paintStroke, PLATFORM_NOTE, ROOM_MADE_NOTE, TURN_BOTH_HINT } from './paint';

const board = (pieces: TrackPiece[], scenery: Layout['scenery'] = []): Layout => makeLayout(pieces, 14, 10, scenery);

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

function drag(points: Cell[]): readonly Cell[] {
  let stroke: readonly Cell[] = [];
  for (const point of points) stroke = extendStroke(stroke, point);
  return stroke;
}

function railLine(from: Cell, length: number, rotation: Rotation): TrackPiece[] {
  return Array.from({ length }, (_, i) => ({
    id: `s-${i}`,
    kind: 'straight' as const,
    col: from.col + (rotation % 2 === 0 ? i : 0),
    row: from.row + (rotation % 2 === 0 ? 0 : i),
    rotation,
  }));
}

const pieceAt = (layout: Layout, col: number, row: number): TrackPiece | undefined => layout.pieces.find((p) => p.col === col && p.row === row);
const turnouts = (layout: Layout): TrackPiece[] => layout.pieces.filter((p) => isTurnout(p.kind));

/**
 * A train entering the piece on `cell` through port `entry`, leaving by `exitFor` and carried to the
 * next square that has a port facing back; the squares it passes, in order, until the rails end.
 */
function ride(layout: Layout, settings: TurnoutSettings, cell: Cell, entry: Heading): string[] {
  const seen: string[] = [];
  let at: Cell | undefined = cell;
  let port = entry;
  for (let i = 0; i < 40 && at; i++) {
    const here: TrackPiece | undefined = pieceAt(layout, at.col, at.row);
    if (!here) break;
    seen.push(cellKey(at.col, at.row));
    const out = exitFor(here, port, settings);
    if (!out) break;
    const step = headingStep(out);
    const next: Cell = { col: at.col + step.dcol, row: at.row + step.drow };
    const there = pieceAt(layout, next.col, next.row);
    if (!there || !allPortsOf(there).includes(oppositeHeading(out))) break;
    at = next;
    port = oppositeHeading(out);
  }
  return seen;
}

const key = (col: number, row: number): string => cellKey(col, row);

describe('twoWayJunctions', () => {
  it('a square-on branch gives three turnouts and one curve, every way round', () => {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      const line = railLine(rotation % 2 === 0 ? { col: 4, row: 4 } : { col: 5, row: 3 }, 3, rotation);
      const middle = line[1] as TrackPiece;
      const along = portsOf(middle);
      for (const side of (['N', 'E', 'S', 'W'] as Heading[]).filter((h) => !along.includes(h))) {
        for (const reverse of [false, true]) {
          const cells = walk({ col: middle.col, row: middle.row }, side + side);
          const stroke = drag(reverse ? [...cells].reverse() : cells);
          const result = paintStroke(board(line), stroke, 'track');
          const label = `rotation ${rotation} side ${side} reverse ${reverse}`;
          expect(turnouts(result.layout), label).toHaveLength(3);
          expect(result.layout.pieces.filter((p) => p.kind === 'curve'), label).toHaveLength(1);
          expect(result.refused, label).toEqual([]);
          expect(result.note, label).toBeNull();
          expect(checkLayout(result.layout).issues, label).toEqual([]);
        }
      }
    }
  });

  it('a train can turn into the branch from either side and leave it either way', () => {
    const start = board(railLine({ col: 3, row: 4 }, 3, 0));
    const { layout } = paintStroke(start, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    const set = (on: string[]): TurnoutSettings => Object.fromEntries(layout.pieces.filter((p) => isTurnout(p.kind)).map((p) => [p.id, on.includes(key(p.col, p.row)) ? 'diverging' : 'through']));
    const branchEnd = key(4, 2);
    // Eastbound at the junction's toe: points set to the branch.
    expect(ride(layout, set([key(4, 4)]), { col: 3, row: 4 }, 'W').at(-1)).toBe(branchEnd);
    // Westbound at the partner's toe: the partner's points to the branch, round the corner, in through the branch's side.
    expect(ride(layout, set([key(5, 4)]), { col: 5, row: 4 }, 'E').at(-1)).toBe(branchEnd);
    // Leaving the branch: straight down to the junction, then west.
    expect(ride(layout, set([]), { col: 4, row: 2 }, 'N')).toContain(key(3, 4));
    expect(ride(layout, set([key(4, 3)]), { col: 4, row: 3 }, 'N').at(-1)).toBe(key(5, 4));
    expect(ride(layout, set([key(4, 3)]), { col: 4, row: 3 }, 'N')).toContain(key(5, 3));
  });

  it('falls back to one set of points, with the note, when the corner or the partner is not free', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const corners = [{ id: 'b-1', kind: 'building' as const, col: 3, row: 3 }, { id: 'b-2', kind: 'building' as const, col: 5, row: 3 }];
    const noteOf = (layout: Layout, note: string): void => {
      const result = paintStroke(layout, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
      expect(turnouts(result.layout)).toHaveLength(1);
      expect(result.layout.pieces.filter((p) => p.kind === 'curve')).toHaveLength(0);
      expect(result.refused).toEqual([]);
      expect(result.note).toBe(note);
    };
    noteOf(board(line, corners), ONE_WAY_NOTES.building);
    const road = makeLayout(line, 14, 10, [], undefined, [
      { id: 'r-1', kind: 'straight', col: 3, row: 3, rotation: 0 },
      { id: 'r-2', kind: 'straight', col: 5, row: 3, rotation: 0 },
    ]);
    noteOf(road, ONE_WAY_NOTES.road);
    const hill = { ...board(line, [corners[0] as Layout['scenery'][number]]), hill: { id: 'h', footprint: { col: 5, row: 3, cols: 1, rows: 1 }, height: 1, tunnel: { pieceIds: [] } } } as unknown as Layout;
    noteOf(hill, ONE_WAY_NOTES.building);
  });

  it('a partner that is a station straight, a raised straight or a curve is not used', () => {
    const base = railLine({ col: 3, row: 4 }, 3, 0);
    const station = { id: 'st', name: 'X', pieceIds: ['s-0', 's-2'], side: 'N' } as unknown as NonNullable<Layout['structures']>[number];
    const withStation = { ...board(base), structures: [station] } as Layout;
    const raised = (id: string): TrackPiece => ({ ...(base.find((p) => p.id === id) as TrackPiece), level: 1 });
    const curve = (id: string, rotation: Rotation): TrackPiece => ({ ...(base.find((p) => p.id === id) as TrackPiece), kind: 'curve', rotation });
    const cases: [Layout, string][] = [
      [withStation, ONE_WAY_NOTES.platform],
      [board([raised('s-0'), base[1] as TrackPiece, raised('s-2')]), ONE_WAY_NOTES.raised],
      [board([curve('s-0', 1), base[1] as TrackPiece, curve('s-2', 3)]), ONE_WAY_NOTES.track],
    ];
    for (const [layout, note] of cases) {
      const result = paintStroke(layout, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
      expect(turnouts(result.layout)).toHaveLength(1);
      expect(result.note).toBe(note);
      expect(result.refused).toEqual([]);
    }
  });

  it('a tree on the corner square gives way to the curve, and only that tree', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const away = { id: 't-2', kind: 'tree' as const, col: 9, row: 8 };
    const start = board(line, [{ id: 't-1', kind: 'tree', col: 5, row: 3 }, away]);
    const result = paintStroke(start, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(result.junction).toMatchObject({ twoWay: true, upgrade: false });
    expect(turnouts(result.layout)).toHaveLength(3);
    expect(pieceAt(result.layout, 5, 3)?.kind).toBe('curve');
    expect(result.layout.scenery).toEqual([away]);
    expect(result.note).toBeNull();
    expect(checkLayout(result.layout).issues).toEqual([]);
    expect(start.scenery).toHaveLength(2);
  });

  it('builds on the other side when the first side is blocked', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const result = paintStroke(board(line, [{ id: 'b-1', kind: 'building', col: 5, row: 3 }]), drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(turnouts(result.layout)).toHaveLength(3);
    expect(pieceAt(result.layout, 3, 3)?.kind).toBe('curve');
    expect(pieceAt(result.layout, 5, 4)?.kind).toBe('straight');
    expect(result.note).toBeNull();
    expect(checkLayout(result.layout).issues).toEqual([]);
  });

  it('never puts the corner against the end of another line, which would leave a fault', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    // One line ends beside the east corner square, another above the west one.
    const east: TrackPiece = { id: 'e-1', kind: 'straight', col: 6, row: 3, rotation: 0 };
    const west: TrackPiece = { id: 'w-1', kind: 'straight', col: 3, row: 2, rotation: 1 };
    const stroke = drag(walk({ col: 4, row: 4 }, 'NN'));
    const other = paintStroke(board([...line, east]), stroke, 'track');
    expect(pieceAt(other.layout, 5, 3)).toBeUndefined();
    expect(pieceAt(other.layout, 3, 3)?.kind).toBe('curve');
    expect(other.note).toBeNull();
    const none = paintStroke(board([...line, east, west]), stroke, 'track');
    expect(turnouts(none.layout)).toHaveLength(1);
    expect(none.note).toBe(ONE_WAY_NOTES.track);
    expect(checkLayout(none.layout).issues.filter((i) => i.code === 'dangling-port')).toEqual([]);
  });

  it('never puts the corner on a station platform', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    // A north-south line whose platform, on its west side, covers the east corner square (5,3).
    const beside = [1, 2, 3].map((row) => ({ id: `p-${row}`, kind: 'straight' as const, col: 6, row, rotation: 1 as const }));
    const start: Layout = { ...board([...line, ...beside]), structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds: beside.map((p) => p.id), side: 'W' }] };
    const result = paintStroke(start, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(pieceAt(result.layout, 5, 3)).toBeUndefined();
    expect(pieceAt(result.layout, 3, 3)?.kind).toBe('curve');
    expect(checkLayout(result.layout).issues.filter((i) => i.code === 'station-on-track')).toEqual([]);
  });

  it('the last step of a line that already ends beside the main one makes a two-way junction too', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const branch: TrackPiece[] = [2, 3].map((row) => ({ id: `b-${row}`, kind: 'straight', col: 4, row, rotation: 1 }));
    for (const cells of [walk({ col: 4, row: 3 }, 'S'), walk({ col: 4, row: 4 }, 'N')]) {
      const result = paintStroke(board([...line, ...branch]), drag(cells), 'track');
      expect(turnouts(result.layout)).toHaveLength(3);
      expect(result.junction).toMatchObject({ twoWay: true, upgrade: false });
      expect(checkLayout(result.layout).issues).toEqual([]);
    }
  });

  it('a bridge refused on the same stroke gives its own reason, not the one-way remark', () => {
    const line = railLine({ col: 3, row: 8 }, 3, 0);
    const across = railLine({ col: 3, row: 5 }, 3, 0).map((p) => ({ ...p, id: `x-${p.col}` }));
    const houses = [3, 5].map((col) => ({ id: `b-${col}`, kind: 'building' as const, col, row: 7 }));
    const result = bridgeStroke(board([...line, ...across], houses), drag(walk({ col: 4, row: 8 }, 'NNNNN')), 'track');
    expect(result.refused).toEqual([{ col: 4, row: 5 }]);
    expect(result.junction?.twoWay).toBe(false);
    expect(result.note).not.toBeNull();
    expect(Object.values(ONE_WAY_NOTES)).not.toContain(result.note);
  });

  it('a branch that bends keeps exactly one set of points, facing the bend', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const result = paintStroke(board(line), drag(walk({ col: 4, row: 4 }, 'NNEE')), 'track');
    expect(turnouts(result.layout)).toHaveLength(1);
    expect(portsOf(pieceAt(result.layout, 4, 4) as TrackPiece)[0]).toBe('W');
    expect(result.note).toBeNull();
    expect(result.junction).toBeUndefined();
  });

  it('a stroke over the branch of an existing one-way junction makes it two-way and keeps the junction id', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const oneWay: TrackPiece[] = [
      line[0] as TrackPiece,
      { id: 'points', kind: 'turnout-left', col: 4, row: 4, rotation: 0 },
      line[2] as TrackPiece,
      { id: 'b-1', kind: 'straight', col: 4, row: 3, rotation: 1 },
      { id: 'b-2', kind: 'straight', col: 4, row: 2, rotation: 1 },
    ];
    const start = board(oneWay);
    const result = paintStroke(start, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(turnouts(result.layout)).toHaveLength(3);
    expect(pieceAt(result.layout, 4, 4)?.id).toBe('points');
    expect(result.junction).toMatchObject({ twoWay: true, upgrade: true });
    expect(checkLayout(result.layout).issues).toEqual([]);
    // Drawn over again, a two-way junction is left alone.
    const again = paintStroke(result.layout, drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(again.layout).toBe(result.layout);
    expect(again.note).toBeNull();
  });

  describe('a stroke that joins two parallel lines', () => {
    const lines = (): TrackPiece[] => [
      ...railLine({ col: 4, row: 1 }, 5, 0),
      ...railLine({ col: 4, row: 7 }, 5, 0).map((p) => ({ ...p, id: `t-${p.col}` })),
    ];
    const down = drag(walk({ col: 6, row: 1 }, 'SSSSSS'));

    it('makes both junctions two-way', () => {
      const result = paintStroke(board(lines()), down, 'track');
      expect(turnouts(result.layout)).toHaveLength(6);
      expect(result.layout.pieces.filter((p) => p.kind === 'curve')).toHaveLength(2);
      expect(result.junction).toMatchObject({ twoWay: true, upgrade: false });
      expect(result.note).toBeNull();
      expect(result.refused).toEqual([]);
      expect(checkLayout(result.layout).issues).toEqual([]);
    });

    it('says there is no room when either one stays one-way, and still widens the other', () => {
      for (const row of [2, 6]) {
        const houses = [5, 7].map((col) => ({ id: `b-${col}`, kind: 'building' as const, col, row }));
        const result = paintStroke(board(lines(), houses), down, 'track');
        expect(turnouts(result.layout), `row ${row}`).toHaveLength(4);
        expect(result.junction, `row ${row}`).toMatchObject({ twoWay: false, upgrade: false });
        expect(result.note, `row ${row}`).toBe(ONE_WAY_NOTES.building);
      }
    });

    it('reports the second as one-way when both want the same first square', () => {
      const close = [...railLine({ col: 4, row: 1 }, 5, 0), ...railLine({ col: 4, row: 3 }, 5, 0).map((p) => ({ ...p, id: `t-${p.col}` }))];
      const result = paintStroke(board(close), drag(walk({ col: 6, row: 1 }, 'SS')), 'track');
      expect(result.junction?.twoWay).toBe(false);
      expect(result.note).toBe(ONE_WAY_NOTES.track);
    });
  });

  it('adds no false loop to the shipped layout', () => {
    const shipped = sampleLayout;
    const before = traceLoops(shipped).map((loop) => loop.length).sort();
    // Find a plain straight, flanked by plain straights, with free squares beside it to branch into.
    const free = (col: number, row: number): boolean => !shipped.pieces.some((p) => p.col === col && p.row === row) && !shipped.scenery.some((s) => s.col === col && s.row === row) && !(shipped.road ?? []).some((r) => r.col === col && r.row === row) && col >= 0 && row >= 0 && col < shipped.board.cols && row < shipped.board.rows;
    let result: ReturnType<typeof paintStroke> | undefined;
    for (const piece of shipped.pieces) {
      if (piece.kind !== 'straight') continue;
      for (const side of (['N', 'E', 'S', 'W'] as Heading[]).filter((h) => !portsOf(piece).includes(h))) {
        const cells = walk({ col: piece.col, row: piece.row }, side + side);
        if (!cells.slice(1).every((c) => free(c.col, c.row))) continue;
        const tried = paintStroke(shipped, drag(cells), 'track');
        if (tried.junction?.twoWay) {
          result = tried;
          break;
        }
      }
      if (result) break;
    }
    expect(result).toBeDefined();
    const after = traceLoops((result as ReturnType<typeof paintStroke>).layout).map((loop) => loop.length).sort();
    expect(after).toEqual(before);
  });
});

// ---- Beside a platform, and a click on an old join (plan 28) ----------------------------------------

type Spot = { layout: Layout; j: Cell; side: Heading };

const TURNED: Record<Heading, Heading> = { N: 'E', E: 'S', S: 'W', W: 'N' };
const SIZE = 16;

/** A quarter turn clockwise on the square 16 x 16 table. */
const turnCell = (cell: Cell): Cell => ({ col: SIZE - 1 - cell.row, row: cell.col });
function turnLayout(layout: Layout): Layout {
  return {
    ...layout,
    pieces: layout.pieces.map((p) => ({ ...p, ...turnCell(p), rotation: ((p.rotation + 1) % 4) as Rotation })),
    structures: (layout.structures ?? []).map((s) => ({ ...s, side: TURNED[s.side] })),
  };
}

/**
 * The picture: a north-south main line on column 12 and a side line on row 5 that stops right beside it, its last
 * `length` squares a platform on `platformSide`. `from` is the side line's first column.
 */
function pictured(platformSide: 'N' | 'S', length: number, from = 4): Layout {
  const main: TrackPiece[] = Array.from({ length: 9 }, (_, i) => ({ id: `m-${i}`, kind: 'straight', col: 12, row: 1 + i, rotation: 1 }));
  const side: TrackPiece[] = Array.from({ length: 12 - from }, (_, i) => ({ id: `a-${from + i}`, kind: 'straight', col: from + i, row: 5, rotation: 0 }));
  const pieceIds = side.slice(-length).map((p) => p.id);
  return { ...makeLayout([...main, ...side], SIZE, SIZE), structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds, side: platformSide }] };
}

const spot = (layout: Layout, turns: number): Spot => {
  let out: Spot = { layout, j: { col: 12, row: 5 }, side: 'W' };
  for (let i = 0; i < turns; i++) out = { layout: turnLayout(out.layout), j: turnCell(out.j), side: TURNED[out.side] };
  return out;
};

/** The join drawn from the platform to the line, or from the line outwards. */
function joinStroke({ j, side }: Spot, outwards: boolean): readonly Cell[] {
  const cells = walk(j, side.repeat(3));
  return drag(outwards ? cells : [...cells].reverse());
}

/** Whether a train at the start of each end of the main line can reach the branch, and one from the branch each end. */
function bothWays(layout: Layout, { j, side }: Spot): void {
  const points = turnouts(layout);
  const settings = (chosen: number): TurnoutSettings => Object.fromEntries(points.map((p, i) => [p.id, chosen & (1 << i) ? 'diverging' : 'through']));
  const step = (cell: Cell, heading: Heading, n: number): Cell => {
    const { dcol, drow } = headingStep(heading);
    return { col: cell.col + dcol * n, row: cell.row + drow * n };
  };
  const left = TURNED[side];
  const ends = [left, oppositeHeading(left)];
  const branchSquare = cellKey(step(j, side, 3).col, step(j, side, 3).row);
  const reaches = (from: Cell, entry: Heading, to: string): boolean =>
    Array.from({ length: 1 << points.length }, (_, i) => i).some((i) => ride(layout, settings(i), from, entry).includes(to));
  for (const end of ends) {
    const start = step(j, end, 3);
    expect(reaches(start, end, branchSquare), `from ${end} to the branch`).toBe(true);
    const goal = cellKey(start.col, start.row);
    expect(reaches(step(j, side, 3), side, goal), `from the branch to ${end}`).toBe(true);
  }
}

describe('a join beside a platform', () => {
  it('gives both curves at the pictured spot, on every side, drawn both ways, with a platform of five, four and three', () => {
    for (const platformSide of ['N', 'S'] as const) {
      for (const length of [5, 4, 3]) {
        for (let turns = 0; turns < 4; turns++) {
          for (const outwards of [false, true]) {
            const label = `platform ${platformSide} ${length}, turned ${turns}, outwards ${outwards}`;
            const here = spot(pictured(platformSide, length), turns);
            const result = paintStroke(here.layout, joinStroke(here, outwards), 'track');
            expect(turnouts(result.layout), label).toHaveLength(3);
            expect(result.layout.pieces.filter((p) => p.kind === 'curve'), label).toHaveLength(1);
            expect(result.junction, label).toEqual({ twoWay: true, upgrade: false, room: length > 3 ? 'shorter' : 'moved', reason: 'none', how: 'drawn' });
            expect(result.note, label).toBe(ROOM_MADE_NOTE);
            expect(checkLayout(result.layout).issues, label).toEqual([]);
            const station = result.layout.structures?.[0];
            expect(station?.pieceIds, label).toHaveLength(length > 3 ? length - 1 : 3);
            expect(station, label).toMatchObject({ id: 'st', name: 'Halt', side: here.layout.structures?.[0]?.side });
            bothWays(result.layout, here);
          }
        }
      }
    }
  });

  it('does the same when the side line is there first and the main line is drawn after it', () => {
    const full = pictured('S', 5);
    const bare: Layout = { ...full, pieces: full.pieces.filter((p) => p.row === 5 && p.col < 12) };
    const main = paintStroke(bare, drag(walk({ col: 12, row: 1 }, 'SSSSSSSS')), 'track').layout;
    const result = paintStroke(main, drag(walk({ col: 11, row: 5 }, 'E')), 'track');
    expect(turnouts(result.layout)).toHaveLength(3);
    expect(result.note).toBe(ROOM_MADE_NOTE);
  });

  it('says to move the station when the platform of three has nowhere to slide', () => {
    const here = spot(pictured('S', 3, 9), 0);
    const result = paintStroke(here.layout, joinStroke(here, false), 'track');
    expect(turnouts(result.layout)).toHaveLength(1);
    expect(result.note).toBe(ONE_WAY_NOTES.platform);
    expect(result.junction).toMatchObject({ twoWay: false, reason: 'platform', room: 'none' });
    expect(result.layout.structures).toBe(here.layout.structures);
  });

  it('frees the partner square on the main line, only when the other side will not do', () => {
    const line = railLine({ col: 3, row: 4 }, 8, 0);
    const station = { id: 'st', kind: 'station' as const, name: 'Halt', pieceIds: ['s-2', 's-3', 's-4', 's-5', 's-6'], side: 'S' as const };
    const stroke = drag(walk({ col: 4, row: 4 }, 'NN'));
    const open = paintStroke({ ...board(line), structures: [station] }, stroke, 'track');
    expect(open.junction).toMatchObject({ twoWay: true, room: 'none' });
    expect(open.note).toBeNull();
    const house = { id: 'b-1', kind: 'building' as const, col: 3, row: 3 };
    const shut = paintStroke({ ...board(line, [house]), structures: [station] }, stroke, 'track');
    expect(shut.junction).toMatchObject({ twoWay: true, room: 'shorter' });
    expect(shut.layout.structures?.[0]?.pieceIds).toEqual(['s-3', 's-4', 's-5', 's-6']);
    expect(checkLayout(shut.layout).issues).toEqual([]);
  });

  it('says to move the house when both corners hold one, and the Track tool leaves the houses standing', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const houses = [3, 5].map((col) => ({ id: `b-${col}`, kind: 'building' as const, col, row: 3 }));
    const preview = previewKindStroke(board(line, houses), drag(walk({ col: 4, row: 4 }, 'NN')), 'track');
    expect(preview.result.note).toBe(ONE_WAY_NOTES.building);
    expect(preview.result.layout.scenery).toEqual(houses);
  });

  it('keeps the town of a station that gave up a square, off the new corner', () => {
    const here = spot(pictured('N', 5), 0);
    const result = paintStroke(here.layout, joinStroke(here, false), 'track');
    const corner = result.layout.pieces.find((p) => p.kind === 'curve') as TrackPiece;
    const before = planTown(here.layout, here.layout.structures?.[0] as never, 6);
    const after = planTown(result.layout, result.layout.structures?.[0] as never, 6);
    expect(after.items).toHaveLength(before.items.length);
    expect(after.items.some((i) => i.col === corner.col && i.row === corner.row)).toBe(false);
  });

  it('never ends a square-on join on a loop with a platform without two curves or a note', () => {
    const top: TrackPiece[] = Array.from({ length: 6 }, (_, i) => ({ id: `t-${i}`, kind: 'straight', col: 2 + i, row: 1, rotation: 0 }));
    const bottom = top.map((p, i) => ({ ...p, id: `u-${i}`, row: 5 }));
    const sides: TrackPiece[] = [1, 8].flatMap((col) => [2, 3, 4].map((row) => ({ id: `v-${col}-${row}`, kind: 'straight' as const, col, row, rotation: 1 as const })));
    const corners: TrackPiece[] = [
      { id: 'c-1', kind: 'curve', col: 1, row: 1, rotation: 1 },
      { id: 'c-2', kind: 'curve', col: 8, row: 1, rotation: 2 },
      { id: 'c-3', kind: 'curve', col: 8, row: 5, rotation: 3 },
      { id: 'c-4', kind: 'curve', col: 1, row: 5, rotation: 0 },
    ];
    let places = 0;
    let oneWay = 0;
    for (const platformSide of ['N', 'S'] as const) {
      const loop: Layout = {
        ...makeLayout([...top, ...bottom, ...sides, ...corners], 10, 7),
        structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds: top.slice(0, 5).map((p) => p.id), side: platformSide }],
      };
      expect(checkLayout(loop).issues).toEqual([]);
      for (const piece of loop.pieces.filter((p) => p.kind === 'straight')) {
        for (const side of (['N', 'E', 'S', 'W'] as Heading[]).filter((h) => !portsOf(piece).includes(h))) {
          for (const length of [1, 2]) {
            const cells = walk({ col: piece.col, row: piece.row }, side.repeat(length));
            if (cells.some((c) => c.col < 0 || c.row < 0 || c.col >= 10 || c.row >= 7)) continue;
            for (const stroke of [cells, [...cells].reverse()]) {
              const result = paintStroke(loop, drag(stroke), 'track');
              const label = `${platformSide} ${piece.id} ${side} ${length} ${stroke[0]?.col},${stroke[0]?.row}`;
              places += 1;
              if (result.junction?.twoWay) continue;
              oneWay += 1;
              expect(result.note, label).not.toBeNull();
              expect(shortMessage(result.note), label).toBe(result.note);
              if ((loop.structures?.[0]?.pieceIds ?? []).includes(piece.id)) expect(result.note, label).toBe(PLATFORM_NOTE);
            }
          }
        }
      }
    }
    expect(places).toBeGreaterThan(100);
    expect(oneWay).toBeGreaterThan(0);
  });
});

describe('a click on a one-way join', () => {
  const line = railLine({ col: 3, row: 4 }, 3, 0);
  const oneWay: TrackPiece[] = [
    line[0] as TrackPiece,
    { id: 'points', kind: 'turnout-left', col: 4, row: 4, rotation: 0 },
    line[2] as TrackPiece,
    { id: 'b-1', kind: 'straight', col: 4, row: 3, rotation: 1 },
    { id: 'b-2', kind: 'straight', col: 4, row: 2, rotation: 1 },
  ];
  const click = (layout: Layout, col: number, row: number) => paintStroke(layout, [{ col, row }], 'track');

  it('makes it two-way, leaves those points as they were, and Undo gives back the layout exactly', () => {
    const start = board(oneWay);
    const copy = structuredClone(start);
    const result = click(start, 4, 4);
    expect(turnouts(result.layout)).toHaveLength(3);
    expect(pieceAt(result.layout, 4, 4)).toBe(oneWay[1]);
    expect(result.junction).toEqual({ twoWay: true, upgrade: true, room: 'none', reason: 'none', how: 'click' });
    expect(result.note).toBeNull();
    expect(checkLayout(result.layout).issues).toEqual([]);
    const back = undo(pushEdit(createHistory(start), result.layout)).present;
    expect(back).toEqual(copy);
  });

  it('changes nothing on any of the three points of a finished join, or on a plain piece', () => {
    const done = click(board(oneWay), 4, 4).layout;
    for (const piece of [...turnouts(done), pieceAt(done, 4, 2) as TrackPiece, line[0] as TrackPiece]) {
      const again = click(done, piece.col, piece.row);
      expect(again.layout, piece.id).toBe(done);
      expect(again.note, piece.id).toBeNull();
      expect(again.junction, piece.id).toBeUndefined();
    }
  });

  it('still counts as finished once another line is drawn off its short curve', () => {
    const done = click(board(oneWay), 4, 4).layout;
    const curve = done.pieces.find((p) => p.kind === 'curve') as TrackPiece;
    const away = curve.col > 4 ? 'E' : 'W';
    const branched = paintStroke(done, drag(walk(curve, away + away)), 'track').layout;
    expect(turnouts(branched).length).toBeGreaterThan(3);
    for (const piece of [...turnouts(done), curve]) {
      const again = click(branched, piece.col, piece.row);
      expect(again.layout, piece.id).toBe(branched);
      expect(again.note, piece.id).toBeNull();
    }
  });

  it('is drawn as well by dragging along the missing curve', () => {
    const start = board(oneWay);
    for (const cells of [walk({ col: 5, row: 4 }, 'WN'), walk({ col: 4, row: 3 }, 'SE')]) {
      const result = paintStroke(start, drag(cells), 'track');
      expect(turnouts(result.layout)).toHaveLength(3);
      expect(result.junction).toMatchObject({ twoWay: true, upgrade: true, how: 'curve' });
      expect(result.refused).toEqual([]);
      expect(checkLayout(result.layout).issues).toEqual([]);
    }
  });

  it('says what is in the way, with a code, and changes nothing', () => {
    const houses = [3, 5].map((col) => ({ id: `b-${col}`, kind: 'building' as const, col, row: 3 }));
    const start = board(oneWay, houses);
    const result = click(start, 4, 4);
    expect(result.layout).toBe(start);
    expect(result.note).toBe(ONE_WAY_NOTES.building);
    expect(refusalCode(result.note)).toBe('one_way_building');
    expect(result.refused).toEqual([{ col: 4, row: 4 }]);
  });

  it('frees a platform square when one is on the branch', () => {
    const long: TrackPiece[] = [...oneWay, ...[1, 0].map((row) => ({ id: `b-${row}`, kind: 'straight' as const, col: 4, row, rotation: 1 as const }))];
    const station = { id: 'st', kind: 'station' as const, name: 'Halt', pieceIds: ['b-0', 'b-1', 'b-2', 'b-1b'], side: 'E' as const };
    const pieces = long.map((p) => (p.col === 4 && p.row === 1 ? { ...p, id: 'b-1b' } : p));
    const result = click({ ...board(pieces), structures: [station] }, 4, 4);
    expect(result.junction).toMatchObject({ twoWay: true, room: 'shorter' });
    expect(result.layout.structures?.[0]?.pieceIds).toEqual(['b-0', 'b-2', 'b-1b']);
    expect(result.note).toBe(ROOM_MADE_NOTE);
  });

  it('is shown under the mouse first', () => {
    const hover = previewHover(board(oneWay), 'paint', { col: 4, row: 4 }, 'track', undefined, { slopeMode: 'raise', brushMode: 'tree', brushSize: 'medium' });
    expect(hover).toMatchObject({ mark: 'act', note: TURN_BOTH_HINT });
    expect(hover?.ghost?.pieces.length).toBeGreaterThan(0);
  });
});

describe('the new words and the saved shape', () => {
  it('are each at most twelve words', () => {
    for (const note of [...Object.values(ONE_WAY_NOTES), ROOM_MADE_NOTE, TURN_BOTH_HINT]) expect(note.split(/\s+/).length, note).toBeLessThanOrEqual(12);
  });

  it('loads and saves the shipped map and a one-way join byte for byte', () => {
    const line = railLine({ col: 3, row: 4 }, 3, 0);
    const oneWay = board([line[0] as TrackPiece, { id: 'points', kind: 'turnout-left', col: 4, row: 4, rotation: 0 }, line[2] as TrackPiece]);
    for (const layout of [sampleLayout, oneWay]) {
      const read = (text: string): Layout => (decodeSavedLayout(text) as { layout: Layout }).layout;
      const saved = encodeSavedLayout(read(encodeSavedLayout(layout)));
      expect(read(saved)).toEqual(layout);
      expect(encodeSavedLayout(read(saved))).toBe(saved);
    }
  });
});
