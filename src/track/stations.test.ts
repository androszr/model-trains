import { describe, expect, it } from 'vitest';
import { stationsBeside } from './stations';
import { LAYOUT_OFFSET as O, reservedZones, sampleLayout } from '../layouts/sample';
import { stationAlong, walkMainRoute } from './mainRoute';
import { routeStart } from './route';
import { acrossSides, forecourtCells, forecourtClear, forecourtHasStreet, spanContains, stationAt, stationCells, stationRun, stationsOf, straightRunThrough, trainAtPlatform } from './stations';
import { circle, makeLayout, must, terminusLine } from './testLayouts';
import type { Station, TrackPiece } from './types';

const station1 = (): Station => {
  const found = stationsOf(sampleLayout).find((s) => s.id === 'station-1');
  if (!found) throw new Error('no station-1');
  return found;
};
const straight = (id: string, col: number, row: number): TrackPiece => ({ id, kind: 'straight', col, row, rotation: 0 });

describe('stationsOf', () => {
  it('is empty for a layout without structures, and keeps only stations', () => {
    expect(stationsOf(makeLayout(circle(0, 0)))).toEqual([]);
    const st: Station = { id: 'st', kind: 'station', name: 'x', pieceIds: [], side: 'S' };
    const other = { id: 'k', kind: 'kiosk' } as unknown as Station;
    expect(stationsOf(makeLayout([], 4, 4, [], [st, other]))).toEqual([st]);
  });
});

describe('stationRun', () => {
  it('orders the sample station on the eight reserved straights by column', () => {
    const run = stationRun(sampleLayout, station1());
    expect(run?.map((p) => p.id)).toEqual(Array.from({ length: 8 }, (_, i) => `s-north-${8 + i}`));
    expect(run?.map((p) => p.id)).toEqual([...reservedZones.station.pieceIds]);
  });

  it('is undefined for a broken run', () => {
    const layout = makeLayout([straight('a', 0, 1), straight('b', 2, 1)], 4, 4);
    expect(stationRun(layout, { id: 'st', kind: 'station', name: 'x', pieceIds: ['b', 'a'], side: 'S' })).toBeUndefined();
    expect(stationRun(layout, { id: 'st', kind: 'station', name: 'x', pieceIds: ['a', 'missing'], side: 'S' })).toBeUndefined();
  });
});

describe('stationCells', () => {
  it('lists the platform squares just south of the run', () => {
    expect(stationCells(sampleLayout, station1())).toEqual(Array.from({ length: 8 }, (_, i) => ({ col: 8 + i + O.col, row: 2 + O.row })));
  });
});

