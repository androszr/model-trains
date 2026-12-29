import { describe, expect, it } from 'vitest';
import { passingLoop as passingLoopIds, sampleLayout } from '../layouts/sample';
import { traceLoops } from './connectivity';
import { pieceLength } from './geometry';
import { runAlong, stationAlong, walkMainRoute } from './mainRoute';
import { buildLoopPath } from './path';
import { routeStart, type RouteStart } from './route';
import { stationRun, stationsOf } from './stations';
import { makeLayout, must, openLine, oval } from './testLayouts';
import type { TrackPiece } from './types';

const startOf = (layout: Parameters<typeof routeStart>[0]): RouteStart => must(routeStart(layout));

/** The loop's own measure of a station run, as the loop-based span did before. */
function loopSpan(layout: Parameters<typeof routeStart>[0], ids: readonly string[]): { start: number; end: number } {
  const loop = must(buildLoopPath(layout));
  const at = loop.pieceIds.findIndex((id, i) => ids.includes(id) && !ids.includes(loop.pieceIds[(i - 1 + loop.pieceIds.length) % loop.pieceIds.length] ?? ''));
  const start = must(loop.starts[at]);
  const length = ids.reduce((sum, id) => sum + pieceLength(must(layout.pieces.find((p) => p.id === id))), 0);
  return { start, end: start + length };
}

describe('walkMainRoute on a loop', () => {
  it('is closed and equals the loop on an oval', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    const main = walkMainRoute(layout, startOf(layout));
    const loop = must(buildLoopPath(layout));
    expect(main.closed).toBe(true);
    expect(main.pieceIds).toEqual(must(traceLoops(layout)[0]));
    expect(main.length).toBe(loop.length);
    loop.pieceIds.forEach((id, i) => expect(main.starts.get(id)).toBe(loop.starts[i]));
  });

  it('equals the loop on the sample, and leaves the siding out', () => {
    const main = walkMainRoute(sampleLayout, startOf(sampleLayout));
    const loop = must(buildLoopPath(sampleLayout));
    expect(main.closed).toBe(true);
    expect(main.pieceIds).toEqual([...loop.pieceIds]);
    expect(main.length).toBe(loop.length);
    loop.pieceIds.forEach((id, i) => expect(main.starts.get(id)).toBe(loop.starts[i]));
    for (const id of passingLoopIds.sidingIds) expect(main.starts.has(id)).toBe(false);
  });

  it('puts every sample station where the loop measure put it, to the bit', () => {
    for (const station of stationsOf(sampleLayout)) {
      const ids = must(stationRun(sampleLayout, station)).map((p) => p.id);
      const old = loopSpan(sampleLayout, ids);
      const along = must(stationAlong(sampleLayout, station));
      expect(along.start).toBe(old.start);
      expect(along.end).toBe(old.end);
      expect(along.length).toBe(ids.length);
    }
  });

  it('is never closed from a piece the walk cannot leave, and never throws on junk', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    expect(walkMainRoute(layout, { pieceId: 'nope', entry: 'W' })).toMatchObject({ pieceIds: [], length: 0, closed: false });
    expect(() => walkMainRoute(layout, { pieceId: 'o-top-1', entry: 'N' })).not.toThrow();
  });
});

describe('runAlong', () => {
  it('is undefined for a missing piece or a run that is not consecutive', () => {
    const layout = openLine();
    const main = walkMainRoute(layout, { pieceId: 'l-0', entry: 'W' });
    expect(runAlong(main, layout, ['l-3', 'nope'])).toBeUndefined();
    expect(runAlong(main, layout, ['l-3', 'l-5'])).toBeUndefined();
    expect(runAlong(main, layout, [])).toBeUndefined();
  });

  it('puts a run that straddles the walk start after the gap, running past the lap', () => {
    const layout = makeLayout(oval(0, 0, 3), 5, 2);
    const main = walkMainRoute(layout, startOf(layout));
    const ids = [must(main.pieceIds[main.pieceIds.length - 1]), must(main.pieceIds[0])];
    const along = must(runAlong(main, layout, ids));
    expect(along.pieceIds).toEqual(ids);
    expect(along.start).toBe(main.starts.get(ids[0] as string));
    expect(along.end).toBeGreaterThan(main.length);
  });
});

describe('on an open line', () => {
  const layout = openLine();
  const station = must(stationsOf(layout)[0]);

  it('starts at the station, and places the station along the route from there', () => {
    expect(routeStart(layout)).toEqual({ pieceId: 'l-3', entry: 'W' });
    expect(stationAlong(layout, station)).toBeDefined();
  });

  it('walks from the west end: not closed, ten long, pieces starting at 0 to 9', () => {
    const main = walkMainRoute(layout, { pieceId: 'l-0', entry: 'W' });
    expect(main.closed).toBe(false);
    expect(main.length).toBe(10);
    for (let i = 0; i < 10; i += 1) expect(main.starts.get(`l-${i}`)).toBe(i);
  });

  it('gives the pieces behind the start negative starts', () => {
    const main = walkMainRoute(layout, { pieceId: 'l-5', entry: 'W' });
    expect(main.closed).toBe(false);
    expect(main.length).toBe(10);
    expect(main.starts.get('l-5')).toBe(0);
    expect(main.starts.get('l-4')).toBe(-1);
    expect(main.starts.get('l-0')).toBe(-5);
    expect(main.starts.get('l-9')).toBe(4);
    expect(main.pieceIds[0]).toBe('l-0');
    expect(stationAlong(layout, station, { pieceId: 'l-5', entry: 'W' })).toMatchObject({ start: -2, end: 2 });
  });

  it('measures the station as the four pieces from 3 to 7, and the crossing piece as 8 to 9', () => {
    const start = { pieceId: 'l-0', entry: 'W' } as const;
    expect(stationAlong(layout, station, start)).toEqual({ pieceIds: ['l-3', 'l-4', 'l-5', 'l-6'], start: 3, end: 7, length: 4 });
    const main = walkMainRoute(layout, start);
    expect(runAlong(main, layout, ['l-8'])).toMatchObject({ start: 8, end: 9 });
  });

  it('records the edge a forward train enters each piece by, behind the start as well as ahead', () => {
    const fromMiddle = walkMainRoute(layout, { pieceId: 'l-5', entry: 'W' });
    for (let i = 0; i < 10; i += 1) expect(fromMiddle.entries.get(`l-${i}`)).toBe('W');
    const fromEast = walkMainRoute(layout, { pieceId: 'l-5', entry: 'E' });
    for (let i = 0; i < 10; i += 1) expect(fromEast.entries.get(`l-${i}`)).toBe('E');
  });

  it('walks east to west when entered from the east', () => {
    const main = walkMainRoute(layout, { pieceId: 'l-9', entry: 'E' });
    expect(main.starts.get('l-9')).toBe(0);
    expect(main.starts.get('l-0')).toBe(9);
    expect(main.length).toBe(10);
    expect(stationAlong(layout, station, { pieceId: 'l-9', entry: 'E' })).toMatchObject({ pieceIds: ['l-6', 'l-5', 'l-4', 'l-3'], start: 3, end: 7 });
  });

  it('stops at a break in the line', () => {
    const broken: TrackPiece[] = openLine().pieces.filter((p) => p.id !== 'l-5');
    const main = walkMainRoute(makeLayout(broken, 12, 4), { pieceId: 'l-0', entry: 'W' });
    expect(main.pieceIds).toEqual(['l-0', 'l-1', 'l-2', 'l-3', 'l-4']);
    expect(main.length).toBe(5);
  });
});
