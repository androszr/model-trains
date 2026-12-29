import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import type { Cell } from '../track/geometry';
import { cellKey } from '../track/pieces';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { makeLayout } from '../track/testLayouts';
import type { FurnitureItem, Layout, SceneryItem, TrackPiece } from '../track/types';
import { applyTool } from './edit';
import { createHistory, pushEdit, undo } from './history';
import { applyToolThroughTrees, previewKindStroke, previewThroughTrees } from './kindPreview';
import { extendStroke } from './paint';
import { previewPaintStroke } from './strokePreview';

const stroke = (cols: number[], row: number): readonly Cell[] => cols.reduce<readonly Cell[]>((s, col) => extendStroke(s, { col, row }), []);
const tree = (n: number, col: number, row: number): SceneryItem => ({ id: `tree-${n}`, kind: 'tree', col, row });
const building = (n: number, col: number, row: number): SceneryItem => ({ id: `building-${n}`, kind: 'building', col, row });
const board = (scenery: SceneryItem[], road = false, pieces: TrackPiece[] = []): Layout => makeLayout(pieces, 14, 10, scenery, undefined, road ? [] : undefined);
const fence = (col: number, row: number): FurnitureItem => ({ id: `fence-${col}-${row}`, kind: 'fence', col, row, side: 'N' });

describe('previewThroughTrees', () => {
  it('replaces the trees and houses on a track line and keeps the others with their fences', () => {
    const start: Layout = { ...board([tree(1, 3, 2), building(1, 4, 2), building(2, 3, 5)]), furniture: [fence(4, 2), fence(3, 5)] };
    const found = previewThroughTrees(start, stroke([1, 2, 3, 4, 5, 6], 2), 'track');
    expect(found.replacedScenery).toBe(2);
    expect(found.treesReplaced).toBe(1);
    expect(found.refused).toEqual([]);
    expect(found.result.layout.pieces).toHaveLength(6);
    expect(found.result.layout.scenery.map((s) => s.id)).toEqual(['building-2']);
    expect(found.result.layout.furniture).toEqual([fence(3, 5)]);
    expect(start.scenery).toHaveLength(3);
  });

  it('keeps a tree on a square that is refused', () => {
    const start: Layout = { ...board([tree(1, 3, 2)]), hill: { id: 'h', footprint: { col: 3, row: 2, cols: 1, rows: 1 }, height: 1, tunnel: { pieceIds: [] } } } as unknown as Layout;
    const found = previewThroughTrees(start, stroke([1, 2, 3, 4, 5], 2), 'track');
    expect(found.refused).toEqual([{ col: 3, row: 2 }]);
    expect(found.result.layout.scenery.map((s) => s.id)).toEqual(['tree-1']);
    expect(found.replacedScenery).toBe(0);
  });

  it('returns the start layout itself for a stroke that builds nothing', () => {
    const start: Layout = { ...board([building(1, 3, 5)]), furniture: [fence(3, 5)] };
    expect(previewThroughTrees(start, stroke([1], 2), 'track').result.layout).toBe(start);
  });

  it('is one Undo step back to the start layout', () => {
    const start = board([tree(1, 3, 2), building(1, 4, 2)]);
    const built = previewThroughTrees(start, stroke([1, 2, 3, 4, 5], 2), 'track').result.layout;
    expect(undo(pushEdit(createHistory(start), built)).present).toBe(start);
  });

  it('on the road layer only trees give way', () => {
    const start = board([tree(1, 3, 2), building(1, 5, 2)], true);
    const found = previewThroughTrees(start, stroke([1, 2, 3, 4, 5, 6], 2), 'road');
    expect(found.treesReplaced).toBe(1);
    expect(found.refused).toEqual([{ col: 5, row: 2 }]);
    expect(found.result.layout.scenery.map((s) => s.id)).toEqual(['building-1']);
  });

  it('keeps every earlier piece, station and road, and survives save and load', () => {
    const trees = [tree(90, 2, 1), tree(91, 3, 1), tree(92, 4, 1)];
    const cells = stroke([1, 2, 3, 4, 5], 1);
    const start: Layout = { ...sampleLayout, scenery: [...sampleLayout.scenery, ...trees] };
    const found = previewThroughTrees(start, cells, 'track', start).result.layout;
    const after = new Set(found.pieces.map((p) => cellKey(p.col, p.row)));
    for (const piece of start.pieces) expect(after.has(cellKey(piece.col, piece.row)), piece.id).toBe(true);
    expect(found.scenery).toEqual(sampleLayout.scenery);
    expect(found.structures).toEqual(start.structures);
    expect(found.road).toEqual(start.road);
    const loaded = decodeSavedLayout(encodeSavedLayout(found));
    expect(loaded.kind === 'layout' && loaded.layout).toEqual(found);
  });
});

describe('previewKindStroke', () => {
  it('tidies track, and leaves a road stroke as drawn', () => {
    const wobbly = [{ col: 1, row: 3 }, { col: 2, row: 3 }, { col: 3, row: 3 }, { col: 3, row: 2 }, { col: 4, row: 2 }, { col: 4, row: 3 }, { col: 5, row: 3 }, { col: 6, row: 3 }];
    const track = previewKindStroke(board([]), wobbly, 'track');
    expect(track.straightened).toBe(1);
    expect(track.result.layout.pieces.every((p) => p.row === 3 && p.kind === 'straight')).toBe(true);
    const start = board([], true);
    const road = previewKindStroke(start, wobbly, 'road');
    expect(road.straightened).toBe(0);
    expect(road.joined).toBe(0);
    expect(road.result.layout).toEqual(previewPaintStroke(start, wobbly, 'road').result.layout);
  });
});

describe('applyToolThroughTrees', () => {
  it.each(['straight', 'curve'] as const)('a %s tap on a tree takes it away and lays the piece', (tool) => {
    const start = board([tree(1, 3, 2)]);
    const done = applyToolThroughTrees(start, tool, { col: 3, row: 2 });
    expect(done.trees).toBe(1);
    expect(done.layout.pieces).toHaveLength(1);
    expect(done.layout.scenery).toEqual([]);
    expect(applyTool(start, tool, { col: 3, row: 2 }).layout).toBe(start);
  });

  it('leaves Remove, Building and Tree taps, a building square and bare grass as applyTool has them', () => {
    const start = board([tree(1, 3, 2), building(1, 5, 2)]);
    const cases = [['remove', 3], ['building', 3], ['tree', 3], ['rotate', 3], ['straight', 5], ['straight', 7]] as const;
    for (const [tool, col] of cases) {
      const cell = { col, row: 2 };
      const { trees, ...done } = applyToolThroughTrees(start, tool, cell);
      expect(trees, `${tool} ${col}`).toBe(0);
      expect(done, `${tool} ${col}`).toEqual(applyTool(start, tool, cell));
    }
  });
});
