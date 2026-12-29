import { describe, expect, it } from 'vitest';
import { makeLayout, must } from './testLayouts';
import { roadCellIndex, trackCells } from './trackCells';
import type { RoadPiece, Rotation, TrackPiece } from './types';

const straight = (id: string, col: number, row: number, rotation: Rotation = 0): TrackPiece => ({ id, kind: 'straight', col, row, rotation });

describe('trackCells', () => {
  it('reads an empty square, a one-piece square and a two-piece square', () => {
    const pieces = [straight('a', 1, 1), straight('b', 2, 1), straight('c', 2, 1, 1)];
    const cells = trackCells(pieces);
    expect(cells.on(5, 5)).toEqual([]);
    expect(cells.has(5, 5)).toBe(false);
    expect(cells.on(1, 1)).toEqual([pieces[0]]);
    expect(cells.has(1, 1)).toBe(true);
    expect(cells.on(2, 1).map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('keeps layout order on a square', () => {
    const cells = trackCells([straight('late', 1, 1, 1), straight('early', 1, 1, 0)]);
    expect(cells.on(1, 1).map((p) => p.id)).toEqual(['late', 'early']);
  });

  it('facing returns the piece with the port on a crossing square', () => {
    const cells = trackCells([straight('we', 3, 3, 0), straight('ns', 3, 3, 1)]);
    expect(cells.facing(3, 3, 'W')?.id).toBe('we');
    expect(cells.facing(3, 3, 'E')?.id).toBe('we');
    expect(cells.facing(3, 3, 'N')?.id).toBe('ns');
    expect(cells.facing(3, 3, 'S')?.id).toBe('ns');
  });

  it('facing returns the only piece on a one-piece square whatever the port, and undefined on an empty one', () => {
    const cells = trackCells([straight('we', 3, 3, 0)]);
    expect(cells.facing(3, 3, 'N')?.id).toBe('we');
    expect(cells.facing(3, 3, 'W')?.id).toBe('we');
    expect(cells.facing(4, 3, 'W')).toBeUndefined();
  });

  it('facing falls back to the first piece when none lists the port', () => {
    const cells = trackCells([straight('a', 1, 1, 0), straight('b', 1, 1, 0)]);
    expect(cells.facing(1, 1, 'N')?.id).toBe('a');
  });

  it('owns both pieces of a crossing pair', () => {
    const layout = makeLayout([straight('we', 3, 3, 0), straight('ns', 3, 3, 1)], 6, 6);
    const cells = trackCells(layout.pieces);
    expect(layout.pieces.every((p) => cells.owns(p))).toBe(true);
  });

  it('owns only the first of a same-axis overlap, and only the first two of three', () => {
    const same = [straight('a', 1, 1, 0), straight('b', 1, 1, 2)];
    const cells = trackCells(same);
    expect(cells.owns(must(same[0]))).toBe(true);
    expect(cells.owns(must(same[1]))).toBe(false);
    const three = [straight('a', 1, 1, 0), straight('b', 1, 1, 1), straight('c', 1, 1, 0)];
    const many = trackCells(three);
    expect(many.owns(must(three[0]))).toBe(true);
    expect(many.owns(must(three[1]))).toBe(false);
    expect(many.owns(must(three[2]))).toBe(false);
  });

  it('owns the lone piece on every other square', () => {
    const lone = [straight('a', 1, 1), straight('b', 2, 1)];
    const cells = trackCells(lone);
    expect(lone.every((p) => cells.owns(p))).toBe(true);
  });
});

describe('roadCellIndex', () => {
  const road = (id: string, col: number, row: number, rotation: Rotation = 0): RoadPiece => ({ id, kind: 'straight', col, row, rotation });

  it('facing and owns read a crossing pair of road straights port by port', () => {
    const pieces = [road('we', 3, 3, 0), road('ns', 3, 3, 1)];
    const cells = roadCellIndex(pieces);
    expect(cells.on(3, 3).map((p) => p.id)).toEqual(['we', 'ns']);
    expect(cells.facing(3, 3, 'W')?.id).toBe('we');
    expect(cells.facing(3, 3, 'S')?.id).toBe('ns');
    expect(cells.owns(must(pieces[0]))).toBe(true);
    expect(cells.owns(must(pieces[1]))).toBe(true);
  });

  it('a one-piece square answers whatever the port, an empty square nothing, and a third or parallel piece is not owned', () => {
    const cells = roadCellIndex([road('a', 1, 1, 0), road('b', 2, 2, 0), road('c', 2, 2, 2), road('d', 4, 4, 0), road('e', 4, 4, 1), road('f', 4, 4, 0)]);
    expect(cells.facing(1, 1, 'N')?.id).toBe('a');
    expect(cells.facing(0, 0, 'N')).toBeUndefined();
    expect(cells.has(2, 2)).toBe(true);
    expect(cells.on(2, 2).filter((p) => cells.owns(p)).map((p) => p.id)).toEqual(['b']);
    expect(cells.on(4, 4).filter((p) => cells.owns(p)).map((p) => p.id)).toEqual(['d']);
  });
});