describe('forecourt', () => {
  it('forecourtCells lists the row beyond the platform for the sample station', () => {
    expect(forecourtCells(sampleLayout, station1())).toEqual(Array.from({ length: 8 }, (_, i) => ({ col: 8 + O.col + i, row: 3 + O.row })));
  });

  it('forecourtClear is true for the sample station', () => {
    expect(forecourtClear(sampleLayout, station1())).toBe(true);
  });

  it('forecourtClear is false with a tree in the forecourt', () => {
    const layout = { ...sampleLayout, scenery: [...sampleLayout.scenery, { id: 'tree-x', kind: 'tree' as const, col: 10 + O.col, row: 3 + O.row }] };
    expect(forecourtClear(layout, station1())).toBe(false);
  });

  it('forecourtClear is false with a road piece in the forecourt', () => {
    const road = [...(sampleLayout.road ?? []), { id: 'road-x', kind: 'straight' as const, col: 12 + O.col, row: 3 + O.row, rotation: 0 as const }];
    expect(forecourtClear({ ...sampleLayout, road }, station1())).toBe(false);
  });

  it('forecourtClear stays true with a sidewalked street in the forecourt', () => {
    const street = (sampleLayout.road ?? []).filter((p) => p.row === 3 + O.row && p.sidewalks === true);
    expect(street.length).toBeGreaterThanOrEqual(8);
    expect(forecourtClear(sampleLayout, station1())).toBe(true);
  });

  it('forecourtHasStreet is true for the sample station street', () => {
    expect(forecourtHasStreet(sampleLayout, station1())).toBe(true);
  });

  it('forecourtHasStreet is false, and the forecourt blocked, when the street covers only part of the front', () => {
    const road = (sampleLayout.road ?? []).filter((p) => !(p.row === 3 + O.row && p.col === 12 + O.col));
    expect(forecourtHasStreet({ ...sampleLayout, road }, station1())).toBe(false);
    expect(forecourtClear({ ...sampleLayout, road }, station1())).toBe(false);
  });

  it('forecourtHasStreet is false for a sidewalked road running across the forecourt', () => {
    const road = (sampleLayout.road ?? []).map((p) => (p.row === 3 + O.row && p.col === 12 + O.col ? { ...p, rotation: 1 as const } : p));
    expect(forecourtHasStreet({ ...sampleLayout, road }, station1())).toBe(false);
    expect(forecourtClear({ ...sampleLayout, road }, station1())).toBe(false);
  });

  it('forecourtClear is false when the forecourt falls off the board', () => {
    const layout = makeLayout([straight('a', 0, 3), straight('b', 1, 3)], 4, 4);
    const st: Station = { id: 'st', kind: 'station', name: 'x', pieceIds: ['a', 'b'], side: 'S' };
    expect(forecourtClear(layout, st)).toBe(false);
  });

  it('forecourt helpers give [] and false for a broken run', () => {
    const layout = makeLayout([straight('a', 0, 1), straight('b', 2, 1)], 4, 4);
    const st: Station = { id: 'st', kind: 'station', name: 'x', pieceIds: ['a', 'b'], side: 'S' };
    expect(forecourtCells(layout, st)).toEqual([]);
    expect(forecourtClear(layout, st)).toBe(false);
  });

  it('forecourtClear is false with the hill over the forecourt', () => {
    const hill = { id: 'h', footprint: { col: 10 + O.col, row: 3 + O.row, cols: 2, rows: 2 }, height: 1, tunnel: { pieceIds: [] } };
    expect(forecourtClear({ ...sampleLayout, hill }, station1())).toBe(false);
  });

  it('forecourtClear is false when another station platform lies on the forecourt row', () => {
    const other: Station = { id: 'other', kind: 'station', name: 'y', pieceIds: ['o1', 'o2'], side: 'S' };
    const pieces = [...sampleLayout.pieces, straight('o1', 10 + O.col, 2 + O.row), straight('o2', 11 + O.col, 2 + O.row)];
    // The other run's platform squares are (10..11, 3) before the layout offset, which are station-1's forecourt.
    const layout = { ...sampleLayout, pieces, structures: [...(sampleLayout.structures ?? []), other] };
    expect(forecourtClear(layout, station1())).toBe(false);
  });
});

describe('spanContains', () => {
  const span = { start: 10, end: 18 };
  it('is true inside and at both ends', () => {
    expect(spanContains(span, 14, 40)).toBe(true);
    expect(spanContains(span, 10, 40)).toBe(true);
    expect(spanContains(span, 18, 40)).toBe(true);
  });
  it('is false outside', () => {
    expect(spanContains(span, 9.99, 40)).toBe(false);
    expect(spanContains(span, 18.01, 40)).toBe(false);
  });
  it('wraps a negative or over-long distance into the loop', () => {
    expect(spanContains(span, 54, 40)).toBe(true);
    expect(spanContains({ start: 0, end: 3 }, -1, 40)).toBe(false);
    expect(spanContains({ start: 37, end: 40 }, -1, 40)).toBe(true);
  });
  it('covers both halves of a span that runs past the loop end', () => {
    const wrapped = { start: 38, end: 43 };
    expect(spanContains(wrapped, 39, 40)).toBe(true);
    expect(spanContains(wrapped, 2, 40)).toBe(true);
    expect(spanContains(wrapped, 4, 40)).toBe(false);
  });
  it('is false for non-finite input or an empty loop', () => {
    expect(spanContains(span, Number.NaN, 40)).toBe(false);
    expect(spanContains(span, 14, 0)).toBe(false);
    expect(spanContains(span, 14, Number.NaN)).toBe(false);
    expect(spanContains(span, Number.POSITIVE_INFINITY)).toBe(false);
  });
  it('with no loop length is a plain inclusive range, no wrap', () => {
    expect(spanContains({ start: 10, end: 18 }, 10)).toBe(true);
    expect(spanContains({ start: 10, end: 18 }, 18)).toBe(true);
    expect(spanContains({ start: 10, end: 18 }, 14)).toBe(true);
    expect(spanContains({ start: 10, end: 18 }, 9.99)).toBe(false);
    expect(spanContains({ start: 10, end: 18 }, 18.01)).toBe(false);
    expect(spanContains({ start: 10, end: 18 }, 54)).toBe(false);
    expect(spanContains({ start: 10, end: 18 }, Number.NaN)).toBe(false);
    expect(spanContains({ start: Number.NaN, end: 18 }, 12)).toBe(false);
  });
});

