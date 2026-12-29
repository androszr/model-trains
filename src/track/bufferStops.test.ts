import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { bufferStops, roomToBuffer } from './bufferStops';
import { BUFFER_STOP_STAND_OFF } from './constants';
import { bufferStopPlacement } from './geometry';
import { createRoute, ROUTE_LOOKAHEAD } from './route';
import { must, terminusLine, ySiding } from './testLayouts';
import { defaultSettings } from './turnouts';

describe('bufferStops', () => {
  it('stands one at each loose end, placed by bufferStopPlacement', () => {
    const layout = ySiding();
    const stops = bufferStops(layout);
    expect(stops.map((s) => `${s.pieceId}:${s.port}`)).toEqual(['ys-0:W', 'ys-11:E', 'ys-s-3:S']);
    for (const stop of stops) {
      const piece = must(layout.pieces.find((p) => p.id === stop.pieceId));
      const placed = must(bufferStopPlacement(piece, stop.port));
      expect(stop.point).toEqual(placed.point);
      expect(stop.heading).toBeCloseTo(Math.atan2(-placed.tangent.z, placed.tangent.x), 12);
    }
  });

  it('has none on the shipped table', () => {
    expect(bufferStops(sampleLayout)).toEqual([]);
  });
});

describe('roomToBuffer', () => {
  const layout = terminusLine();
  const settings = defaultSettings(layout);
  const make = () => must(createRoute(layout, settings, { start: { pieceId: 'tl-0', entry: 'W' }, margin: ROUTE_LOOKAHEAD }));
  /** The engine's distance after walking it along in whole-cell steps, trimming the window behind as the game does. */
  const walk = (route: ReturnType<typeof make>, to: number): number => {
    let at = route.advance(0, 0, settings, 0.25, 0.25).distance;
    for (let i = 0; i < 100 && at < to - 1e-9; i += 1) at = route.advance(at, Math.min(1, to - at), settings, 0.25, 0.25).distance;
    return at;
  };

  it('is infinite for a heading whose rails do not end in view', () => {
    // The line is only 18 long and the game's lookahead 16, so the train must stand near one end to leave the other out of view.
    const early = make();
    const at = walk(early, 0.4);
    expect(early.endsAhead).toBe(false);
    expect(roomToBuffer(early, at, 0.25, 0.25, 1)).toBe(Infinity);
    const late = make();
    const far = walk(late, 17.5);
    expect(late.endsBehind).toBe(false);
    expect(roomToBuffer(late, far, 0.25, 0.25, -1)).toBe(Infinity);
  });

  it('measures the way to the stand-off at the far end', () => {
    const route = make();
    const at = walk(route, 14);
    expect(route.endsAhead).toBe(true);
    expect(roomToBuffer(route, at, 0.25, 0.25, 1)).toBeCloseTo(route.length - BUFFER_STOP_STAND_OFF - (at + 0.25), 12);
  });

  it('measures the way to the stand-off at the near end when reversing', () => {
    const route = make();
    const at = walk(route, 2);
    expect(route.endsBehind).toBe(true);
    expect(roomToBuffer(route, at, 0.25, 0.25, -1)).toBeCloseTo(at - 0.25 - BUFFER_STOP_STAND_OFF, 12);
  });

  it('is negative inside the stand-off and infinite for non-finite input', () => {
    const route = make();
    const at = walk(route, 17.7);
    expect(roomToBuffer(route, at, 0.25, 0.25, 1)).toBeLessThan(0);
    expect(roomToBuffer(route, Number.NaN, 0.25, 0.25, 1)).toBe(Infinity);
  });
});
