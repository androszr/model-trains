import { describe, expect, it } from 'vitest';
import { forecourtCells, stationCells, stationsOf } from './stations';
import { must } from './testLayouts';
import { MAX_LINE_WORDS, MAX_TOWN_COUNT, NO_ROOM_LINE, planTown, planTowns, TOWN_REACH, TOWN_STEPS, townNews, townNext, townSquares, type TownPlan } from './town';
import type { Layout, Station, TrackPiece } from './types';

const straight = (col: number, row = 4): TrackPiece => ({ id: `straight-${col}-${row}`, kind: 'straight', col, row, rotation: 0 });
const station = (id: string, cols: number[], row = 4): Station => ({ id, kind: 'station', name: 'North', pieceIds: cols.map((c) => `straight-${c}-${row}`), side: 'S' });

const layout = (extra: Partial<Layout> = {}): Layout => ({
  version: 1,
  name: 'town',
  // Not a prize size: there the order also keeps to what a smaller table held (`growTable.test.ts`).
  board: { cols: 22, rows: 12 },
  pieces: [4, 5, 6].map((c) => straight(c)),
  scenery: [],
  structures: [station('station-1', [4, 5, 6])],
  ...extra,
});

const first = (table: Layout): Station => must(stationsOf(table)[0]);
const key = (c: { col: number; row: number }): string => `${c.col},${c.row}`;
const plan = (count: number, table = layout()): TownPlan => planTown(table, first(table), count);
const kinds = (p: TownPlan, step: number): string[] => p.items.filter((i) => i.step === step).map((i) => i.kind);
const squaresUsed = (p: TownPlan): Set<string> => new Set(p.items.map(key));
/** Fills every town square but the first `free`. */
const crowded = (free: number): Layout => {
  const squares = townSquares(layout(), first(layout()));
  return layout({ scenery: squares.slice(free).map((c, i) => ({ id: `tree-${i}`, kind: 'tree' as const, col: c.col, row: c.row })) });
};

