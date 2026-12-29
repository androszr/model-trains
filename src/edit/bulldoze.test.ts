import { describe, expect, it } from 'vitest';
import { stationCells } from '../track/stations';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { makeLayout, roadOverRoad, westHill, westLoop } from '../track/testLayouts';
import type { Layout, RoadPiece, SceneryItem, Station, TrackPiece } from '../track/types';
import { validateLayout } from '../track/validate';
import { areaRect, bulldozeArea, clampedCellAt, describeArea, NOTHING_TO_CLEAR_NOTE, previewArea } from './bulldoze';
import { isWholeSwap } from './empty';
import { describeRemoval } from './resize';

const BOARD = { cols: 14, rows: 10 };
const box = (col: number, row: number, cols: number, rows: number) => ({ col, row, cols, rows });
const NONE = { track: 0, trees: 0, buildings: 0, road: 0, stations: 0, hill: 0 };

/** Straights s-2..s-9 along row 2; a station on s-3..s-8 with its platform on row 3; road, trees and a building further south. */
function table(): Layout {
  const pieces: TrackPiece[] = [];
  for (let col = 2; col <= 9; col++) pieces.push({ id: `s-${col}`, kind: 'straight', col, row: 2, rotation: 0 });
  const station: Station = { id: 'station-1', kind: 'station', name: 'Test', pieceIds: ['s-3', 's-4', 's-5', 's-6', 's-7', 's-8'], side: 'S' };
  const scenery: SceneryItem[] = [
    { id: 'tree-1', kind: 'tree', col: 4, row: 6 },
    { id: 'tree-2', kind: 'tree', col: 5, row: 6 },
    { id: 'building-1', kind: 'building', col: 8, row: 6 },
  ];
  const road: RoadPiece[] = [
    { id: 'road-1', kind: 'straight', col: 4, row: 5, rotation: 0 },
    { id: 'road-2', kind: 'straight', col: 5, row: 5, rotation: 0 },
    { id: 'road-3', kind: 'straight', col: 6, row: 5, rotation: 0 },
  ];
  return makeLayout(pieces, BOARD.cols, BOARD.rows, scenery, [station], road);
}

const ids = (list: readonly { id: string }[] | undefined): string[] => (list ?? []).map((item) => item.id);

describe('areaRect and clampedCellAt', () => {
  it('gives the same rectangle for all four corner orders and clamps it to the board', () => {
    const a = { col: 2, row: 3 };
    const b = { col: 5, row: 7 };
    const want = box(2, 3, 4, 5);
    expect(areaRect(a, b, BOARD)).toEqual(want);
    expect(areaRect(b, a, BOARD)).toEqual(want);
    expect(areaRect({ col: 5, row: 3 }, { col: 2, row: 7 }, BOARD)).toEqual(want);
    expect(areaRect({ col: 2, row: 7 }, { col: 5, row: 3 }, BOARD)).toEqual(want);
    expect(areaRect({ col: -3, row: -3 }, { col: 99, row: 99 }, BOARD)).toEqual(box(0, 0, 14, 10));
    expect(areaRect(a, a, BOARD)).toEqual(box(2, 3, 1, 1));
  });

  it('pins a point past each edge to the edge square, and is null for a non-finite point', () => {
    expect(clampedCellAt({ x: 2.5, z: 3.5 }, BOARD)).toEqual({ col: 2, row: 3 });
    expect(clampedCellAt({ x: -4, z: 3.5 }, BOARD)).toEqual({ col: 0, row: 3 });
    expect(clampedCellAt({ x: 99, z: 3.5 }, BOARD)).toEqual({ col: 13, row: 3 });
    expect(clampedCellAt({ x: 2.5, z: -1 }, BOARD)).toEqual({ col: 2, row: 0 });
    expect(clampedCellAt({ x: 2.5, z: 40 }, BOARD)).toEqual({ col: 2, row: 9 });
    expect(clampedCellAt({ x: Number.NaN, z: 1 }, BOARD)).toBeNull();
    expect(clampedCellAt({ x: 1, z: Number.POSITIVE_INFINITY }, BOARD)).toBeNull();
  });
});

