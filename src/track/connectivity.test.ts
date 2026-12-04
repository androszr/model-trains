import { describe, expect, it } from 'vitest';
import { carParkSquares, isSingleClosedLoop, roadConnected, roadRoute, traceLoops, traceSiding } from './connectivity';
import { circle, makeLayout, passingLoop } from './testLayouts';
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

describe('turnouts', () => {
  const passing = (): ReturnType<typeof makeLayout> => makeLayout(passingLoop(), 4, 6);

  it('traces the main line through both turnouts and leaves the siding out', () => {
    const loops = traceLoops(passing());
    expect(loops).toHaveLength(1);
    const loop = loops[0] ?? [];
    expect(loop).toHaveLength(16);
    expect(loop).toContain('pl-t-n');
    expect(loop).toContain('pl-t-s');
    expect(loop.filter((id) => id.startsWith('pl-p-'))).toEqual([]);
    expect(isSingleClosedLoop(passing())).toBe(false);
  });

  it('walks the siding from each turnout to the other', () => {
    expect(traceSiding(passing(), 'pl-t-n')).toEqual({
      pieceIds: ['pl-p-ne', 'pl-p-2', 'pl-p-3', 'pl-p-se'],
      end: 'rejoins',
      endId: 'pl-t-s',
    });
    expect(traceSiding(passing(), 'pl-t-s')).toEqual({
      pieceIds: ['pl-p-se', 'pl-p-3', 'pl-p-2', 'pl-p-ne'],
      end: 'rejoins',
      endId: 'pl-t-n',
    });
  });

  it('ends loose at an empty square', () => {
    const layout = makeLayout(passingLoop().filter((p) => p.id !== 'pl-p-3'), 4, 6);
    expect(traceSiding(layout, 'pl-t-n')).toEqual({ pieceIds: ['pl-p-ne', 'pl-p-2'], end: 'loose' });
  });

  it('ends on the start when the branch comes back into its own turnout', () => {
    // A turnout-right at (1,1) rotation 1: toe N, through S, branch W; a curve ring from W round to its toe.
    const layout = makeLayout(
      [
        { id: 't', kind: 'turnout-right', col: 1, row: 1, rotation: 1 },
        { id: 'a', kind: 'curve', col: 0, row: 1, rotation: 0 },
        { id: 'b', kind: 'curve', col: 0, row: 0, rotation: 1 },
        { id: 'c', kind: 'curve', col: 1, row: 0, rotation: 2 },
      ],
      3,
      3,
    );
    expect(traceSiding(layout, 't')).toEqual({ pieceIds: ['a', 'b', 'c'], end: 'self' });
  });

  it('ends at the main port when the branch joins a turnout through its toe', () => {
    // Turn the south turnout round so the siding arrives at its through port.
    const layout = makeLayout(
      passingLoop().map((p) => (p.id === 'pl-t-s' ? { ...p, kind: 'turnout-right' as const, rotation: 2 as const } : p)),
      4,
      6,
    );
    const trace = traceSiding(layout, 'pl-t-n');
    expect(trace.end).toBe('main-port');
    expect(trace.endId).toBe('pl-t-s');
  });

  it('is loose with no pieces for a missing or branchless piece', () => {
    expect(traceSiding(passing(), 'nope')).toEqual({ pieceIds: [], end: 'loose' });
    expect(traceSiding(passing(), 'pl-nw')).toEqual({ pieceIds: [], end: 'loose' });
  });
});

