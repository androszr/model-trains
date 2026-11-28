import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET as O, reservedZones, sampleLayout } from '../layouts/sample';
import { traceLoops } from './connectivity';
import { pieceLength } from './geometry';
import { forecourtCells, forecourtClear, forecourtHasStreet, spanContains, stationCells, stationRun, stationSpan, stationsOf, trainAtPlatform } from './stations';
import { circle, makeLayout } from './testLayouts';
import type { Station, TrackPiece } from './types';

const station1 = (): Station => {
  const found = stationsOf(sampleLayout).find((s) => s.id === 'station-1');
  if (!found) throw new Error('no station-1');
  return found;
};
const straight = (id: string, col: number, row: number): TrackPiece => ({ id, kind: 'straight', col, row, rotation: 0 });
const byId = new Map(sampleLayout.pieces.map((p) => [p.id, p]));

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

describe('stationSpan', () => {
  it('measures the platform as eight cells of the loop, in travel order', () => {
    const span = stationSpan(sampleLayout, station1());
    expect(span).toBeDefined();
    if (!span) return;
    expect(span.length).toBeCloseTo(8, 9);
    expect(span.end - span.start).toBeCloseTo(8, 9);
    const loop = traceLoops(sampleLayout)[0] ?? [];
    const at = loop.indexOf(span.pieceIds[0] ?? '');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(loop.slice(at, at + 8)).toEqual(span.pieceIds);
    expect(new Set(span.pieceIds)).toEqual(new Set(reservedZones.station.pieceIds));
    const before = loop.slice(0, at).reduce((sum, id) => sum + pieceLength(byId.get(id) as TrackPiece), 0);
    expect(span.start).toBeCloseTo(before, 9);
  });

  it('is undefined when the run is not on a loop', () => {
    const layout = makeLayout([straight('a', 0, 1), straight('b', 1, 1)], 4, 4);
    expect(stationSpan(layout, { id: 'st', kind: 'station', name: 'x', pieceIds: ['a', 'b'], side: 'S' })).toBeUndefined();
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
    expect(spanContains(span, 14, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('trainAtPlatform', () => {
  const span = stationSpan(sampleLayout, station1());
  const loop = traceLoops(sampleLayout)[0]?.reduce((sum, id) => sum + pieceLength(byId.get(id) as TrackPiece), 0) ?? 0;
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
  it('holds for a platform that wraps past the start of the loop', () => {
    expect(trainAtPlatform({ start: 38, end: 43 }, 41, 39, 40)).toBe(true);
    expect(trainAtPlatform({ start: 38, end: 43 }, 1, 39, 40)).toBe(true);
    expect(trainAtPlatform({ start: 38, end: 43 }, 5, 39, 40)).toBe(false);
  });
});
