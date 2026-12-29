import { describe, expect, it } from 'vitest';
import { sampleLayout, LAYOUT_OFFSET as O } from '../layouts/sample';
import { pruneFurniture } from '../track/furniture';
import { must } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { bulldozeArea } from './bulldoze';
import { isWholeSwap } from './empty';
import { applyTool } from './edit';
import { eraseStroke } from './paint';
import { NO_TRIM, resizeLayout } from './resize';
import { previewBrush } from './sceneryBrush';

const furnitureIssues = (layout: Layout) =>
  validateLayout(layout).filter((issue) => ['fence-off-plot', 'lamp-off-pavement', 'furniture-overlap', 'furniture-out-of-bounds'].includes(issue.code));
const ids = (layout: Layout): string[] => (layout.furniture ?? []).map((item) => item.id);
const house = must(sampleLayout.scenery.find((item) => item.id === 'building-10'));
const houseCell = { col: house.col, row: house.row };
const lampRoad = must(sampleLayout.road?.find((piece) => piece.id === 'r-block-w'));

describe('furniture follows what it stands on', () => {
  it('starts sound', () => {
    expect(furnitureIssues(sampleLayout)).toEqual([]);
    expect(pruneFurniture(sampleLayout)).toBe(sampleLayout);
  });

  it('keeps the same object when the layout has no furniture key', () => {
    const bare = { ...sampleLayout };
    delete bare.furniture;
    expect(pruneFurniture(bare)).toBe(bare);
    expect('furniture' in applyTool(bare, 'remove', houseCell).layout).toBe(false);
  });

  it('drops a house\'s fence when Remove takes the house', () => {
    const next = applyTool(sampleLayout, 'remove', houseCell).layout;
    expect(ids(next)).not.toContain('fence-10-e');
    expect(ids(next)).toHaveLength(9);
    expect(furnitureIssues(next)).toEqual([]);
  });

  it('drops the fence when a Tree replaces the house', () => {
    const next = applyTool(sampleLayout, 'tree', houseCell).layout;
    expect(ids(next)).not.toContain('fence-10-e');
    expect(furnitureIssues(next)).toEqual([]);
  });

  it('drops the fence when Bulldoze clears the house', () => {
    const next = bulldozeArea(sampleLayout, { ...houseCell, cols: 1, rows: 1 }).layout;
    expect(ids(next)).not.toContain('fence-10-e');
    expect(furnitureIssues(next)).toEqual([]);
  });

  it('drops the fence when the scenery brush erases the house', () => {
    const next = previewBrush(sampleLayout, [houseCell], 'erase', 'small').result;
    expect(ids(next)).not.toContain('fence-10-e');
    expect(furnitureIssues(next)).toEqual([]);
  });

  it('drops a lamp when its road piece is lifted by Erase, Remove or Bulldoze', () => {
    const square = { col: lampRoad.col, row: lampRoad.row };
    const lifted = [
      eraseStroke(sampleLayout, [square], 'road').layout,
      applyTool(sampleLayout, 'remove', square, undefined, 'road').layout,
      bulldozeArea(sampleLayout, { ...square, cols: 1, rows: 1 }).layout,
    ];
    for (const next of lifted) {
      expect(ids(next)).not.toContain('lamp-block-w');
      expect(ids(next)).toContain('lamp-block-e');
      expect(furnitureIssues(next)).toEqual([]);
    }
  });

  it('drops a lamp when its straight is turned into a curve', () => {
    const next = applyTool(sampleLayout, 'curve', { col: lampRoad.col, row: lampRoad.row }, undefined, 'road').layout;
    expect(next.road?.find((piece) => piece.id !== lampRoad.id && piece.col === lampRoad.col && piece.row === lampRoad.row)?.kind).toBe('curve');
    expect(ids(next)).not.toContain('lamp-block-w');
    expect(furnitureIssues(next)).toEqual([]);
  });

  it('reports a change of furniture as a whole swap', () => {
    const next = applyTool(sampleLayout, 'remove', houseCell).layout;
    expect(isWholeSwap(sampleLayout, next)).toBe(true);
  });
});

describe('resizing the table', () => {
  it('keeps furniture when nothing is trimmed', () => {
    expect(resizeLayout(sampleLayout, NO_TRIM).layout).toBe(sampleLayout);
  });

  it('shifts furniture with a north and west growth and keeps it sound', () => {
    const grown = resizeLayout(sampleLayout, { ...NO_TRIM, north: 2, west: 3 }).layout;
    expect(grown.furniture).toHaveLength(10);
    const was = must(sampleLayout.furniture?.find((item) => item.id === 'fence-10-e'));
    expect(grown.furniture?.find((item) => item.id === 'fence-10-e')).toEqual({ ...was, col: was.col + 3, row: was.row + 2 });
    expect(furnitureIssues(grown)).toEqual([]);
  });

  it('drops furniture that the cut takes, and leaves the rest sound', () => {
    // Cut every column west of column 19 of the original numbering: everything in columns 17 and 18 goes.
    const cut = resizeLayout(sampleLayout, { ...NO_TRIM, west: -(20 + O.col - 1) }).layout;
    expect(ids(cut)).toEqual(['fence-11-w', 'fence-13-s', 'fence-4-w', 'fence-13-n', 'lamp-block-e']);
    expect(Math.min(...(cut.furniture ?? []).map((item) => item.col))).toBe(0);
    expect(furnitureIssues(cut)).toEqual([]);
  });

  it('adds no key to a layout that had none', () => {
    const bare = { ...sampleLayout };
    delete bare.furniture;
    expect('furniture' in resizeLayout(bare, { ...NO_TRIM, east: 1 }).layout).toBe(false);
  });
});
