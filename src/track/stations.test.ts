import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET as O, reservedZones, sampleLayout } from '../layouts/sample';
import { traceLoops } from './connectivity';
import { pieceLength } from './geometry';
import { stationCells, stationRun, stationSpan, stationsOf } from './stations';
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
