import { describe, expect, it } from 'vitest';
import { isSingleClosedLoop, roadRoute, traceLoops } from './connectivity';
import { circle, makeLayout } from './testLayouts';
import type { RoadPiece } from './types';

describe('traceLoops', () => {
  it('finds the 2 × 2 four-curve circle as one loop in travel order', () => {
    const layout = makeLayout(circle(0, 0));
    // c-nw leaves through its S port, so travel runs anticlockwise from above.
    expect(traceLoops(layout)).toEqual([['c-nw', 'c-sw', 'c-se', 'c-ne']]);
    expect(isSingleClosedLoop(layout)).toBe(true);
  });

  it('finds no loop on an open run of three straights', () => {
    const layout = makeLayout(
      [0, 1, 2].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 0, rotation: 0 as const })),
    );
    expect(traceLoops(layout)).toEqual([]);
    expect(isSingleClosedLoop(layout)).toBe(false);
  });

  it('finds two loops for two separate circles, which is not a single loop', () => {
    const layout = makeLayout([...circle(0, 0, 'a'), ...circle(2, 2, 'b')]);
    const loops = traceLoops(layout);
    expect(loops).toHaveLength(2);
    expect(loops[0]?.[0]).toBe('a-nw');
    expect(loops[1]?.[0]).toBe('b-nw');
    expect(isSingleClosedLoop(layout)).toBe(false);
  });

  it('does not count a loop plus a stray piece as a single loop', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'stray', kind: 'straight', col: 3, row: 3, rotation: 0 }]);
    expect(traceLoops(layout)).toHaveLength(1);
    expect(isSingleClosedLoop(layout)).toBe(false);
  });

  it('gives no loops and false for an empty layout', () => {
    const layout = makeLayout([]);
    expect(traceLoops(layout)).toEqual([]);
    expect(isSingleClosedLoop(layout)).toBe(false);
  });

  it('terminates on overlapping and unreadable pieces', () => {
    const layout = makeLayout([
      ...circle(0, 0),
      { id: 'dup', kind: 'curve', col: 0, row: 0, rotation: 2 },
      { id: 'odd', kind: 'loop' as never, col: 2, row: 2, rotation: 7 as never },
    ]);
    expect(traceLoops(layout)).toEqual([['c-nw', 'c-sw', 'c-se', 'c-ne']]);
    expect(isSingleClosedLoop(layout)).toBe(false);
  });
});

describe('roadRoute', () => {
  it('is empty for a layout with no road', () => {
    expect(roadRoute(makeLayout(circle(0, 0)))).toEqual([]);
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, []))).toEqual([]);
  });

  it('drives an L of three pieces in order from the open end that comes first, whatever the array order', () => {
    // a (1,0) W–E, b (2,0) curve W–S, c (2,1) N–S.
    const a: RoadPiece = { id: 'a', kind: 'straight', col: 1, row: 0, rotation: 0 };
    const b: RoadPiece = { id: 'b', kind: 'curve', col: 2, row: 0, rotation: 2 };
    const c: RoadPiece = { id: 'c', kind: 'straight', col: 2, row: 1, rotation: 1 };
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, [a, b, c]))).toEqual(['a', 'b', 'c']);
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, [b, c, a]))).toEqual(['c', 'b', 'a']);
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, [b, a, c]))).toEqual(['a', 'b', 'c']);
  });

  it('returns every piece once for a road that leaves the board at both ends', () => {
    const road = [0, 1, 2, 3].map((row): RoadPiece => ({ id: `r-${row}`, kind: 'straight', col: 1, row, rotation: 1 }));
    const route = roadRoute(makeLayout([], 4, 4, [], undefined, [road[2], road[0], road[3], road[1]] as RoadPiece[]));
    expect(route).toHaveLength(4);
    expect(new Set(route).size).toBe(4);
    expect(route).toEqual(['r-0', 'r-1', 'r-2', 'r-3']);
  });
});
