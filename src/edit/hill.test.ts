import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { MAX_HILL_HEIGHT, MIN_HILL_HEIGHT } from '../track/constants';
import { issueCells } from '../track/issues';
import { makeLayout } from '../track/testLayouts';
import type { Hill, Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { checkLayout } from './edit';
import { clampHillHeight, dragHill, hillHandleAt, retunnel, sameHill, setHillHeight, shapeHill, startHillDrag } from './hill';

const hill = sampleLayout.hill as Hill;
const board = sampleLayout.board;
// The shipped hill: col 8, row 10, 3 wide, 4 long.
const NORTH_STRETCH = { col: 8, row: 9, cols: 3, rows: 5 };
const SOUTH_STRETCH = { col: 8, row: 10, cols: 3, rows: 5 };

function dragged(handleCell: { col: number; row: number }, dcol: number, drow: number) {
  const from = { col: 20, row: 20 };
  const drag = startHillDrag(hill, handleCell, from);
  if (!drag) throw new Error('no drag');
  return dragHill(drag, { col: from.col + dcol, row: from.row + drow }, board);
}

describe('hillHandleAt', () => {
  it('is null off the footprint', () => {
    expect(hillHandleAt(hill, { col: 7, row: 10 })).toBeNull();
    expect(hillHandleAt(hill, { col: 9, row: 14 })).toBeNull();
  });

  it('moves the hill from a middle square', () => {
    expect(hillHandleAt(hill, { col: 9, row: 11 })).toEqual({ kind: 'move' });
    expect(hillHandleAt(hill, { col: 9, row: 12 })).toEqual({ kind: 'move' });
  });

  it('stretches from an edge, a corner both sides', () => {
    expect(hillHandleAt(hill, { col: 8, row: 10 })).toEqual({ kind: 'edge', north: true, south: false, east: false, west: true });
    expect(hillHandleAt(hill, { col: 10, row: 13 })).toEqual({ kind: 'edge', north: false, south: true, east: true, west: false });
    expect(hillHandleAt(hill, { col: 9, row: 10 })).toEqual({ kind: 'edge', north: true, south: false, east: false, west: false });
  });

  it('treats the ends of a one-wide hill as stretch handles and its middle as a move handle', () => {
    const thin = { footprint: { col: 4, row: 4, cols: 1, rows: 4 } };
    expect(hillHandleAt(thin, { col: 4, row: 4 })).toEqual({ kind: 'edge', north: true, south: false, east: true, west: true });
    expect(hillHandleAt(thin, { col: 4, row: 5 })).toEqual({ kind: 'move' });
  });

  it('a hill no more than two squares each way has only edge handles', () => {
    expect(hillHandleAt({ footprint: { col: 4, row: 4, cols: 2, rows: 2 } }, { col: 4, row: 4 })?.kind).toBe('edge');
    expect(hillHandleAt({ footprint: { col: 4, row: 4, cols: 1, rows: 1 } }, { col: 4, row: 4 })?.kind).toBe('edge');
  });

  it('starts a drag only on the hill', () => {
    expect(startHillDrag(hill, { col: 0, row: 0 }, { col: 0, row: 0 })).toBeNull();
  });
});

describe('dragHill', () => {
  it('moves by whole squares from the middle', () => {
    expect(dragged({ col: 9, row: 11 }, 2, 1)).toMatchObject({ col: 10, row: 11, cols: 3, rows: 4 });
  });

  it('a move is clamped to the table', () => {
    expect(dragged({ col: 9, row: 11 }, -20, 0).col).toBe(0);
    const east = dragged({ col: 9, row: 11 }, 40, 0);
    expect(east.col).toBe(board.cols - 3);
    expect(dragged({ col: 9, row: 11 }, 0, 99).row).toBe(board.rows - 4);
  });

  it('stretches the north edge one square', () => {
    expect(dragged({ col: 9, row: 10 }, 0, -1)).toEqual(NORTH_STRETCH);
  });

  it('a shrink stops at one square, never none', () => {
    expect(dragged({ col: 9, row: 13 }, 0, -3)).toMatchObject({ row: 10, rows: 1 });
    expect(dragged({ col: 9, row: 10 }, 0, 5)).toMatchObject({ row: 13, rows: 1 });
  });

  it('a stretch stops at the table edge', () => {
    const east = dragged({ col: 10, row: 11 }, 99, 0);
    expect(east.col + east.cols).toBe(board.cols);
    expect(dragged({ col: 8, row: 11 }, -99, 0).col).toBe(0);
  });

  it('a corner stretches two sides at once', () => {
    expect(dragged({ col: 10, row: 13 }, 1, 2)).toEqual({ col: 8, row: 10, cols: 4, rows: 6 });
  });

  it('depends only on where the pointer is now', () => {
    const drag = startHillDrag(hill, { col: 9, row: 11 }, { col: 9, row: 11 });
    if (!drag) throw new Error('no drag');
    dragHill(drag, { col: 30, row: 2 }, board);
    expect(dragHill(drag, { col: 10, row: 11 }, board)).toMatchObject({ col: 9, row: 10 });
  });
});

describe('retunnel', () => {
  it('finds the shipped tunnel for the shipped footprint', () => {
    expect(retunnel(sampleLayout, hill.footprint)).toEqual(['s-west-5', 's-west-6', 's-west-7', 's-west-8']);
  });

  it('adds the next straight when the hill grows north', () => {
    expect(retunnel(sampleLayout, NORTH_STRETCH)).toEqual(['s-west-4', 's-west-5', 's-west-6', 's-west-7', 's-west-8']);
  });

  it('is null when a curve is in the way, when the middle has no track, or the width is even', () => {
    expect(retunnel(sampleLayout, SOUTH_STRETCH)).toBeNull();
    expect(retunnel(sampleLayout, { col: 9, row: 10, cols: 3, rows: 4 })).toBeNull();
    expect(retunnel(sampleLayout, { col: 8, row: 10, cols: 2, rows: 4 })).toBeNull();
  });

  it('falls back to the other axis for a single straight lying east to west', () => {
    const lone = makeLayout([{ id: 'only', kind: 'straight', col: 2, row: 2, rotation: 0 }], 6, 6);
    expect(retunnel(lone, { col: 2, row: 2, cols: 1, rows: 1 })).toEqual(['only']);
  });
});

describe('shapeHill', () => {
  it('stretching north re-derives a five-piece tunnel and leaves the checker nothing to say', () => {
    const next = shapeHill(sampleLayout, NORTH_STRETCH);
    expect(next.hill?.tunnel.pieceIds).toHaveLength(5);
    const check = checkLayout(next);
    expect(check.issues).toEqual([]);
    expect(check.singleLoop).toBe(true);
  });

  it('stretching south keeps the old list and the checker says the tunnel is wrong, for the hill and the buried piece', () => {
    const next = shapeHill(sampleLayout, SOUTH_STRETCH);
    expect(next.hill?.tunnel.pieceIds).toEqual(hill.tunnel.pieceIds);
    const issues = checkLayout(next).issues;
    expect(issues.filter((i) => i.code === 'tunnel-span').map((i) => i.id)).toEqual(expect.arrayContaining(['west-hill', 's-west-link-8']));
    const lit = issueCells(next, issues.find((i) => i.id === 'west-hill') as (typeof issues)[number]);
    expect(lit).toHaveLength(15);
  });

  it('sliding east gives a tunnel complaint and a tree under the hill', () => {
    const next = shapeHill(sampleLayout, { col: 9, row: 10, cols: 3, rows: 4 });
    const issues = validateLayout(next);
    expect(issues.some((i) => i.code === 'tunnel-span' && i.id === 'west-hill')).toBe(true);
    expect(issues.some((i) => i.code === 'scenery-under-hill' && i.id === 'tree-at-3-5')).toBe(true);
  });

  it('is the same object for the same footprint or no hill', () => {
    expect(shapeHill(sampleLayout, { ...hill.footprint })).toBe(sampleLayout);
    const bare: Layout = { ...sampleLayout, hill: undefined };
    expect(shapeHill(bare, NORTH_STRETCH)).toBe(bare);
  });

  it('copies everything else by reference and never mutates the input', () => {
    const before = JSON.stringify(sampleLayout);
    const next = shapeHill(sampleLayout, NORTH_STRETCH);
    expect(JSON.stringify(sampleLayout)).toBe(before);
    expect(next.pieces).toBe(sampleLayout.pieces);
    expect(next.scenery).toBe(sampleLayout.scenery);
    expect(next.road).toBe(sampleLayout.road);
    expect(next.structures).toBe(sampleLayout.structures);
  });
});

describe('hill height', () => {
  it('clamps into the allowed range and rounds to a tenth', () => {
    expect(clampHillHeight(2.5)).toBe(MAX_HILL_HEIGHT);
    expect(clampHillHeight(0.1)).toBe(MIN_HILL_HEIGHT);
    expect(clampHillHeight(1.25)).toBe(1.3);
    expect(clampHillHeight(Number.NaN)).toBe(MIN_HILL_HEIGHT);
  });

  it('setHillHeight above the range is clamped to the maximum, never refused', () => {
    expect(setHillHeight(sampleLayout, 9).hill?.height).toBe(MAX_HILL_HEIGHT);
  });

  it('returns the same object when nothing changes or there is no hill', () => {
    expect(setHillHeight(sampleLayout, 1)).toBe(sampleLayout);
    const bare: Layout = { ...sampleLayout, hill: undefined };
    expect(setHillHeight(bare, 1.5)).toBe(bare);
  });

  it('a new height draws no checker complaint about the height', () => {
    const next = setHillHeight(sampleLayout, 1.5);
    expect(next.hill?.height).toBe(1.5);
    expect(validateLayout(next).some((i) => i.code === 'hill-height')).toBe(false);
    expect(next.pieces).toBe(sampleLayout.pieces);
  });
});

describe('thin hills', () => {
  const thin = (footprint: Hill['footprint']): Hill => ({ ...hill, footprint });
  const drag = (h: Hill, at: { col: number; row: number }, dcol: number, drow: number) => {
    const from = { col: 20, row: 20 };
    const d = startHillDrag(h, at, from);
    if (!d) throw new Error('no drag');
    return dragHill(d, { col: from.col + dcol, row: from.row + drow }, board);
  };

  it('a one-square-wide hill stretches the side the drag points to', () => {
    const h = thin({ col: 10, row: 10, cols: 1, rows: 4 });
    expect(drag(h, { col: 10, row: 10 }, -2, 0)).toMatchObject({ col: 8, cols: 3 });
    expect(drag(h, { col: 10, row: 10 }, 2, 0)).toMatchObject({ col: 10, cols: 3 });
  });

  it('a one-row hill stretches north or south by the sign of the drag', () => {
    const h = thin({ col: 10, row: 10, cols: 4, rows: 1 });
    expect(drag(h, { col: 10, row: 10 }, 0, -2)).toMatchObject({ row: 8, rows: 3 });
    expect(drag(h, { col: 10, row: 10 }, 0, 1)).toMatchObject({ row: 10, rows: 2 });
  });

  it('a 1 x 4 hill moves from its middle in all four directions, kept on the table', () => {
    const h = thin({ col: 10, row: 10, cols: 1, rows: 4 });
    const at = { col: 10, row: 11 };
    expect(drag(h, at, 3, 0)).toEqual({ col: 13, row: 10, cols: 1, rows: 4 });
    expect(drag(h, at, -3, 0)).toEqual({ col: 7, row: 10, cols: 1, rows: 4 });
    expect(drag(h, at, 0, 2)).toEqual({ col: 10, row: 12, cols: 1, rows: 4 });
    expect(drag(h, at, 0, -2)).toEqual({ col: 10, row: 8, cols: 1, rows: 4 });
    expect(drag(h, at, -99, 0).col).toBe(0);
    expect(drag(h, at, 0, 99).row).toBe(board.rows - 4);
  });

  it('the ends of a 1 x 4 hill still stretch and shrink it', () => {
    const h = thin({ col: 10, row: 10, cols: 1, rows: 4 });
    expect(drag(h, { col: 10, row: 10 }, 0, -2)).toMatchObject({ row: 8, rows: 6 });
    expect(drag(h, { col: 10, row: 13 }, 0, -2)).toMatchObject({ row: 10, rows: 2 });
  });

  it('a 2 x 4 hill moves north and south from an inner square', () => {
    const h = thin({ col: 10, row: 10, cols: 2, rows: 4 });
    expect(drag(h, { col: 10, row: 11 }, 0, 3)).toEqual({ col: 10, row: 13, cols: 2, rows: 4 });
    expect(drag(h, { col: 11, row: 12 }, 0, -3)).toEqual({ col: 10, row: 7, cols: 2, rows: 4 });
  });

  it('an inward pull on an edge shrinks a two-wide or two-row hill to one square, never lower', () => {
    const wide = thin({ col: 10, row: 10, cols: 2, rows: 2 });
    expect(drag(wide, { col: 10, row: 10 }, 1, 0)).toMatchObject({ col: 11, cols: 1 });
    expect(drag(wide, { col: 11, row: 10 }, -5, 0)).toMatchObject({ col: 10, cols: 1 });
    expect(drag(wide, { col: 10, row: 10 }, 0, 1)).toMatchObject({ row: 11, rows: 1 });
    expect(drag(wide, { col: 10, row: 11 }, 0, -5)).toMatchObject({ row: 10, rows: 1 });
  });
});

describe('sameHill', () => {
  it('compares footprint, height and tunnel by value', () => {
    expect(sameHill(hill, { ...hill, footprint: { ...hill.footprint }, tunnel: { pieceIds: [...hill.tunnel.pieceIds] } })).toBe(true);
    expect(sameHill(hill, { ...hill, height: 1.1 })).toBe(false);
    expect(sameHill(hill, { ...hill, footprint: { ...hill.footprint, col: 9 } })).toBe(false);
    expect(sameHill(undefined, undefined)).toBe(true);
    expect(sameHill(hill, undefined)).toBe(false);
  });

  it('a drag away and back is the same hill', () => {
    const away = shapeHill(sampleLayout, { col: 9, row: 10, cols: 3, rows: 4 });
    const back = shapeHill(away, hill.footprint);
    expect(sameHill(back.hill, sampleLayout.hill)).toBe(true);
  });
});
