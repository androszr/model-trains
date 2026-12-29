import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { stationCells, stationsOf } from '../track/stations';
import { planTowns } from '../track/town';
import type { Layout, Station, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { newRailwayLayout } from './buildStation';
import { growHistory, grownLayout, TABLE_LADDER } from './growTable';
import { createHistory, pushEdit, undo } from './history';

/** A small table holding one of everything, near its corners and middle. */
const busy = (): Layout => ({
  ...newRailwayLayout(),
  pieces: [
    { id: 'p1', kind: 'straight', col: 0, row: 0, rotation: 0 },
    { id: 'p2', kind: 'straight', col: 8, row: 5, rotation: 0 },
    { id: 'p3', kind: 'curve', col: 15, row: 9, rotation: 2 },
  ],
  structures: [{ id: 'station-3', kind: 'station', name: 'Oak', pieceIds: ['p2'], side: 'S' }],
  scenery: [{ id: 'tree-1', kind: 'tree', col: 2, row: 3 }],
  road: [{ id: 'road-1', kind: 'straight', col: 12, row: 2, rotation: 1, sidewalks: true }],
  hill: { id: 'hill-1', footprint: { col: 4, row: 6, cols: 3, rows: 2 }, height: 1, tunnel: { pieceIds: [] } },
  furniture: [{ id: 'lamp-1', kind: 'lamp', col: 12, row: 2, side: 'E' }],
});

/** Every item by id, measured from the middle of its table. */
const places = (layout: Layout): Record<string, string> => {
  const at = (col: number, row: number): string => `${col - layout.board.cols / 2},${row - layout.board.rows / 2}`;
  const all = [...layout.pieces, ...layout.scenery, ...(layout.road ?? []), ...(layout.furniture ?? [])];
  const out: Record<string, string> = Object.fromEntries(all.map((item) => [item.id, at(item.col, item.row)]));
  if (layout.hill) out.hill = at(layout.hill.footprint.col, layout.hill.footprint.row);
  for (const station of stationsOf(layout)) out[station.id] = stationCells(layout, station).map((c) => at(c.col, c.row)).join(' ');
  return out;
};

describe('grownLayout', () => {
  it('starts at the new table size', () => {
    expect({ cols: TABLE_LADDER[0]?.cols, rows: TABLE_LADDER[0]?.rows }).toEqual(newRailwayLayout().board);
  });

  it.each([
    [1, 20, 12],
    [2, 28, 16],
    [3, 40, 24],
  ])('grows to step %i with everything where it was', (step, cols, rows) => {
    const before = busy();
    const after = grownLayout(before, step);
    expect(after.board).toEqual({ cols, rows });
    expect(places(after)).toEqual(places(before));
    expect(stationsOf(after).map((s) => s.id)).toEqual(['station-3']);
    expect(after.pieces).toHaveLength(before.pieces.length);
    expect(validateLayout(after).map((i) => i.code).sort()).toEqual(validateLayout(before).map((i) => i.code).sort());
    // Rung to rung ends in the same place.
    expect(grownLayout(grownLayout(before, 1), step)).toEqual(after);
  });

  it('hands back the very same layout when there is nothing to do', () => {
    const small = busy();
    expect(grownLayout(small, 0)).toBe(small);
    const big = grownLayout(small, 3);
    expect(grownLayout(big, 1)).toBe(big);
    expect(grownLayout(big, 3)).toBe(big);
    expect(grownLayout(sampleLayout, 3)).toBe(sampleLayout);
    const odd = { ...small, board: { cols: 24, rows: 14 } };
    expect(grownLayout(odd, 3)).toBe(odd);
    expect(grownLayout(small, 9)).toBe(small);
  });

  it('grows the whole history, so Undo stays big', () => {
    const first = newRailwayLayout();
    const history = pushEdit(createHistory(first), busy());
    const grown = growHistory(history, 1);
    expect(grown.present.board).toEqual({ cols: 20, rows: 12 });
    expect(undo(grown).present.board).toEqual({ cols: 20, rows: 12 });
    expect(growHistory(grown, 1)).toBe(grown);
    expect(growHistory(undo(grown), 1).future[0]).toBe(grown.present);
  });
});

/** A `cols` x 10 small table with a line along each of `lines` and a five-square station on it. */
const withStations = (lines: readonly (readonly [number, 'N' | 'S', number?])[]): Layout => {
  const pieces: TrackPiece[] = [];
  const structures: Station[] = lines.map(([row, side, from = 4], i) => {
    const run = Array.from({ length: 5 }, (_, n) => ({ id: `p-${row}-${from + n}`, kind: 'straight' as const, col: from + n, row, rotation: 0 as const }));
    pieces.push(...run);
    return { id: `station-${i + 1}`, kind: 'station', name: `Town ${i + 1}`, pieceIds: run.map((p) => p.id), side };
  });
  return { ...newRailwayLayout(), pieces, structures };
};

/** Every town thing, measured from the middle of its table. */
const townThings = (layout: Layout, count: number): string[] =>
  planTowns(layout, Object.fromEntries(stationsOf(layout).map((s) => [s.id, count]))).flatMap((town) =>
    town.items.map((item) => `${item.id}:${item.kind}@${(item.x - layout.board.cols / 2).toFixed(3)},${(item.z - layout.board.rows / 2).toFixed(3)}:${item.yaw.toFixed(3)}`),
  );

describe('towns on a table that grows', () => {
  it.each([
    ['by the north edge', [[1, 'N']]],
    ['near the north edge, facing in', [[1, 'S']]],
    ['by the south edge', [[8, 'S']]],
    ['near the south edge', [[7, 'S']]],
    ['in a corner', [[1, 'N', 0]]],
    ['in the far corner', [[8, 'S', 11]]],
    ['two sharing the middle', [[2, 'S'], [7, 'N']]],
    ['two side by side on the edge', [[8, 'S', 1], [8, 'S', 9]]],
  ] as const)('never move: %s', (_name, lines) => {
    const small = withStations(lines);
    for (const from of [0, 1, 2]) {
      // A town first seen on rung `from` stays put on every bigger one.
      const before = grownLayout(small, from);
      for (let step = from + 1; step <= 3; step += 1) {
        const after = grownLayout(before, step);
        for (const count of [1, 2, 3, 7, 9, 10]) {
          const now = townThings(after, count);
          expect(now, `rung ${from} to ${step}, ${count} trips`).toEqual(expect.arrayContaining(townThings(before, count)));
        }
      }
    }
  });

  it('never move for a station first built out on the new grass', () => {
    const bare = grownLayout(newRailwayLayout(), 1);
    const run = Array.from({ length: 5 }, (_, n) => ({ id: `q${n}`, kind: 'straight' as const, col: n, row: 0, rotation: 0 as const }));
    const built: Layout = { ...bare, pieces: run, structures: [{ id: 'station-1', kind: 'station', name: 'New', pieceIds: run.map((p) => p.id), side: 'S' }] };
    for (const step of [2, 3]) expect(townThings(grownLayout(built, step), 10)).toEqual(expect.arrayContaining(townThings(built, 10)));
  });
});