describe('planTown', () => {
  it('brings the ten steps in order, each with its squares', () => {
    const big = plan(10);
    expect(big).toMatchObject({ drawn: 10, waiting: false, count: 10 });
    expect(TOWN_STEPS).toHaveLength(10);
    expect(kinds(big, 1)).toEqual(['house']);
    expect(kinds(big, 2)).toEqual(['house']);
    expect(kinds(big, 3)).toEqual(['windmill']);
    expect(kinds(big, 4)).toEqual(['lamp', 'lamp', 'lamp', 'lamp']);
    expect(kinds(big, 5)).toEqual(['fence', 'fence', 'fence', 'fence']);
    expect(kinds(big, 6)).toEqual(['person', 'person', 'person', 'person']);
    expect(kinds(big, 7)).toEqual(['tree', 'tree', 'tree']);
    expect(kinds(big, 8)).toEqual(['car', 'car']);
    expect(kinds(big, 9)).toEqual(['house', 'house']);
    expect(kinds(big, 10)).toEqual(['banner']);
    // Two houses, the windmill, the trees and the second row's two.
    expect(squaresUsed(big).size).toBe(6);
    expect(new Set(big.items.map((i) => i.id)).size).toBe(big.items.length);
    expect(plan(10)).toEqual(big);
  });

  it('is a prefix of itself as the count rises, and stops growing after ten', () => {
    expect(plan(0)).toMatchObject({ drawn: 0, waiting: false, items: [] });
    expect(plan(1).items.map((i) => i.kind)).toEqual(['house']);
    expect(plan(3).items.map((i) => i.kind)).toEqual(['house', 'house', 'windmill']);
    expect(plan(10).items.slice(0, 3)).toEqual(plan(3).items);
    expect(plan(11).items).toEqual(plan(10).items);
    expect(plan(MAX_TOWN_COUNT)).toMatchObject({ count: MAX_TOWN_COUNT, drawn: 10, waiting: false });
    expect(plan(MAX_TOWN_COUNT + 5).count).toBe(MAX_TOWN_COUNT);
  });

  it('starts on the platform side, within reach, never on the forecourt, track, road, scenery or hill', () => {
    const table = layout({
      road: [{ id: 'road-1', kind: 'straight', col: 3, row: 5, rotation: 1 }],
      scenery: [{ id: 'tree-1', kind: 'tree', col: 7, row: 5 }],
      hill: { id: 'hill-1', footprint: { col: 2, row: 6, cols: 3, rows: 2 }, height: 1, tunnel: { pieceIds: [] } },
    });
    const squares = townSquares(table, first(table));
    const taken = new Set([...table.pieces, ...stationCells(table, first(table)), ...forecourtCells(table, first(table)), ...table.scenery, ...(table.road ?? [])].map(key));
    for (let col = 2; col < 5; col += 1) for (let row = 6; row < 8; row += 1) taken.add(`${col},${row}`);
    for (const square of squares) {
      expect(taken.has(key(square))).toBe(false);
      expect(Math.min(...stationCells(table, first(table)).map((c) => Math.max(Math.abs(c.col - square.col), Math.abs(c.row - square.row))))).toBeLessThanOrEqual(TOWN_REACH);
    }
    const sides = squares.map((c) => (c.row > 4 ? 0 : 1));
    expect(sides).toEqual([...sides].sort());
    expect(must(plan(1, table).items[0]).row).toBeGreaterThan(4);
  });

  it('faces the station from either side of the track', () => {
    const near = plan(6);
    // Only squares across the track are free: the same town, turned round.
    const far = plan(6, layout({ scenery: townSquares(layout(), first(layout())).filter((c) => c.row >= 4).map((c, i) => ({ id: `tree-${i}`, kind: 'tree' as const, col: c.col, row: c.row })) }));
    expect(far.drawn).toBe(6);
    for (const [town, towards, back] of [[near, -1, 'S'], [far, 1, 'N']] as const) {
      const house = must(town.items[0]);
      expect(Math.sign(4 - house.row)).toBe(towards);
      expect(Math.round(Math.cos(house.yaw))).toBe(towards);
      const door = must(town.items.find((i) => i.kind === 'person' && i.col === house.col && i.row === house.row));
      expect(Math.sign(door.z - house.z)).toBe(towards);
      expect(must(town.items.find((i) => i.kind === 'fence')).side).toBe(back);
    }
  });

  it('gives each square to one station, so growing one never moves the other', () => {
    const table = layout({
      pieces: [4, 5, 6, 8, 9, 10].map((c) => straight(c)),
      structures: [station('station-1', [4, 5, 6]), station('station-2', [8, 9, 10])],
    });
    const [a, b] = stationsOf(table).map((s) => townSquares(table, s).map(key));
    expect(a?.filter((k) => b?.includes(k))).toEqual([]);
    const small = planTowns(table, { 'station-1': 1, 'station-2': 10 });
    const big = planTowns(table, { 'station-1': 10, 'station-2': 10 });
    expect(big[1]).toEqual(small[1]);
    expect(planTowns(table, { 'station-1': 2 })[1]).toMatchObject({ count: 0, items: [] });
  });

  it('waits with no free square and keeps the count; with one, only the first step stands', () => {
    expect(plan(3, crowded(0))).toMatchObject({ count: 3, drawn: 0, waiting: true, items: [] });
    const one = plan(5, crowded(1));
    expect(one).toMatchObject({ count: 5, drawn: 1, waiting: true });
    expect(one.items).toHaveLength(1);
    // The second row takes two squares or none: with five free it waits with everything after it.
    expect(plan(10, crowded(5))).toMatchObject({ drawn: 8, waiting: true });
    expect(plan(10, crowded(6))).toMatchObject({ drawn: 10, waiting: false });
  });

  it('draws nothing for a broken run, and ignores a count for a station that is not there', () => {
    const broken = layout({ structures: [station('station-1', [4, 6])] });
    expect(plan(4, broken)).toMatchObject({ drawn: 0, waiting: false, items: [] });
    expect(planTowns(layout(), { 'station-9': 4 })).toEqual([plan(0)]);
    expect(planTowns(layout({ structures: [] }), { 'station-1': 4 })).toEqual([]);
  });

  it('reads only the counts own keys, whatever a station is called', () => {
    const odd = layout({ structures: [station('__proto__', [4, 5, 6])] });
    expect(planTowns(odd, {})[0]).toMatchObject({ count: 0, items: [] });
    expect(planTowns(odd, Object.fromEntries([['__proto__', 2]]))[0]).toMatchObject({ count: 2, drawn: 2 });
  });

  it('leaves the layout as it was', () => {
    const table = layout();
    const before = JSON.stringify(table);
    planTowns(table, { 'station-1': 10 });
    expect(JSON.stringify(table)).toBe(before);
  });
});

describe('the lines', () => {
  const words = (line: string): number => line.trim().split(/\s+/).length;

  it('say what came and what comes next, in twelve words or fewer', () => {
    expect(townNews('Mill Street', 1, false)).toBe('A new house in Mill Street!');
    expect(townNews('Mill Street', 3, false)).toBe('Mill Street gets a windmill!');
    expect(townNews('Mill Street', 10, false)).toBe('Mill Street is a Big Town!');
    expect(townNews('Mill Street', 11, false)).toBeNull();
    expect(townNews('Mill Street', 4, true)).toBe(NO_ROOM_LINE);
    expect(townNext(1)).toBe('2 more trips for a windmill!');
    expect(townNext(9)).toBe('1 more trip for a Big Town!');
    expect(townNext(10)).toBeNull();
    expect(townNext(0)).toBeNull();
    const long = 'a b c d e f g h i j k l';
    for (let count = 1; count <= 10; count += 1) {
      for (const line of [townNews('Station 1', count, false), townNews(long, count, false), townNext(count)]) {
        if (line) expect(words(line)).toBeLessThanOrEqual(MAX_LINE_WORDS);
      }
      expect(townNews(long, count, false)).toContain('his town');
    }
    expect(words(NO_ROOM_LINE)).toBeLessThanOrEqual(MAX_LINE_WORDS);
  });
});
