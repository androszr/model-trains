import { describe, expect, it } from 'vitest';
import type { Cell } from '../track/geometry';
import { headingStep } from '../track/pieces';
import { makeLayout } from '../track/testLayouts';
import type { Heading, Layout } from '../track/types';
import { LOOP_MESSAGE, loopCount, loopMessage, NEARLY_MESSAGE } from './loopCheck';
import { extendStroke, paintStroke } from './paint';

const stroke = (col: number, row: number, moves: string): readonly Cell[] => {
  let cells: readonly Cell[] = extendStroke([], { col, row });
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    cells = extendStroke(cells, { col, row });
  }
  return cells;
};
const empty = (): Layout => makeLayout([], 16, 12);
const paint = (layout: Layout, col: number, row: number, moves: string): Layout => paintStroke(layout, stroke(col, row, moves), 'track').layout;
const loop = (): Layout => paint(empty(), 3, 2, 'EEEEEESSSSWWWWWWNNNN');

describe('loopCheck', () => {
  it('counts an open line as no loop and nudges', () => {
    const line = paint(empty(), 2, 5, 'EEEEE');
    expect(loopCount(line)).toBe(0);
    expect(loopMessage(empty(), line)).toBe(NEARLY_MESSAGE);
  });

  it('says so when a loop closes', () => {
    expect(loopCount(loop())).toBe(1);
    expect(loopMessage(empty(), loop())).toBe(LOOP_MESSAGE);
  });

  it('says nothing for a spur on a loop, and does not take a two-way junction for a second loop', () => {
    const spur = paint(loop(), 6, 6, 'SSSS');
    expect(spur.pieces.length).toBeGreaterThan(loop().pieces.length);
    expect(spur.pieces.filter((p) => p.kind.startsWith('turnout')).length).toBe(3);
    expect(loopCount(spur)).toBe(1);
    expect(loopMessage(loop(), spur)).toBeNull();
  });

  it('a branch drawn off a straight line alone is no loop', () => {
    const branch = paint(paint(empty(), 2, 4, 'EEEEEEEE'), 6, 4, 'SSSS');
    expect(loopCount(branch)).toBe(0);
  });

  it('counts a second loop', () => {
    const two = paint(loop(), 11, 8, 'EEESSSWWWNNN');
    expect(loopCount(two)).toBe(2);
    expect(loopMessage(loop(), two)).toBe(LOOP_MESSAGE);
  });
});
