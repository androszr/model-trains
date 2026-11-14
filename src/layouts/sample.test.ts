import { describe, expect, it } from 'vitest';
import { LAYOUT_VERSION } from '../track/constants';
import { isSingleClosedLoop, traceLoops } from '../track/connectivity';
import { pieceCenterline, pieceLength } from '../track/geometry';
import type { Point2, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { sampleLayout } from './sample';

const byId = new Map<string, TrackPiece>(sampleLayout.pieces.map((p) => [p.id, p]));
const close = (a: Point2, b: Point2): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 1e-9;

describe('sampleLayout', () => {
  it('passes its own checker', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
  });

  it('is exactly one closed loop of 16 pieces', () => {
    expect(isSingleClosedLoop(sampleLayout)).toBe(true);
    const loops = traceLoops(sampleLayout);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(16);
    expect(new Set(loops[0]).size).toBe(16);
  });

  it('has no gap at any joint when walked in travel order', () => {
    const loop = traceLoops(sampleLayout)[0] ?? [];
    const ends = loop.map((id) => {
      const line = pieceCenterline(byId.get(id) as TrackPiece);
      return [line[0], line[line.length - 1]] as [Point2, Point2];
    });
    ends.forEach(([start, end], i) => {
      const [nextStart, nextEnd] = ends[(i + 1) % ends.length] as [Point2, Point2];
      const prev = ends[(i - 1 + ends.length) % ends.length] as [Point2, Point2];
      // Each piece shares one end with the next piece and its other end with the previous one.
      const sharesNext = [start, end].some((p) => close(p, nextStart) || close(p, nextEnd));
      const sharesPrev = [start, end].some((p) => close(p, prev[0]) || close(p, prev[1]));
      expect(sharesNext, `joint after ${loop[i] ?? '?'}`).toBe(true);
      expect(sharesPrev, `joint before ${loop[i] ?? '?'}`).toBe(true);
    });
  });

  it('is 12 + π cells long', () => {
    const total = sampleLayout.pieces.reduce((sum, p) => sum + pieceLength(p), 0);
    expect(total).toBeCloseTo(12 + Math.PI, 9);
  });

  it('holds at least three trees and two buildings, inside and outside the loop', () => {
    const trees = sampleLayout.scenery.filter((s) => s.kind === 'tree');
    const buildings = sampleLayout.scenery.filter((s) => s.kind === 'building');
    expect(trees.length).toBeGreaterThanOrEqual(3);
    expect(buildings.length).toBeGreaterThanOrEqual(2);
    const inside = (s: { col: number; row: number }): boolean => s.col >= 2 && s.col <= 5 && s.row >= 2 && s.row <= 3;
    expect(sampleLayout.scenery.some(inside)).toBe(true);
    expect(sampleLayout.scenery.some((s) => !inside(s))).toBe(true);
  });

  it('carries the current layout version', () => {
    expect(sampleLayout.version).toBe(LAYOUT_VERSION);
  });
});
