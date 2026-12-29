import { describe, expect, it } from 'vitest';
import { hereSpot } from './hereSpot';

const BOARD = { cols: 16, rows: 10 };

describe('hereSpot', () => {
  it('has nothing to say with no lit square', () => {
    expect(hereSpot([], BOARD)).toBeNull();
  });

  it('picks the square nearest the middle of the table', () => {
    const cells = [{ col: 1, row: 1 }, { col: 7, row: 2 }, { col: 13, row: 7 }];
    expect(hereSpot(cells, BOARD)).toEqual({ col: 7, row: 2 });
  });

  it('breaks a tie by row and then column, whatever the order', () => {
    const cells = [{ col: 8, row: 7 }, { col: 8, row: 2 }, { col: 7, row: 2 }];
    expect(hereSpot(cells, BOARD)).toEqual({ col: 7, row: 2 });
    expect(hereSpot([...cells].reverse(), BOARD)).toEqual({ col: 7, row: 2 });
  });
});
