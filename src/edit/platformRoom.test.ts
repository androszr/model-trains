import { describe, expect, it } from 'vitest';
import { makeLayout } from '../track/testLayouts';
import type { Layout, TrackPiece } from '../track/types';
import { freePlatformSquare } from './platformRoom';

/** A west-east line on row 4 from column 1, its pieces `s-1` on. */
const line = (length: number): TrackPiece[] => Array.from({ length }, (_, i) => ({ id: `s-${i + 1}`, kind: 'straight', col: 1 + i, row: 4, rotation: 0 }));

const withStation = (length: number, pieceIds: string[], extra: Partial<Layout> = {}): Layout => ({
  ...makeLayout(line(length), 14, 10),
  structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds, side: 'N' }],
  ...extra,
});

const idsOf = (layout: Layout | undefined): string[] | undefined => layout?.structures?.[0]?.pieceIds;

describe('freePlatformSquare', () => {
  it('takes the end square off a platform that stays three long, keeping the station', () => {
    const start = withStation(8, ['s-2', 's-3', 's-4', 's-5']);
    const copy = structuredClone(start);
    const freed = freePlatformSquare(start, 's-5');
    expect(freed?.how).toBe('shorter');
    expect(freed?.layout.structures).toEqual([{ id: 'st', kind: 'station', name: 'Halt', pieceIds: ['s-2', 's-3', 's-4'], side: 'N' }]);
    expect(freed?.layout.pieces).toBe(start.pieces);
    expect(start).toEqual(copy);
  });

  it('slides a platform of three one square away, from either end', () => {
    const start = withStation(8, ['s-3', 's-4', 's-5']);
    const fromEast = freePlatformSquare(start, 's-5');
    expect(fromEast?.how).toBe('moved');
    expect(idsOf(fromEast?.layout)).toEqual(['s-2', 's-3', 's-4']);
    expect(idsOf(freePlatformSquare(start, 's-3')?.layout)).toEqual(['s-4', 's-5', 's-6']);
  });

  it('gives nothing with nowhere to slide, for a middle square, or for a square of no station', () => {
    expect(freePlatformSquare(withStation(3, ['s-1', 's-2', 's-3']), 's-3')).toBeNull();
    const start = withStation(8, ['s-2', 's-3', 's-4', 's-5']);
    expect(freePlatformSquare(start, 's-3')).toBeNull();
    expect(freePlatformSquare(start, 's-8')).toBeNull();
    expect(freePlatformSquare(start, 'nothing')).toBeNull();
  });

  it('does not slide onto ground the checker refuses', () => {
    const house = { id: 'b-1', kind: 'building' as const, col: 2, row: 3 };
    const start = withStation(8, ['s-3', 's-4', 's-5'], { scenery: [house] });
    expect(freePlatformSquare(start, 's-5')).toBeNull();
  });
});
