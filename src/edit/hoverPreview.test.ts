import { describe, expect, it } from 'vitest';
import { makeLayout } from '../track/testLayouts';
import type { Layout, SceneryItem, TrackPiece } from '../track/types';
import { previewHover } from './hoverPreview';

const opts = { slopeMode: 'raise' as const, brushMode: 'tree' as const, brushSize: 'small' as const };
const tree = (col: number, row: number): SceneryItem => ({ id: `tree-${col}-${row}`, kind: 'tree', col, row });
const house = (col: number, row: number): SceneryItem => ({ id: `building-${col}-${row}`, kind: 'building', col, row });
const line = (): TrackPiece[] => [2, 3, 4].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 3, rotation: 0 as const }));
const world = (scenery: SceneryItem[] = [], pieces: TrackPiece[] = line()): Layout => makeLayout(pieces, 12, 8, scenery);

describe('previewHover', () => {
  it('marks Remove over track as acting, with no ghost', () => {
    const view = previewHover(world(), 'remove', { col: 3, row: 3 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.ghost).toBeNull();
  });

  it('marks Remove over bare grass as idle', () => {
    expect(previewHover(world(), 'remove', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('idle');
  });

  it('shows one see-through straight for Straight over grass', () => {
    const view = previewHover(world(), 'straight', { col: 8, row: 6 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.ghost?.pieces).toHaveLength(1);
    expect(view?.ghost?.pieces[0]).toMatchObject({ kind: 'straight', col: 8, row: 6 });
  });

  it('refuses Straight over a building with the tree-or-building note', () => {
    const view = previewHover(world([house(8, 6)]), 'straight', { col: 8, row: 6 }, 'track', undefined, opts);
    expect(view?.mark).toBe('refused');
    expect(view?.note).toContain('tree or building');
  });

  it('marks Straight over a tree as acting, with the piece see-through', () => {
    const view = previewHover(world([tree(8, 6)]), 'straight', { col: 8, row: 6 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.ghost?.pieces).toHaveLength(1);
    expect(view?.note).toBeNull();
  });

  it('shows the continuing piece for Paint beside a loose end', () => {
    const view = previewHover(world(), 'paint', { col: 5, row: 3 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.ghost?.pieces.some((p) => p.col === 5 && p.row === 3)).toBe(true);
  });

  it('marks Paint onto a tree as acting', () => {
    const view = previewHover(world([tree(5, 3)]), 'paint', { col: 5, row: 3 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.ghost?.pieces.some((p) => p.col === 5 && p.row === 3)).toBe(true);
    expect(view?.note).toBeNull();
  });

  it('is idle for Paint away from any loose end, on grass, on a tree and on a piece', () => {
    for (const layer of ['track', 'road'] as const) {
      const view = previewHover(world(), 'paint', { col: 8, row: 6 }, layer, undefined, opts);
      expect(view).toMatchObject({ mark: 'idle', ghost: null, note: null });
    }
    expect(previewHover(world([tree(8, 6)]), 'paint', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('idle');
    expect(previewHover(world(), 'paint', { col: 3, row: 3 }, 'track', undefined, opts)?.mark).toBe('idle');
  });

  it('is idle for Paint over a station straight', () => {
    const layout: Layout = { ...world(), structures: [{ id: 'st', kind: 'station', name: 'Halt', pieceIds: ['s-2', 's-3', 's-4'], side: 'N' }] };
    expect(previewHover(layout, 'paint', { col: 3, row: 3 }, 'track', undefined, opts)?.mark).toBe('idle');
  });

  it('is red for road Paint on a house, or the hill, away from a loose end; track would replace the house', () => {
    expect(previewHover(world([house(8, 6)]), 'paint', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('idle');
    expect(previewHover(world([house(8, 6)]), 'paint', { col: 8, row: 6 }, 'road', undefined, opts)).toMatchObject({ mark: 'refused', note: 'A tree or building is in the way.' });
    const hill: Layout = { ...world(), hill: { id: 'h', footprint: { col: 8, row: 6, cols: 2, rows: 1 }, height: 1, tunnel: { pieceIds: [] } } } as unknown as Layout;
    expect(previewHover(hill, 'paint', { col: 8, row: 6 }, 'track', undefined, opts)).toMatchObject({ mark: 'refused', note: 'The hill is in the way.' });
  });

  it('marks track Paint onto a building as acting: the line replaces it', () => {
    expect(previewHover(world([house(5, 3)]), 'paint', { col: 5, row: 3 }, 'track', undefined, opts)?.mark).toBe('act');
  });

  it('marks Bulldoze over scenery as acting', () => {
    expect(previewHover(world([tree(8, 6)]), 'bulldoze', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('act');
  });

  it('plants trees for the Scenery brush', () => {
    const view = previewHover(world(), 'scenery', { col: 8, row: 6 }, 'track', undefined, opts);
    expect(view?.mark).toBe('act');
    expect(view?.planted.length).toBeGreaterThan(0);
  });

  it('plants a tree for the Tree tool and nothing is previewed for Station or off the table', () => {
    expect(previewHover(world(), 'tree', { col: 8, row: 6 }, 'track', undefined, opts)?.planted).toHaveLength(1);
    expect(previewHover(world(), 'station', { col: 3, row: 3 }, 'track', undefined, opts)).toBeNull();
    expect(previewHover(world(), 'straight', { col: 40, row: 6 }, 'track', undefined, opts)).toBeNull();
  });

  it('leaves the layout it was given untouched, for every tool', () => {
    const layout = world([tree(8, 6), house(1, 1)]);
    const snapshot = JSON.stringify(layout);
    for (const tool of ['straight', 'curve', 'tree', 'building', 'rotate', 'remove', 'paint', 'erase', 'bulldoze', 'slope', 'scenery', 'station'] as const) {
      for (const layer of ['track', 'road'] as const) {
        previewHover(layout, tool, { col: 8, row: 6 }, layer, undefined, opts);
        previewHover(layout, tool, { col: 3, row: 3 }, layer, undefined, opts);
        previewHover(layout, tool, { col: 5, row: 3 }, layer, undefined, opts);
      }
    }
    expect(JSON.stringify(layout)).toBe(snapshot);
  });
});

describe('Erase hover rubs out', () => {
  it('acts on a tree, which the old erase did not lift', () => {
    expect(previewHover(world([tree(8, 6)]), 'erase', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('act');
    expect(previewHover(world(), 'erase', { col: 8, row: 6 }, 'track', undefined, opts)?.mark).toBe('idle');
  });
});
