import { describe, expect, it } from 'vitest';
import { stationCells, stationsOf } from '../track/stations';
import { makeLayout, must, oval } from '../track/testLayouts';
import type { Layout, SceneryItem, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { buildStationTap, NEW_TABLE, newRailwayLayout, nextTownName, stationSpotSearch, stationSpots, TOWN_NAMES } from './buildStation';
import { createHistory, pushEdit, undo } from './history';
import { NO_ROOM_NOTE, STATION_HINT } from './station';

const line = (count: number, row = 4): TrackPiece[] => Array.from({ length: count }, (_, i) => ({ id: `p-${i}`, kind: 'straight' as const, col: 2 + i, row, rotation: 0 as const }));
const table = (count: number, scenery: SceneryItem[] = []): Layout => makeLayout(line(count), 16, 10, scenery);
const tap = (layout: Layout, col: number, row = 4) => buildStationTap(layout, { col, row }, null);
const lengthOf = (layout: Layout): number => must(stationsOf(layout)[0]).pieceIds.length;
const house = (col: number, row: number): SceneryItem => ({ id: `building-${col}-${row}`, kind: 'building', col, row });

describe('buildStationTap', () => {
  it('refuses a stretch of two', () => {
    const layout = table(2);
    const out = tap(layout, 2);
    expect(out.layout).toBe(layout);
    expect(out.note).toBe(NO_ROOM_NOTE);
  });
  it.each([
    [3, 3],
    [4, 4],
    [5, 5],
    [9, 5],
  ])('on a stretch of %i builds %i squares, sound', (run, length) => {
    const out = tap(table(run), 4);
    expect(lengthOf(out.layout)).toBe(length);
    expect(out.selected).toBe('station-1');
    expect(validateLayout(out.layout)).toEqual([]);
  });
  it('tries the other side, then refuses with both blocked', () => {
    const north = [2, 3, 4, 5, 6].map((col) => house(col, 3));
    const oneSide = tap(table(5, north), 4);
    expect(must(stationsOf(oneSide.layout)[0]).side).toBe('S');
    const both = table(5, [...north, ...[2, 3, 4, 5, 6].map((col) => house(col, 5))]);
    const out = tap(both, 4);
    expect(out.layout).toBe(both);
    expect(out.note).toBe(NO_ROOM_NOTE);
  });
  it('clears trees on the platform in the same layout, and one Undo brings them back', () => {
    const trees = [3, 4, 5].flatMap((row) => (row === 4 ? [] : [2, 3, 4, 5, 6].map((col) => ({ id: `tree-${col}-${row}`, kind: 'tree' as const, col, row }))));
    const layout = table(5, trees);
    const out = tap(layout, 4);
    const under = stationCells(out.layout, must(stationsOf(out.layout)[0]));
    expect(out.layout.scenery).toHaveLength(trees.length - under.length);
    const history = undo(pushEdit(createHistory(layout), out.layout));
    expect(history.present).toBe(layout);
  });
  it('picks a station instead of building, and hints on bare grass', () => {
    const placed = tap(table(9), 6).layout;
    expect(tap(placed, 6).selected).toBe('station-1');
    expect(tap(placed, 6).layout).toBe(placed);
    expect(buildStationTap(placed, null, null, { pickedId: 'station-1' }).selected).toBe('station-1');
    expect(tap(placed, 0, 0)).toMatchObject({ note: STATION_HINT, selected: null });
  });
  it('never takes a reserved id', () => {
    expect(buildStationTap(table(5), { col: 4, row: 4 }, null, { reserved: ['station-1'] }).selected).toBe('station-2');
  });
});

describe('town names', () => {
  it('start with Mill Street, skip the used ones whatever their case, then number', () => {
    const named = (names: string[]): Layout => ({ ...table(5), structures: names.map((name, i) => ({ id: `s-${i}`, kind: 'station' as const, name, pieceIds: [], side: 'S' as const })) });
    expect(nextTownName(table(5))).toBe('Mill Street');
    expect(nextTownName(named(['mill street']))).toBe('Oak Hill');
    expect(nextTownName(named([...TOWN_NAMES]))).toBe('Station 1');
  });
});

describe('stationSpots', () => {
  it('is exactly the squares a click builds on', () => {
    const layout = makeLayout([...line(2, 1), ...oval(2, 3, 4)], 16, 10);
    const spots = new Set(stationSpots(layout).map((c) => `${c.col},${c.row}`));
    expect(spots.size).toBeGreaterThan(0);
    for (const p of layout.pieces) {
      const builds = stationsOf(tap(layout, p.col, p.row).layout).length === 1;
      expect(spots.has(`${p.col},${p.row}`)).toBe(builds);
    }
    expect(spots.has('2,1')).toBe(false);
  });
});

describe('newRailwayLayout', () => {
  it('is a bare sound 16 x 10 table', () => {
    const layout = newRailwayLayout();
    expect(layout.board).toEqual({ cols: 16, rows: 10 });
    expect(NEW_TABLE).toEqual({ cols: 16, rows: 10 });
    expect(layout.pieces).toEqual([]);
    expect(validateLayout(layout)).toEqual([]);
  });
});

describe('the search for station squares', () => {
  it('stops after each straight, and ends with the same squares', () => {
    const layout = table(8);
    const search = stationSpotSearch(layout);
    let stops = 0;
    let step = search.next();
    for (; !step.done; step = search.next()) stops += 1;
    expect(stops).toBe(8);
    expect(step.value).toEqual(stationSpots(layout));
    expect(step.value.length).toBeGreaterThan(0);
  });
});