describe('bulldozeArea', () => {
  it('over empty grass gives the same object back, nothing removed and a note', () => {
    const before = table();
    const out = bulldozeArea(before, box(11, 7, 3, 3));
    expect(out.layout).toBe(before);
    expect(out.removed).toEqual(NONE);
    expect(out.note).toBe(NOTHING_TO_CLEAR_NOTE);
    expect(previewArea(before, box(11, 7, 3, 3)).marked).toEqual([]);
  });

  it('takes track, road and scenery inside and leaves the same kinds just outside, ids unchanged', () => {
    const before = table();
    const out = bulldozeArea(before, box(4, 5, 2, 2));
    expect(ids(out.layout.road)).toEqual(['road-3']);
    expect(ids(out.layout.scenery)).toEqual(['building-1']);
    expect(out.layout.pieces).toBe(before.pieces);
    expect(out.removed).toEqual({ ...NONE, trees: 2, road: 2 });
    expect(out.note).toBeNull();
  });

  it('takes both the rail and the road of a level crossing square', () => {
    const before = makeLayout([{ id: 't-1', kind: 'straight', col: 3, row: 3, rotation: 0 }], 8, 8, [], undefined, [{ id: 'r-1', kind: 'straight', col: 3, row: 3, rotation: 1 }]);
    const out = bulldozeArea(before, box(3, 3, 1, 1));
    expect(out.layout.pieces).toEqual([]);
    expect(out.layout.road).toEqual([]);
    expect(out.removed).toEqual({ ...NONE, track: 1, road: 1 });
    expect(previewArea(before, box(3, 3, 1, 1)).marked).toEqual([{ col: 3, row: 3 }]);
  });

  it('takes a turnout like any piece', () => {
    const before = makeLayout([{ id: 't-1', kind: 'turnout-left', col: 3, row: 3, rotation: 0 }], 8, 8);
    expect(bulldozeArea(before, box(3, 3, 1, 1)).layout.pieces).toEqual([]);
  });

  it('removes a station wholly inside with its track', () => {
    const before = table();
    const out = bulldozeArea(before, box(2, 2, 8, 2));
    expect(out.layout.structures).toEqual([]);
    expect(out.layout.pieces).toEqual([]);
    expect(out.removed).toEqual({ ...NONE, track: 8, stations: 1 });
  });

  it('removes the station record when one track piece is inside, keeps its pieces outside, and marks the whole platform', () => {
    const before = table();
    const rect = box(8, 2, 2, 1);
    const out = bulldozeArea(before, rect);
    expect(out.layout.structures).toEqual([]);
    expect(ids(out.layout.pieces)).toEqual(['s-2', 's-3', 's-4', 's-5', 's-6', 's-7']);
    const marked = previewArea(before, rect).marked;
    for (const cell of stationCells(before, before.structures?.[0] as Station)) expect(marked).toContainEqual(cell);
    expect(marked).toContainEqual({ col: 9, row: 2 });
    expect(out.removed).toEqual({ ...NONE, track: 2, stations: 1 });
  });

  it('removes the station when only a platform square is inside, and keeps all its track', () => {
    const before = table();
    const out = bulldozeArea(before, box(5, 3, 1, 1));
    expect(out.layout.structures).toEqual([]);
    expect(out.layout.pieces).toBe(before.pieces);
    expect(out.removed).toEqual({ ...NONE, stations: 1 });
    expect(previewArea(before, box(5, 3, 1, 1)).marked).toHaveLength(6);
  });

  it('never touches the hill or anything under it, and keeps the same hill object', () => {
    const before: Layout = { ...makeLayout(westLoop(), 6, 11), hill: westHill() };
    const rect = box(0, 4, 6, 6);
    const out = bulldozeArea(before, rect);
    expect(out.layout.hill).toBe(before.hill);
    const left = ids(out.layout.pieces);
    for (const id of ['w-5', 'w-6', 'w-7', 'w-8']) expect(left).toContain(id);
    expect(left).not.toContain('nw');
    const footprint = westHill().footprint;
    for (const cell of previewArea(before, rect).marked) {
      const under = cell.col >= footprint.col && cell.col < footprint.col + footprint.cols && cell.row >= footprint.row && cell.row < footprint.row + footprint.rows;
      expect(under).toBe(false);
    }
  });

  it('keeps a tunnel piece even when it lies outside the footprint', () => {
    const before: Layout = { ...makeLayout(westLoop(), 6, 11), hill: westHill({ tunnel: { pieceIds: ['w-5', 'w-6', 'w-7', 'w-8', 'nw'] } }) };
    const out = bulldozeArea(before, box(1, 4, 1, 1));
    expect(out.layout).toBe(before);
    expect(out.note).toBe(NOTHING_TO_CLEAR_NOTE);
  });

  it('takes the annex with a car park inside, and marks its square', () => {
    const road: RoadPiece[] = [
      { id: 'cp-1', kind: 'car-park', col: 7, row: 7, rotation: 0 },
      { id: 'cpa-1', kind: 'car-park-annex', col: 7, row: 8, rotation: 0 },
    ];
    const before = makeLayout([], 12, 10, [], undefined, road);
    const rect = box(7, 7, 1, 1);
    const out = bulldozeArea(before, rect);
    expect(out.layout.road).toEqual([]);
    expect(out.removed.road).toBe(2);
    expect(previewArea(before, rect).marked).toEqual([{ col: 7, row: 7 }, { col: 7, row: 8 }]);
  });

  it('takes only an annex inside when its car park is outside', () => {
    const road: RoadPiece[] = [
      { id: 'cp-1', kind: 'car-park', col: 7, row: 7, rotation: 0 },
      { id: 'cpa-1', kind: 'car-park-annex', col: 7, row: 8, rotation: 0 },
    ];
    const out = bulldozeArea(makeLayout([], 12, 10, [], undefined, road), box(7, 8, 1, 1));
    expect(ids(out.layout.road)).toEqual(['cp-1']);
    expect(out.removed.road).toBe(1);
  });

  it('keeps every list that lost nothing by reference, is no whole swap without a station, and never mutates the input', () => {
    const before = table();
    const snapshot = JSON.parse(JSON.stringify(before)) as Layout;
    const out = bulldozeArea(before, box(4, 5, 3, 2));
    expect(out.layout.pieces).toBe(before.pieces);
    expect(out.layout.structures).toBe(before.structures);
    expect(out.layout.scenery).not.toBe(before.scenery);
    expect(isWholeSwap(before, out.layout)).toBe(false);
    expect(before).toEqual(snapshot);
  });

  it('leaves structures as [] after the last station, and a layout without road gets none', () => {
    const before = makeLayout(table().pieces, BOARD.cols, BOARD.rows, [], table().structures);
    const out = bulldozeArea(before, box(2, 2, 8, 2));
    expect(out.layout.structures).toEqual([]);
    expect('road' in out.layout).toBe(false);
    const bare = bulldozeArea(makeLayout(table().pieces, BOARD.cols, BOARD.rows), box(2, 2, 8, 1));
    expect('structures' in bare.layout).toBe(false);
  });
});

