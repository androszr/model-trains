import { describe, expect, it } from 'vitest';
import { circle, makeLayout } from './testLayouts';
import type { IssueCode, Layout, Station, TrackPiece } from './types';
import { validateLayout } from './validate';

const codes = (layout: Layout): IssueCode[] => validateLayout(layout).map((issue) => issue.code);

/**
 * A closed loop `width` × `height` from the north-west corner: curves at the
 * corners, straights `n-<col>` along row 0, `s-<col>` along the bottom row and
 * `w-<row>`/`e-<row>` down the sides.
 */
function ring(width: number, height: number): TrackPiece[] {
  const last = width - 1;
  const bottom = height - 1;
  const pieces: TrackPiece[] = [
    { id: 'c-nw', kind: 'curve', col: 0, row: 0, rotation: 1 },
    { id: 'c-ne', kind: 'curve', col: last, row: 0, rotation: 2 },
    { id: 'c-se', kind: 'curve', col: last, row: bottom, rotation: 3 },
    { id: 'c-sw', kind: 'curve', col: 0, row: bottom, rotation: 0 },
  ];
  for (let col = 1; col < last; col += 1) {
    pieces.push({ id: `n-${col}`, kind: 'straight', col, row: 0, rotation: 0 });
    pieces.push({ id: `s-${col}`, kind: 'straight', col, row: bottom, rotation: 0 });
  }
  for (let row = 1; row < bottom; row += 1) {
    pieces.push({ id: `w-${row}`, kind: 'straight', col: 0, row, rotation: 1 });
    pieces.push({ id: `e-${row}`, kind: 'straight', col: last, row, rotation: 1 });
  }
  return pieces;
}

const station = (pieceIds: string[], side: Station['side'], id = 'st'): Station => ({ id, kind: 'station', name: 'Test', pieceIds, side });
const stationCodes = (layout: Layout): IssueCode[] => codes(layout).filter((c) => c.startsWith('station-'));

