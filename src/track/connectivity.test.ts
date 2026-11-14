import { describe, expect, it } from 'vitest';
import { isSingleClosedLoop, traceLoops } from './connectivity';
import { circle, makeLayout } from './testLayouts';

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
