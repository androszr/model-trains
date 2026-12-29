import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { circle, makeLayout, must } from '../track/testLayouts';
import { resizeLayout } from './resize';
import { validateLayout } from '../track/validate';
import { canLeaveEditing, checkLayout, describeProblems, EMPTY_BOARD_LINE, leaveRefusal } from './edit';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { emptyLayout, isBare, isWholeSwap, onlyStationsChanged } from './empty';
import { flipStation, moveStation, placeStation, removeStation, replaceStation } from './station';
import { stationsOf } from '../track/stations';
import { createHistory, pushEdit, redo, undo } from './history';
import { setHillHeight, shapeHill } from './hill';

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

  it('the checker has no complaint and there is nowhere to start', () => {
    expect(validateLayout(empty)).toEqual([]);
    expect(checkLayout(empty).startable).toBe(false);
  });

  it('cannot be left, and says why', () => {
    const check = checkLayout(empty);
    expect(check.issues).toEqual([]);
    expect(check.startable).toBe(false);
    expect(check.pieceCount).toBe(0);
    expect(canLeaveEditing(check)).toBe(false);
    expect(describeProblems(check)).toContain(EMPTY_BOARD_LINE);
    expect(leaveRefusal(check)).toBe(EMPTY_BOARD_LINE);
  });

  it('may be left once a closed circle of four curves is laid on it', () => {
    const check = checkLayout({ ...empty, pieces: circle(3, 3) });
    expect(check.startable).toBe(true);
    expect(canLeaveEditing(check)).toBe(true);
    expect(describeProblems(check)).toBe('');
  });
});

describe('isWholeSwap', () => {
  const hill = sampleLayout.hill;
  if (!hill) throw new Error('the sample layout has a hill');

  it('a clear and its undo are whole swaps', () => {
    const empty = emptyLayout(sampleLayout);
    expect(isWholeSwap(sampleLayout, empty)).toBe(true);
    expect(isWholeSwap(empty, sampleLayout)).toBe(true);
  });

  it('a hill raised or moved is an ordinary edit', () => {
    const raised = setHillHeight(sampleLayout, hill.height + 0.5);
    expect(raised.hill).not.toBe(sampleLayout.hill);
    expect(isWholeSwap(sampleLayout, raised)).toBe(false);
    const moved = shapeHill(sampleLayout, { ...hill.footprint, col: hill.footprint.col + 1 });
    expect(moved.hill).not.toBe(sampleLayout.hill);
    expect(isWholeSwap(sampleLayout, moved)).toBe(false);
  });

  it('a piece turned in place is an ordinary edit; the same id on another square is a whole swap', () => {
    const [first, ...rest] = sampleLayout.pieces;
    if (!first) throw new Error('the sample layout has track');
    const turned = { ...sampleLayout, pieces: [{ ...first, rotation: ((first.rotation + 1) % 4) as 0 | 1 | 2 | 3 }, ...rest] };
    expect(isWholeSwap(sampleLayout, turned)).toBe(false);
    const shifted = { ...sampleLayout, pieces: [{ ...first, col: first.col + 1 }, ...rest] };
    expect(isWholeSwap(sampleLayout, shifted)).toBe(true);
    const road = sampleLayout.road ?? [];
    const [firstRoad, ...restRoad] = road;
    if (!firstRoad) throw new Error('the sample layout has road');
    expect(isWholeSwap(sampleLayout, { ...sampleLayout, road: [{ ...firstRoad, row: firstRoad.row + 1 }, ...restRoad] })).toBe(true);
  });

  it('a shift that cuts every piece but keeps some scenery is still a whole swap', () => {
    const before = makeLayout(circle(0, 1), 8, 6, [{ id: 'tree-1', kind: 'tree', col: 5, row: 4 }], undefined, [{ id: 'r-1', kind: 'straight', col: 1, row: 4, rotation: 0 }]);
    const after = resizeLayout(before, { north: 0, south: 0, east: 2, west: -2 }).layout;
    expect(after.board).toEqual(before.board);
    expect(after.pieces).toEqual([]);
    expect(after.road).toEqual([]);
    expect(after.scenery).toEqual([{ id: 'tree-1', kind: 'tree', col: 3, row: 4 }]);
    expect(isWholeSwap(before, after)).toBe(true);
    expect(isWholeSwap(after, before)).toBe(true);
  });

  it('a hill that comes or goes is a whole swap', () => {
    const noHill = { ...sampleLayout, hill: undefined };
    expect(isWholeSwap(sampleLayout, noHill)).toBe(true);
    expect(isWholeSwap(noHill, sampleLayout)).toBe(true);
  });
});