describe('trainAtPlatform', () => {
  const begin = routeStart(sampleLayout);
  const span = stationAlong(sampleLayout, station1(), begin);
  const loop = begin ? walkMainRoute(sampleLayout, begin).length : 0;
  it('is true when both ends are within the platform', () => {
    expect(trainAtPlatform({ start: 10, end: 18 }, 16, 11, 40)).toBe(true);
  });
  it('is false when only the front or only the rear is within it', () => {
    expect(trainAtPlatform({ start: 10, end: 18 }, 16, 9, 40)).toBe(false);
    expect(trainAtPlatform({ start: 10, end: 18 }, 19, 12, 40)).toBe(false);
  });
  it('is the same either way round', () => {
    expect(trainAtPlatform({ start: 10, end: 18 }, 11, 16, 40)).toBe(true);
    expect(trainAtPlatform({ start: 10, end: 18 }, 9, 16, 40)).toBe(false);
  });
  it('holds for the sample station: a short train inside, the same train a cell early outside', () => {
    if (!span) throw new Error('no span');
    expect(trainAtPlatform(span, span.start + 1.5, span.start + 0.1, loop)).toBe(true);
    expect(trainAtPlatform(span, span.start - 0.5, span.start - 1.9, loop)).toBe(false);
  });
  it('with no loop length counts a train inside the span, either way round, and none half out', () => {
    expect(trainAtPlatform({ start: 10, end: 18 }, 16, 11)).toBe(true);
    expect(trainAtPlatform({ start: 10, end: 18 }, 11, 16)).toBe(true);
    expect(trainAtPlatform({ start: 10, end: 18 }, 19, 12)).toBe(false);
    expect(trainAtPlatform({ start: 10, end: 18 }, 16, 9)).toBe(false);
  });
  it('holds for a platform that wraps past the start of the loop', () => {
    expect(trainAtPlatform({ start: 38, end: 43 }, 41, 39, 40)).toBe(true);
    expect(trainAtPlatform({ start: 38, end: 43 }, 1, 39, 40)).toBe(true);
    expect(trainAtPlatform({ start: 38, end: 43 }, 5, 39, 40)).toBe(false);
  });
});

describe('stationsBeside', () => {
  const places = [
    { id: 'a', spans: [{ start: 0, end: 4 }] },
    { id: 'b', spans: [{ start: 6, end: 10 }, { start: 20, end: 24 }] },
  ];

  it('names a station once however many points fall on it', () => {
    expect(stationsBeside(places, [1, 2, 3])).toEqual(['a']);
  });

  it('keeps places order and ignores spans no point is in', () => {
    expect(stationsBeside(places, [22, 1, 5])).toEqual(['a', 'b']);
    expect(stationsBeside(places, [5, 15])).toEqual([]);
  });

  it('is empty for no points', () => {
    expect(stationsBeside(places, [])).toEqual([]);
  });
});

describe('acrossSides', () => {
  it('is south then north for a west–east straight and east then west for a north–south one', () => {
    for (const rotation of [0, 2] as const) expect(acrossSides({ kind: 'straight', rotation })).toEqual(['S', 'N']);
    for (const rotation of [1, 3] as const) expect(acrossSides({ kind: 'straight', rotation })).toEqual(['E', 'W']);
  });
});