describe('roads with a tee', () => {
  const r = (id: string, kind: RoadPiece['kind'], col: number, row: number, rotation: RoadPiece['rotation']): RoadPiece => ({
    id,
    kind,
    col,
    row,
    rotation,
  });
  // A tee at (1,1) with the through road N–S (rotation 3: S, N) and the stem E.
  const withSide = (): RoadPiece[] => [
    r('n', 'straight', 1, 0, 1),
    r('t', 'tee', 1, 1, 3),
    r('s', 'straight', 1, 2, 1),
    r('side-1', 'straight', 2, 1, 0),
    r('side-2', 'straight', 3, 1, 0),
  ];

  it('runs straight through a tee entered by a through port', () => {
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, withSide()))).toEqual(['n', 't', 's']);
  });

  it('leaves by the first through port when entered by the stem', () => {
    const road = [r('side-2', 'straight', 3, 1, 0), r('side-1', 'straight', 2, 1, 0), r('t', 'tee', 1, 1, 3), r('s', 'straight', 1, 2, 1), r('n', 'straight', 1, 0, 1)];
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, road))).toEqual(['side-2', 'side-1', 't', 's']);
  });

  it('reaches a side road off a tee that the drive skips, and nothing separated', () => {
    const layout = makeLayout([], 4, 4, [], undefined, [...withSide(), r('far', 'straight', 0, 3, 0)]);
    expect(roadRoute(layout)).not.toContain('side-1');
    const connected = roadConnected(layout);
    expect(connected.slice().sort()).toEqual(['n', 's', 'side-1', 'side-2', 't']);
    expect(roadRoute(layout)).not.toContain('far');
  });

  it('is empty for no road', () => {
    expect(roadConnected(makeLayout([]))).toEqual([]);
  });

  it('reaches a car park off a tee stem, but the drive skips it', () => {
    const layout = makeLayout([], 4, 4, [], undefined, [r('n', 'straight', 1, 0, 1), r('t', 'tee', 1, 1, 3), r('s', 'straight', 1, 2, 1), r('p', 'car-park', 2, 1, 0)]);
    expect(roadConnected(layout)).toContain('p');
    expect(roadRoute(layout)).toEqual(['n', 't', 's']);
  });

  describe('car park annexes', () => {
    // A tee at (1,1) (through N-S, stem E) feeds a car park p at (2,1), rotation 0 (entrance W, bays against E).
    const base = (): RoadPiece[] => [r('n', 'straight', 1, 0, 1), r('t', 'tee', 1, 1, 3), r('s', 'straight', 1, 2, 1), r('p', 'car-park', 2, 1, 0)];
    const build = (extra: RoadPiece[]) => makeLayout([], 5, 4, [], undefined, [...base(), ...extra]);

    it('reaches an annex beside the car park but never drives into it', () => {
      const layout = build([r('x', 'car-park-annex', 2, 0, 0)]);
      expect(roadConnected(layout)).toContain('x');
      expect(roadRoute(layout)).not.toContain('x');
    });

    it('reaches a chain of annexes and lists the whole car park from any square', () => {
      const layout = build([r('x', 'car-park-annex', 2, 0, 0), r('y', 'car-park-annex', 2, 2, 0)]);
      expect(roadConnected(layout)).toEqual(expect.arrayContaining(['x', 'y']));
      expect(carParkSquares(layout, 'p').map((q) => q.id)).toEqual(['p', 'x', 'y']);
      expect(carParkSquares(layout, 'x').map((q) => q.id).sort()).toEqual(['p', 'x', 'y']);
      expect(carParkSquares(layout, 't')).toEqual([]);
      expect(carParkSquares(layout, 'missing')).toEqual([]);
    });

    it('does not join an annex behind the bays or one turned the other way', () => {
      expect(roadConnected(build([r('x', 'car-park-annex', 3, 1, 0)]))).not.toContain('x');
      expect(roadConnected(build([r('x', 'car-park-annex', 2, 0, 1)]))).not.toContain('x');
      expect(carParkSquares(build([r('x', 'car-park-annex', 3, 1, 0)]), 'p').map((q) => q.id)).toEqual(['p']);
    });

    it('gives a lone annex no route and nothing connected', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [r('x', 'car-park-annex', 1, 1, 0)]);
      expect(roadRoute(layout)).toEqual([]);
      expect(roadConnected(layout)).toEqual([]);
    });
  });

  it('drives a closed ring from a piece with two ports even when a car park is listed first', () => {
    const ring = [
      r('p', 'car-park', 2, 0, 3),
      r('nw', 'curve', 1, 1, 1),
      r('t', 'tee', 2, 1, 2),
      r('ne', 'curve', 3, 1, 2),
      r('e', 'straight', 3, 2, 1),
      r('se', 'curve', 3, 3, 3),
      r('s', 'straight', 2, 3, 0),
      r('sw', 'curve', 1, 3, 0),
      r('w', 'straight', 1, 2, 1),
    ];
    const route = roadRoute(makeLayout([], 6, 6, [], undefined, ring));
    expect(route).toHaveLength(8);
    expect(route).not.toContain('p');
  });

  it('ends a route at a car park, and walks a lone one', () => {
    const ending = makeLayout([], 4, 4, [], undefined, [r('a', 'straight', 0, 1, 0), r('p', 'car-park', 1, 1, 0)]);
    expect(roadRoute(ending)).toEqual(['a', 'p']);
    expect(roadRoute(makeLayout([], 4, 4, [], undefined, [r('p', 'car-park', 1, 1, 0)]))).toEqual(['p']);
  });
});