describe('validateLayout', () => {
  it('returns nothing for an empty but sound layout', () => {
    expect(validateLayout(makeLayout([]))).toEqual([]);
  });

  it('returns nothing for a closed circle with scenery beside it', () => {
    expect(validateLayout(makeLayout(circle(0, 0), 4, 4, [{ id: 't', kind: 'tree', col: 3, row: 3 }]))).toEqual([]);
  });

  it('reports a board that is not a positive whole size', () => {
    expect(codes(makeLayout([], 0, 4))).toEqual(['board-size']);
    expect(codes(makeLayout([], 2.5, 4))).toEqual(['board-size']);
  });

  it('reports a duplicate id, across pieces and scenery', () => {
    const issues = validateLayout(makeLayout(circle(0, 0), 4, 4, [{ id: 'c-nw', kind: 'tree', col: 3, row: 3 }]));
    expect(issues).toEqual([expect.objectContaining({ code: 'duplicate-id', id: 'c-nw' })]);
  });

  it('reports an unknown piece kind and an unknown scenery kind', () => {
    const layout = makeLayout([{ id: 'x', kind: 'turntable' as never, col: 0, row: 0, rotation: 0 }], 4, 4, [
      { id: 'y', kind: 'castle' as never, col: 3, row: 3 },
    ]);
    expect(codes(layout)).toEqual(['unknown-kind', 'unknown-kind']);
  });

  it('reports a rotation outside 0–3', () => {
    const pieces = circle(0, 0).map((p, i): TrackPiece => (i === 0 ? { ...p, rotation: 5 as never } : p));
    expect(codes(makeLayout(pieces))).toContain('bad-rotation');
  });

  it('reports a piece off the board', () => {
    const issues = validateLayout(makeLayout(circle(3, 0)));
    expect(issues.filter((i) => i.code === 'out-of-bounds').map((i) => i.id).sort()).toEqual(['c-ne', 'c-se']);
  });

  it('rejects a fractional coordinate', () => {
    const pieces = circle(0, 0).map((p, i): TrackPiece => (i === 0 ? { ...p, col: 0.5 } : p));
    expect(validateLayout(makeLayout(pieces))).toContainEqual(expect.objectContaining({ code: 'out-of-bounds', id: 'c-nw' }));
    const scenery = [{ id: 't', kind: 'tree' as const, col: 3, row: 1.25 }];
    expect(codes(makeLayout([], 4, 4, scenery))).toEqual(['scenery-out-of-bounds']);
  });

  it('reports two pieces on one square', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'extra', kind: 'curve', col: 1, row: 1, rotation: 3 }]);
    expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'overlap', id: 'extra' })]);
  });

  it('reports a loose end leading to an empty square or off the board', () => {
    const layout = makeLayout([{ id: 's', kind: 'straight', col: 0, row: 0, rotation: 0 }]);
    const issues = validateLayout(layout);
    expect(issues.map((i) => i.code)).toEqual(['dangling-port', 'dangling-port']);
    expect(issues[0]?.message).toContain('off the edge');
    expect(issues[1]?.message).toContain('empty square');
  });

  it('reports dangling ports for two straights side by side but perpendicular', () => {
    const layout = makeLayout([
      { id: 'a', kind: 'straight', col: 1, row: 1, rotation: 0 },
      { id: 'b', kind: 'straight', col: 2, row: 1, rotation: 1 },
    ]);
    const issues = validateLayout(layout);
    expect(issues.every((i) => i.code === 'dangling-port')).toBe(true);
    expect(issues.some((i) => i.id === 'a' && i.message.includes('does not connect back'))).toBe(true);
  });

  it('reports scenery off the board and scenery on the track', () => {
    const layout = makeLayout(circle(0, 0), 4, 4, [
      { id: 'far', kind: 'tree', col: 9, row: 0 },
      { id: 'on', kind: 'building', col: 1, row: 1 },
    ]);
    expect(validateLayout(layout)).toEqual([
      expect.objectContaining({ code: 'scenery-out-of-bounds', id: 'far' }),
      expect.objectContaining({ code: 'scenery-on-track', id: 'on' }),
    ]);
  });

  it('reports every fault, not just the first', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'c-nw', kind: 'curve', col: 0, row: 0, rotation: 1 }]);
    const found = codes(layout);
    expect(found).toContain('duplicate-id');
    expect(found).toContain('overlap');
  });

  it('does not throw on a layout with zero pieces or a malformed shape', () => {
    expect(() => validateLayout(makeLayout([], 1, 1))).not.toThrow();
    const broken = { version: 1, name: 'x', board: null, pieces: 'nope', scenery: undefined } as unknown as Layout;
    expect(() => validateLayout(broken)).not.toThrow();
    expect(codes(broken)).toEqual(['board-size']);
  });

  describe('stations', () => {
    it('accepts a sound station beside a straight run', () => {
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'S')]))).toEqual([]);
    });

    it('accepts a layout with no structures key at all', () => {
      const layout = makeLayout(ring(4, 3), 4, 4);
      expect('structures' in layout).toBe(false);
      expect(validateLayout(layout)).toEqual([]);
    });

    it('reports a station naming a missing piece', () => {
      const issues = validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'nope'], 'S')]));
      expect(issues).toEqual([expect.objectContaining({ code: 'station-piece', id: 'st' })]);
      expect(issues[0]?.message).toContain('"nope"');
    });

    it('reports a station naming a curve', () => {
      expect(codes(makeLayout(ring(4, 3), 4, 4, [], [station(['c-nw', 'n-1'], 'S')]))).toEqual(['station-piece']);
    });

    it('reports a run with a gap in it', () => {
      expect(codes(makeLayout(ring(5, 3), 5, 4, [], [station(['n-1', 'n-3'], 'S')]))).toEqual(['station-run']);
    });

    it('reports a platform side that runs along the track', () => {
      const issues = validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'E')]));
      expect(issues).toEqual([expect.objectContaining({ code: 'station-run', id: 'st' })]);
      expect(issues[0]?.message).toContain('along the track');
    });

    it('reports a platform square off the board', () => {
      expect(stationCodes(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'N')]))).toEqual([
        'station-out-of-bounds',
        'station-out-of-bounds',
      ]);
    });

    it('reports a platform square on the track', () => {
      expect(stationCodes(makeLayout(ring(4, 2), 4, 4, [], [station(['n-1', 'n-2'], 'S')]))).toEqual([
        'station-on-track',
        'station-on-track',
      ]);
    });

    it('reports an unknown structure kind', () => {
      const kiosk = { ...station(['n-1'], 'S', 'k'), kind: 'kiosk' as never };
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [kiosk]))).toEqual([
        expect.objectContaining({ code: 'unknown-kind', id: 'k' }),
      ]);
    });

    it('reports a station id that clashes with a piece id', () => {
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'S', 'n-1')]))).toEqual([
        expect.objectContaining({ code: 'duplicate-id', id: 'n-1' }),
      ]);
    });

    it('does not throw on a malformed structure', () => {
      const broken = { ...makeLayout(ring(4, 3)), structures: [null, { kind: 'station', pieceIds: 'x', side: 7 }] } as unknown as Layout;
      expect(() => validateLayout(broken)).not.toThrow();
    });
  });
});