describe('straightRunThrough', () => {
  const row = (count: number, extra: TrackPiece[] = []): TrackPiece[] => [...Array.from({ length: count }, (_, i) => straight(`r-${i}`, i + 1, 2)), ...extra];

  it('returns all twelve of a twelve-straight line in order, from any piece of it', () => {
    const layout = makeLayout(row(12), 16, 5);
    const pieces = layout.pieces;
    expect(straightRunThrough(layout, must(pieces[5])).map((p) => p.id)).toEqual(pieces.map((p) => p.id));
  });

  it('stops at a curve, at a turnout and at a piece a station names', () => {
    const curve: TrackPiece = { id: 'cv', kind: 'curve', col: 8, row: 2, rotation: 0 };
    const turnout: TrackPiece = { id: 'tn', kind: 'turnout-left', col: 0, row: 2, rotation: 0 };
    const layout = makeLayout([...row(7), curve, turnout], 12, 5);
    expect(straightRunThrough(layout, must(layout.pieces[3])).map((p) => p.id)).toEqual(['r-0', 'r-1', 'r-2', 'r-3', 'r-4', 'r-5', 'r-6']);
    const named = { ...layout, structures: [{ id: 'st', kind: 'station' as const, name: 'S', pieceIds: ['r-2', 'r-3'], side: 'S' as const }] };
    expect(straightRunThrough(named, must(named.pieces[5])).map((p) => p.id)).toEqual(['r-4', 'r-5', 'r-6']);
  });

  it("is empty for a curve, a turnout and a station's own piece", () => {
    const layout = makeLayout([straight('a', 1, 1), { id: 'cv', kind: 'curve', col: 2, row: 1, rotation: 0 }, { id: 'tn', kind: 'turnout-left', col: 3, row: 1, rotation: 0 }], 6, 4, [], [{ id: 'st', kind: 'station', name: 'S', pieceIds: ['a'], side: 'S' }]);
    for (const p of layout.pieces) expect(straightRunThrough(layout, p)).toEqual([]);
  });

  it('runs along a column for a north–south straight', () => {
    const pieces = Array.from({ length: 5 }, (_, i): TrackPiece => ({ id: `v-${i}`, kind: 'straight', col: 2, row: i + 1, rotation: 1 }));
    const layout = makeLayout([...pieces, straight('h', 3, 3)], 6, 8);
    expect(straightRunThrough(layout, must(pieces[2])).map((p) => p.id)).toEqual(pieces.map((p) => p.id));
  });

  it('does not throw on two pieces sharing one square', () => {
    const layout = makeLayout([straight('a', 1, 1), straight('b', 2, 1), straight('b2', 2, 1), straight('c', 3, 1)], 6, 4);
    expect(() => straightRunThrough(layout, must(layout.pieces[0]))).not.toThrow();
    expect(straightRunThrough(layout, must(layout.pieces[0])).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('stationAt', () => {
  it('finds a station by platform square and by track piece, and nothing on grass', () => {
    const layout = terminusLine();
    expect(stationAt(layout, { col: 2, row: 2 })?.id).toBe('st-west');
    expect(stationAt(layout, { col: 8, row: 1 })?.id).toBe('st-mid');
    expect(stationAt(layout, { col: 5, row: 1 })).toBeUndefined();
    expect(stationAt(layout, { col: 0, row: 3 })).toBeUndefined();
  });

  it('picks the right one of two, and a broken station by its named pieces alone', () => {
    const layout = terminusLine();
    expect(stationAt(layout, { col: 17, row: 2 })?.id).toBe('st-east');
    const broken = { ...layout, structures: [{ id: 'br', kind: 'station' as const, name: 'B', pieceIds: ['tl-0', 'tl-5'], side: 'S' as const }] };
    expect(stationAt(broken, { col: 6, row: 1 })?.id).toBe('br');
    expect(stationAt(broken, { col: 6, row: 2 })).toBeUndefined();
  });
});