describe('a bare table of a chosen size', () => {
  const chosen = { cols: 12, rows: 9 };

  it('emptyLayout with a given size has that board, a fresh object, and nothing on it', () => {
    const empty = emptyLayout(sampleLayout, chosen);
    expect(empty.board).toEqual({ cols: 12, rows: 9 });
    expect(empty.board).not.toBe(chosen);
    expect(empty.pieces).toEqual([]);
    expect(empty.scenery).toEqual([]);
    for (const key of ['structures', 'road', 'hill']) expect(key in empty).toBe(false);
    expect(validateLayout(empty)).toEqual([]);
    expect(isBare(empty)).toBe(true);
    expect(sampleLayout.board).toEqual({ cols: 40, rows: 24 });
  });

  it('the one-argument form still copies the layout\'s own board', () => {
    expect(emptyLayout(sampleLayout).board).toEqual(sampleLayout.board);
  });

  it('a size change alone is a whole swap, both ways, even bare to bare', () => {
    const empty = emptyLayout(sampleLayout, chosen);
    expect(isWholeSwap(sampleLayout, empty)).toBe(true);
    expect(isWholeSwap(empty, sampleLayout)).toBe(true);
    expect(isWholeSwap(emptyLayout(sampleLayout), empty)).toBe(true);
  });

  it('is one undo step: undo is the old railway on its old table, redo the new table', () => {
    const h = pushEdit(createHistory(sampleLayout), emptyLayout(sampleLayout, chosen));
    expect(h.past).toHaveLength(1);
    expect(undo(h).present).toBe(sampleLayout);
    expect(undo(h).present.board).toEqual({ cols: 40, rows: 24 });
    expect(redo(undo(h)).present.board).toEqual({ cols: 12, rows: 9 });
  });

  it('saves and loads at the chosen size', () => {
    const result = decodeSavedLayout(encodeSavedLayout(emptyLayout(sampleLayout, { cols: 60, rows: 30 })));
    expect(result.kind).toBe('layout');
    if (result.kind === 'layout') expect(result.layout.board).toEqual({ cols: 60, rows: 30 });
  });
});

describe('onlyStationsChanged', () => {
  const base = sampleLayout;
  const first = must(stationsOf(base)[0]);
  const lineLayout = makeLayout(
    Array.from({ length: 12 }, (_, i) => ({ id: `p-${i}`, kind: 'straight' as const, col: 2 + i, row: 3, rotation: 0 as const })),
    20,
    8,
    [],
    [],
  );
  it('is true for a station moved, flipped or renamed', () => {
    expect(onlyStationsChanged(base, replaceStation(base, { ...first, name: 'Hilltop' }))).toBe(true);
    expect(onlyStationsChanged(base, flipStation(base, first.id).layout)).toBe(true);
    const moved = moveStation(base, 'station-1', { col: 14, row: 6 }).layout;
    if (moved !== base) expect(onlyStationsChanged(base, moved)).toBe(true);
  });
  it('is false when a station is added or removed, for a track edit, a resize and the same layout', () => {
    expect(onlyStationsChanged(base, removeStation(base, first.id).layout)).toBe(false);
    const placed = placeStation(lineLayout, { col: 6, row: 3 });
    expect(placed.layout).not.toBe(lineLayout);
    expect(onlyStationsChanged(lineLayout, placed.layout)).toBe(false);
    expect(onlyStationsChanged(base, { ...base, pieces: [...base.pieces] })).toBe(false);
    expect(onlyStationsChanged(base, { ...base, board: { cols: base.board.cols + 1, rows: base.board.rows }, structures: [...(base.structures ?? [])] })).toBe(false);
    expect(onlyStationsChanged(base, base)).toBe(false);
  });
});
