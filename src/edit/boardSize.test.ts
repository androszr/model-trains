import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { clampBoardSize, isAllowedBoardSize, MAX_BOARD_SIZE, MIN_BOARD_SIZE, sameBoardSize, stepBoardSize } from './boardSize';

describe('the board size rule', () => {
  it('runs from 8 x 6 to 80 x 48', () => {
    expect(MIN_BOARD_SIZE).toEqual({ cols: 8, rows: 6 });
    expect(MAX_BOARD_SIZE).toEqual({ cols: 80, rows: 48 });
  });

  it('clamps into the range as a fresh object', () => {
    const input = { cols: 3, rows: 100 };
    const out = clampBoardSize(input);
    expect(out).toEqual({ cols: 8, rows: 48 });
    expect(out).not.toBe(input);
  });

  it('rounds to a whole square', () => {
    expect(clampBoardSize({ cols: 40.6, rows: 24 })).toEqual({ cols: 41, rows: 24 });
  });

  it('steps one square on one axis and leaves the other', () => {
    expect(stepBoardSize({ cols: 40, rows: 24 }, 'cols', 1)).toEqual({ cols: 41, rows: 24 });
    expect(stepBoardSize({ cols: 40, rows: 24 }, 'rows', -1)).toEqual({ cols: 40, rows: 23 });
  });

  it('returns the very same object at a limit', () => {
    expect(stepBoardSize(MIN_BOARD_SIZE, 'rows', -1)).toBe(MIN_BOARD_SIZE);
    expect(stepBoardSize(MIN_BOARD_SIZE, 'cols', -1)).toBe(MIN_BOARD_SIZE);
    expect(stepBoardSize(MAX_BOARD_SIZE, 'cols', 1)).toBe(MAX_BOARD_SIZE);
    expect(stepBoardSize(MAX_BOARD_SIZE, 'rows', 1)).toBe(MAX_BOARD_SIZE);
  });

  it('never mutates its input', () => {
    const input = { cols: 40, rows: 24 };
    stepBoardSize(input, 'cols', 1);
    expect(input).toEqual({ cols: 40, rows: 24 });
  });

  it('a table outside the range opens inside it, and a step then moves one square on one axis', () => {
    const open = clampBoardSize({ cols: 200, rows: 120 });
    expect(open).toEqual({ cols: 80, rows: 48 });
    expect(stepBoardSize(open, 'cols', -1)).toEqual({ cols: 79, rows: 48 });
    const tiny = clampBoardSize({ cols: 4, rows: 4 });
    expect(stepBoardSize(tiny, 'rows', 1)).toEqual({ cols: 8, rows: 7 });
  });

  it('compares both axes', () => {
    expect(sameBoardSize({ cols: 5, rows: 6 }, { cols: 5, rows: 6 })).toBe(true);
    expect(sameBoardSize({ cols: 5, rows: 6 }, { cols: 6, rows: 6 })).toBe(false);
    expect(sameBoardSize({ cols: 5, rows: 6 }, { cols: 5, rows: 7 })).toBe(false);
  });

  it('allows whole sizes inside the range only', () => {
    expect(isAllowedBoardSize({ cols: 7, rows: 6 })).toBe(false);
    expect(isAllowedBoardSize({ cols: 8, rows: 6.5 })).toBe(false);
    expect(isAllowedBoardSize(sampleLayout.board)).toBe(true);
  });
});