describe('previewArea', () => {
  it('agrees with bulldozeArea: same counts, every removed item square marked, every marked square lost something', () => {
    const before = table();
    const rect = box(3, 1, 4, 6);
    const preview = previewArea(before, rect);
    const out = bulldozeArea(before, rect);
    expect(preview.removed).toEqual(out.removed);
    const key = (cell: { col: number; row: number }): string => `${cell.col},${cell.row}`;
    const marked = new Set(preview.marked.map(key));
    const lost = new Set<string>();
    const gone = (was: readonly { id: string; col: number; row: number }[], now: readonly { id: string }[] | undefined): void => {
      const kept = new Set(ids(now));
      for (const item of was) if (!kept.has(item.id)) lost.add(key(item));
    };
    gone(before.pieces, out.layout.pieces);
    gone(before.scenery, out.layout.scenery);
    gone(before.road ?? [], out.layout.road);
    for (const station of before.structures ?? []) {
      if (!ids(out.layout.structures).includes(station.id)) for (const cell of stationCells(before, station)) lost.add(key(cell));
    }
    expect(marked).toEqual(lost);
    expect(describeRemoval(preview.removed)).toBe('4 track pieces, 2 trees, 3 road pieces and 1 station will be removed.');
    expect(describeArea(preview)).toBe(describeRemoval(preview.removed));
    expect(describeArea(previewArea(before, box(11, 7, 2, 2)))).toBe(NOTHING_TO_CLEAR_NOTE);
  });

  it('lists marked squares in row-then-column order, once each', () => {
    const marked = previewArea(table(), box(0, 0, 14, 10)).marked;
    const keys = marked.map((cell) => cell.row * 100 + cell.col);
    expect(keys).toEqual([...new Set(keys)].sort((a, b) => a - b));
  });

  it('gives a layout that saves, loads back the same and passes the checker without throwing', () => {
    const out = bulldozeArea(table(), box(4, 5, 3, 2)).layout;
    const decoded = decodeSavedLayout(encodeSavedLayout(out));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind === 'layout') expect(decoded.layout).toEqual(out);
    expect(() => validateLayout(out)).not.toThrow();
  });
});

describe('bulldozing a road-bridge square', () => {
  it('a one-square box on the crossing clears both roads', () => {
    const before = roadOverRoad();
    const out = bulldozeArea(before, box(6, 6, 1, 1)).layout;
    expect((out.road ?? []).filter((p) => p.col === 6 && p.row === 6)).toEqual([]);
    expect(out.road).toHaveLength(46);
  });
});

describe('bulldozing a junction\'s side road', () => {
  it('turns the junction outside the box back into a straight, and the preview does not light it', () => {
    const road: RoadPiece[] = [
      ...Array.from({ length: 14 }, (_, i) => ({ id: `m-${i}`, kind: i === 6 ? ('tee' as const) : ('straight' as const), col: i, row: 4, rotation: 0 as const })),
      ...[5, 6, 7].map((row) => ({ id: `s-${row}`, kind: 'straight' as const, col: 6, row, rotation: 1 as const })),
    ];
    const layout = makeLayout([], BOARD.cols, BOARD.rows, [], undefined, road);
    const rect = box(6, 5, 1, 3);
    const out = bulldozeArea(layout, rect).layout;
    expect((out.road ?? []).find((r) => r.col === 6 && r.row === 4)?.kind).toBe('straight');
    expect(out.road).toHaveLength(14);
    expect(previewArea(layout, rect).marked).toEqual([{ col: 6, row: 5 }, { col: 6, row: 6 }, { col: 6, row: 7 }]);
  });
});

