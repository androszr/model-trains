import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { isSingleClosedLoop } from '../track/connectivity';
import { circle } from '../track/testLayouts';
import { validateLayout } from '../track/validate';
import { canLeaveEditing, checkLayout, describeProblems, EMPTY_BOARD_LINE, leaveRefusal } from './edit';
import { emptyLayout, isBare } from './empty';

describe('emptyLayout', () => {
  const empty = emptyLayout(sampleLayout);

  it('keeps the table size, version and name, with a board object of its own', () => {
    expect(empty.board).toEqual(sampleLayout.board);
    expect(empty.board).not.toBe(sampleLayout.board);
    expect(empty.version).toBe(1);
    expect(empty.name).toBe(sampleLayout.name);
  });

  it('has no pieces, scenery, road, structures or hill, the optional keys absent', () => {
    expect(empty.pieces).toEqual([]);
    expect(empty.scenery).toEqual([]);
    expect('structures' in empty).toBe(false);
    expect('road' in empty).toBe(false);
    expect('hill' in empty).toBe(false);
    expect(isBare(empty)).toBe(true);
    expect(isBare(sampleLayout)).toBe(false);
  });

  it('never changes the layout it was made from', () => {
    const before = structuredClone(sampleLayout);
    emptyLayout(sampleLayout);
    expect(sampleLayout).toEqual(before);
  });

  it('the checker has no complaint and there is no loop', () => {
    expect(validateLayout(empty)).toEqual([]);
    expect(isSingleClosedLoop(empty)).toBe(false);
  });

  it('cannot be left, and says why', () => {
    const check = checkLayout(empty);
    expect(check.issues).toEqual([]);
    expect(check.singleLoop).toBe(false);
    expect(check.pieceCount).toBe(0);
    expect(canLeaveEditing(check)).toBe(false);
    expect(describeProblems(check)).toContain(EMPTY_BOARD_LINE);
    expect(leaveRefusal(check)).toBe(EMPTY_BOARD_LINE);
  });

  it('may be left once a closed circle of four curves is laid on it', () => {
    const check = checkLayout({ ...empty, pieces: circle(3, 3) });
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });
});
