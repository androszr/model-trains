import { describe, expect, it } from 'vitest';
import { cellCenter, pieceCenterline } from './geometry';
import { makeLayout, must } from './testLayouts';
import { railwayThumbnail } from './thumbnail';
import type { Layout, TrackPiece } from './types';

const one = (kind: TrackPiece['kind']): Layout => makeLayout([{ id: 'p', kind, col: 2, row: 3, rotation: 0 }], 8, 6);

describe('the small map of a railway', () => {
  it('draws a straight and a curve from the one source of geometry', () => {
    for (const kind of ['straight', 'curve'] as const) {
      const map = railwayThumbnail(one(kind));
      expect(map).toMatchObject({ cols: 8, rows: 6, stations: [] });
      expect(map.lines).toEqual([pieceCenterline({ kind, col: 2, row: 3, rotation: 0 })]);
    }
  });

  it('gives both legs of a turnout', () => {
    const map = railwayThumbnail(one('turnout-left'));
    expect(map.lines).toEqual([
      pieceCenterline({ kind: 'straight', col: 2, row: 3, rotation: 0 }),
      pieceCenterline({ kind: 'curve', col: 2, row: 3, rotation: 3 }),
    ]);
  });

  it('marks each station in the middle of its platform track', () => {
    const pieces = [1, 2, 3].map((col): TrackPiece => ({ id: `s${col}`, kind: 'straight', col, row: 2, rotation: 0 }));
    const layout: Layout = { ...makeLayout(pieces, 8, 6), structures: [{ id: 'station-1', kind: 'station', name: 'Mill', side: 'S', pieceIds: ['s1', 's2', 's3'] }] };
    expect(railwayThumbnail(layout).stations).toEqual([cellCenter(2, 2)]);
    const lost = { ...layout, structures: [{ ...must(layout.structures?.[0]), pieceIds: ['gone'] }] };
    expect(railwayThumbnail(lost).stations).toEqual([]);
  });

  it('gives no lines for an empty table', () => {
    expect(railwayThumbnail(makeLayout([], 16, 10))).toEqual({ cols: 16, rows: 10, lines: [], stations: [] });
  });
});
