import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { makeLayout, oval } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { NOTHING_TO_CLEAR_NOTE } from './bulldoze';
import { extendStroke } from './paint';
import { rubOut } from './rubOut';

const at = (col: number, row: number) => ({ col, row });
const full = (): Layout =>
  makeLayout(
    oval(2, 2, 8),
    16,
    10,
    [
      { id: 'tree-1', kind: 'tree', col: 0, row: 0 },
      { id: 'building-1', kind: 'building', col: 1, row: 0 },
    ],
    [{ id: 'station-1', kind: 'station', name: 'Mill Street', pieceIds: ['o-top-2', 'o-top-3', 'o-top-4'], side: 'N' }],
    [{ id: 'road-1', kind: 'straight', col: 14, row: 8, rotation: 0 }],
  );

describe('rubOut', () => {
  it('keeps every square rubbed when the drag goes out and back', () => {
    let stroke = extendStroke([], at(0, 0), true);
    for (const cell of [at(2, 0), at(0, 0)]) stroke = extendStroke(stroke, cell, true);
    expect(stroke.map((c) => c.col)).toEqual([0, 1, 2, 1, 0]);
    expect(rubOut(full(), stroke).layout.scenery).toEqual([]);
  });
  it('takes a tree and a house', () => {
    const out = rubOut(full(), [at(0, 0), at(1, 0)]);
    expect(out.layout.scenery).toEqual([]);
    expect(out.note).toBeNull();
    expect(out.roadOnly).toBe(false);
  });
  it('takes track, and road, and says when only road went', () => {
    const start = full();
    const piece = start.pieces[0];
    if (!piece) throw new Error('no piece');
    expect(rubOut(start, [at(piece.col, piece.row)]).layout.pieces).toHaveLength(start.pieces.length - 1);
    const road = rubOut(start, [at(14, 8)]);
    expect(road.layout.road).toEqual([]);
    expect(road.roadOnly).toBe(true);
  });
  it('takes a station it touches and counts it', () => {
    const start = full();
    const named = start.pieces.find((p) => p.id === 'o-top-3');
    if (!named) throw new Error('no piece');
    const out = rubOut(start, [at(named.col, named.row)]);
    expect(out.layout.structures).toEqual([]);
    expect(out.stations).toBe(1);
  });
  it('leaves the hill and its tunnel', () => {
    const hill = sampleLayout.hill;
    if (!hill) throw new Error('no hill');
    const cell = at(hill.footprint.col, hill.footprint.row);
    const out = rubOut(sampleLayout, [cell]);
    expect(out.layout.hill).toBe(hill);
  });
  it('gives the very same object, and never changes the input', () => {
    const start = full();
    const before = JSON.stringify(start);
    const out = rubOut(start, [at(9, 9)]);
    expect(out.layout).toBe(start);
    expect(out.note).toBe(NOTHING_TO_CLEAR_NOTE);
    rubOut(start, [at(0, 0)]);
    expect(JSON.stringify(start)).toBe(before);
  });
});
